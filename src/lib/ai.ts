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

/** Structured call: returns parsed output matching `schema`, or throws. */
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
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: opts.system,
      output_config: { effort: opts.effort ?? "medium", format: zodOutputFormat(opts.schema) },
      messages: [{ role: "user", content: opts.content }],
    });
    if (response.stop_reason === "refusal") throw new Error("The AI declined this request.");
    if (response.stop_reason === "max_tokens") throw new Error("The AI response was too long.");
    if (!response.parsed_output) throw new Error("The AI response could not be read.");
    return response.parsed_output as z.infer<S>;
  });
}
