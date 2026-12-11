import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { PlanTier } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";

/**
 * AI provider. Claude is the default; OpenAI is used when OPENAI_API_KEY is set (or when the
 * key in ANTHROPIC_API_KEY is an OpenAI key). AI_PROVIDER=anthropic|openai forces one.
 */
export const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
export const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-6.2-sol";
export const CREDITS_PER_MONTH: Record<PlanTier, number> = { FREE: 50, GROWTH: 600, IMPACT: 2500 };
export const CREDIT_COST = { planDraft: 15, priorPlanRead: 10, followups: 5, revise: 5, findingsNarrative: 5, buildOkrs: 10 } as const;
export type AiAction = keyof typeof CREDIT_COST;
export type Provider = "anthropic" | "openai";

const isAnthropicKey = (k?: string) => Boolean(k && k.trim().startsWith("sk-ant-"));

function keys() {
  const a = process.env.ANTHROPIC_API_KEY?.trim();
  const o = process.env.OPENAI_API_KEY?.trim() || (a && !isAnthropicKey(a) ? a : undefined);
  return { anthropic: isAnthropicKey(a) ? a : undefined, openai: o };
}

export function provider(): Provider | null {
  const k = keys();
  const forced = process.env.AI_PROVIDER?.toLowerCase();
  if (forced === "openai" && k.openai) return "openai";
  if (forced === "anthropic" && k.anthropic) return "anthropic";
  if (k.anthropic) return "anthropic";
  if (k.openai) return "openai";
  return null;
}

export function aiEnabled() {
  return provider() !== null;
}

/** "Claude (claude-opus-5-5)" or "OpenAI (gpt-6.2-sol)" */
export function aiLabel() {
  const p = provider();
  return p === "openai" ? `OpenAI (${OPENAI_MODEL})` : p === "anthropic" ? `Claude (${ANTHROPIC_MODEL})` : "AI";
}
export function aiName() {
  const p = provider();
  return p === "openai" ? "OpenAI" : p === "anthropic" ? "Claude" : "AI";
}

export async function creditsUsedThisMonth(orgId: string) {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const r = await db.aiUsage.aggregate({ where: { orgId, createdAt: { gte: start } }, _sum: { credits: true } });
  return r._sum.credits ?? 0;
}

export async function creditStatus(orgId: string, plan: PlanTier) {
  const used = await creditsUsedThisMonth(orgId);
  const limit = CREDITS_PER_MONTH[plan];
  return { used, limit, remaining: Math.max(0, limit - used) };
}

export class AiUnavailable extends Error {}

export class AiCallError extends Error {
  constructor(
    public kind: string,
    message: string,
  ) {
    super(message);
  }
}

/** Charges credits only after a successful call. Throws AiUnavailable when AI is off or credits are exhausted. */
async function withCredits<T>(orgId: string, plan: PlanTier, action: AiAction, fn: () => Promise<T>): Promise<T> {
  if (!aiEnabled()) throw new AiUnavailable("AI is not configured yet.");
  const { remaining } = await creditStatus(orgId, plan);
  if (remaining < CREDIT_COST[action]) throw new AiUnavailable("Your AI credits for this month are used up.");
  const result = await fn();
  await db.aiUsage.create({ data: { orgId, action, credits: CREDIT_COST[action] } });
  return result;
}

type Effort = "low" | "medium" | "high";

function checkShape<S extends z.ZodType>(schema: S, json: unknown): z.infer<S> {
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new AiCallError("parse", `The AI response didn't match the expected shape: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  return parsed.data as z.infer<S>;
}

async function viaAnthropic<S extends z.ZodType>(o: { system: string; content: Anthropic.ContentBlockParam[]; schema: S; effort: Effort }): Promise<z.infer<S>> {
  const client = new Anthropic({ apiKey: keys().anthropic });
  const stream = client.messages.stream({
    model: ANTHROPIC_MODEL,
    max_tokens: 32000,
    system: o.system,
    output_config: { effort: o.effort, format: zodOutputFormat(o.schema) },
    messages: [{ role: "user", content: o.content }],
  });
  const response = await stream.finalMessage();
  if (response.stop_reason === "refusal") throw new AiCallError("refusal", "The AI declined this request.");
  if (response.stop_reason === "max_tokens") throw new AiCallError("max_tokens", "The AI response was too long to finish.");
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try {
    return checkShape(o.schema, JSON.parse(text));
  } catch (e) {
    if (e instanceof AiCallError) throw e;
    throw new AiCallError("parse", `The AI response wasn't valid JSON (stop reason ${response.stop_reason}).`);
  }
}

/** Converts the app's content blocks (text and base64 PDFs) to OpenAI Responses input. */
function toOpenAiContent(content: Anthropic.ContentBlockParam[]): OpenAI.Responses.ResponseInputMessageContentList {
  const out: OpenAI.Responses.ResponseInputMessageContentList = [];
  for (const b of content) {
    if (b.type === "text") out.push({ type: "input_text", text: b.text });
    else if (b.type === "document" && b.source.type === "base64") out.push({ type: "input_file", filename: "previous-plan.pdf", file_data: `data:${b.source.media_type};base64,${b.source.data}` });
    else if (b.type === "document" && b.source.type === "text") out.push({ type: "input_text", text: b.source.data });
  }
  return out;
}

async function viaOpenAi<S extends z.ZodType>(o: { system: string; content: Anthropic.ContentBlockParam[]; schema: S; effort: Effort }): Promise<z.infer<S>> {
  const client = new OpenAI({ apiKey: keys().openai, timeout: 280_000 });
  const response = await client.responses.parse({
    model: OPENAI_MODEL,
    instructions: o.system,
    input: [{ role: "user", content: toOpenAiContent(o.content) }],
    text: { format: zodTextFormat(o.schema, "output") },
    reasoning: { effort: o.effort },
    max_output_tokens: 32000,
  });
  if (response.status === "incomplete") throw new AiCallError("max_tokens", `The AI response didn't finish (${response.incomplete_details?.reason ?? "incomplete"}).`);
  const refusal = response.output.flatMap((x) => (x.type === "message" ? x.content : [])).find((c) => c.type === "refusal");
  if (refusal) throw new AiCallError("refusal", "The AI declined this request.");
  if (!response.output_parsed) throw new AiCallError("parse", "The AI response could not be read.");
  return checkShape(o.schema, response.output_parsed);
}

/** Structured call: returns parsed output matching `schema`, or throws. */
export async function structured<S extends z.ZodType>(opts: {
  orgId: string;
  plan: PlanTier;
  action: AiAction;
  system: string;
  content: Anthropic.ContentBlockParam[];
  schema: S;
  effort?: Effort;
}): Promise<z.infer<S>> {
  return withCredits(opts.orgId, opts.plan, opts.action, () => {
    const args = { system: opts.system, content: opts.content, schema: opts.schema, effort: opts.effort ?? "medium" };
    return provider() === "openai" ? viaOpenAi(args) : viaAnthropic(args);
  });
}

/** Plain-language explanation of an AI failure, plus the technical detail for whoever fixes it. */
export function describeAiError(e: unknown): { message: string; detail: string } {
  const isApi = e instanceof Anthropic.APIError || e instanceof OpenAI.APIError;
  const status = isApi ? (e as { status?: number }).status : undefined;
  const msg = e instanceof Error ? e.message : String(e);
  const detail = isApi ? `${status ?? "no status"} ${(e as Error).name}: ${msg}` : e instanceof Error ? `${e.name}: ${msg}` : msg;
  const who = aiName();
  if (e instanceof AiUnavailable) return { message: e.message, detail };
  if (e instanceof AiCallError) return { message: e.message, detail };
  if (isApi && /organization_on_hold|organization has been disabled/i.test(msg)) return { message: `The ${who} organization behind this API key has been put on hold, so every AI request is refused. An admin can appeal, or switch to a key from another organization.`, detail };
  if (isApi && /insufficient_quota|exceeded your current quota|credit balance|purchase credits/i.test(msg)) return { message: `The ${who} account behind the API key is out of credits or quota. Add billing or credits in that account's dashboard.`, detail };
  if (status === 401) return { message: `The ${who} API key was rejected. Check the key in your hosting settings, then redeploy.`, detail };
  if (status === 403) return { message: `The ${who} API key doesn't have access to this model or feature.`, detail };
  if (status === 404) return { message: `The AI model (${provider() === "openai" ? OPENAI_MODEL : ANTHROPIC_MODEL}) wasn't found for this API key.`, detail };
  if (status === 429) return { message: "The AI is rate-limited right now. Try again in a minute.", detail };
  if (status && status >= 500) return { message: "The AI service is overloaded right now. Try again in a few minutes.", detail };
  if (e instanceof Anthropic.APIConnectionError || e instanceof OpenAI.APIConnectionError) return { message: "Couldn't reach the AI service (network or timeout). Try again.", detail };
  return { message: "The AI couldn't finish this time. Try again.", detail };
}

/** Tiny round trip used by the settings page to check the key, model and account. */
export async function pingAi(): Promise<{ ok: true; ms: number; label: string } | { ok: false; message: string; detail: string }> {
  const p = provider();
  if (!p) return { ok: false, message: "No AI key is set. Add ANTHROPIC_API_KEY or OPENAI_API_KEY in your hosting settings.", detail: "" };
  const t = Date.now();
  try {
    if (p === "openai") await new OpenAI({ apiKey: keys().openai, maxRetries: 0 }).responses.create({ model: OPENAI_MODEL, input: "Reply with OK.", max_output_tokens: 16 });
    else await new Anthropic({ apiKey: keys().anthropic, maxRetries: 0 }).messages.create({ model: ANTHROPIC_MODEL, max_tokens: 16, messages: [{ role: "user", content: "Reply with OK." }] });
    return { ok: true, ms: Date.now() - t, label: aiLabel() };
  } catch (e) {
    return { ok: false, ...describeAiError(e) };
  }
}
