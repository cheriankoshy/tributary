import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { PlanTier } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";

export const MODEL = "claude-opus-5-5";
export const CREDITS_PER_MONTH: Record<PlanTier, number> = { FREE: 50, GROWTH: 600, IMPACT: 2500 };
export const CREDIT_COST = { planDraft: 15, priorPlanRead: 10, followups: 5, revise: 5, findingsNarrative: 5, buildOkrs: 10 } as const;
export type AiAction = keyof typeof CREDIT_COST;

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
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

/** Charges credits only after a successful call. Throws AiUnavailable when AI is off or credits are exhausted. */
async function withCredits<T>(orgId: string, plan: PlanTier, action: AiAction, fn: (client: Anthropic) => Promise<T>): Promise<T> {
  if (!aiEnabled()) throw new AiUnavailable("AI is not configured yet.");
  const { remaining } = await creditStatus(orgId, plan);
  if (remaining < CREDIT_COST[action]) throw new AiUnavailable("Your AI credits for this month are used up.");
  const client = new Anthropic();
  const result = await fn(client);
  await db.aiUsage.create({ data: { orgId, action, credits: CREDIT_COST[action] } });
  return result;
}

/** Structured call: returns parsed output matching `schema`, or throws. Streams so long drafts never hit HTTP timeouts. */
export async function structured<S extends z.ZodType>(opts: {
  orgId: string;
  plan: PlanTier;
  action: AiAction;
  system: string;
  content: Anthropic.ContentBlockParam[];
  schema: S;
  effort?: "low" | "medium" | "high";
}): Promise<z.infer<S>> {
  return withCredits(opts.orgId, opts.plan, opts.action, async (client) => {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      system: opts.system,
      output_config: { effort: opts.effort ?? "medium", format: zodOutputFormat(opts.schema) },
      messages: [{ role: "user", content: opts.content }],
    });
    const response = await stream.finalMessage();
    if (response.stop_reason === "refusal") throw new AiCallError("refusal", "The AI declined this request.");
    if (response.stop_reason === "max_tokens") throw new AiCallError("max_tokens", "The AI response was too long to finish.");
    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new AiCallError("parse", `The AI response wasn't valid JSON (stop reason ${response.stop_reason}).`);
    }
    const parsed = opts.schema.safeParse(json);
    if (!parsed.success) throw new AiCallError("parse", `The AI response didn't match the expected shape: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    return parsed.data as z.infer<S>;
  });
}

export class AiCallError extends Error {
  constructor(public kind: string, message: string) {
    super(message);
  }
}

/** Plain-language explanation of an AI failure, plus the technical detail for whoever fixes it. */
export function describeAiError(e: unknown): { message: string; detail: string } {
  const detail = e instanceof Anthropic.APIError ? `${e.status ?? "no status"} ${e.name}: ${e.message}` : e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  if (e instanceof AiUnavailable) return { message: e.message, detail };
  if (e instanceof Anthropic.APIError && /organization_on_hold|organization has been disabled/i.test(e.message)) return { message: "The Anthropic organization behind this API key has been put on hold, so every AI request is refused. An organization admin can appeal in the Anthropic Console, or you can switch to a key from a different organization.", detail };
  if (e instanceof Anthropic.AuthenticationError) return { message: "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY in your hosting settings, then redeploy.", detail };
  if (e instanceof Anthropic.PermissionDeniedError) return { message: "The Anthropic API key doesn't have access to this model or feature.", detail };
  if (e instanceof Anthropic.NotFoundError) return { message: `The AI model (${MODEL}) wasn't found for this API key.`, detail };
  if (e instanceof Anthropic.RateLimitError) return { message: "The AI is rate-limited right now. Try again in a minute.", detail };
  if (e instanceof Anthropic.APIError && /credit balance|billing|purchase credits/i.test(e.message)) return { message: "The Anthropic account behind the API key is out of credits. Add credits in the Anthropic Console under Billing.", detail };
  if (e instanceof Anthropic.APIError && (e.status === 529 || e.status === 500 || e.status === 503)) return { message: "The AI service is overloaded right now. Try again in a few minutes.", detail };
  if (e instanceof Anthropic.APIConnectionError) return { message: "Couldn't reach the AI service (network or timeout). Try again.", detail };
  if (e instanceof AiCallError) return { message: e.message, detail };
  return { message: "The AI couldn't finish this time. Try again.", detail };
}

/** Tiny round trip used by the settings page to check the key, model and account. */
export async function pingAi(): Promise<{ ok: true; ms: number } | { ok: false; message: string; detail: string }> {
  if (!aiEnabled()) return { ok: false, message: "No ANTHROPIC_API_KEY is set.", detail: "" };
  const t = Date.now();
  try {
    await new Anthropic({ maxRetries: 0 }).messages.create({ model: MODEL, max_tokens: 16, messages: [{ role: "user", content: "Reply with OK." }] });
    return { ok: true, ms: Date.now() - t };
  } catch (e) {
    return { ok: false, ...describeAiError(e) };
  }
}
