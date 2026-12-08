import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { PlanTier } from "@prisma/client";
import { z } from "zod";
import { structured } from "../ai";
import type { Analysis } from "../donors/analyze";
import type { Finding } from "../donors/findings";
import { BENCHMARKS } from "../donors/benchmarks";
import { PlanSchema, type Interview, type Plan } from "./types";
import { SIZE_GUIDANCE } from "./playbook";

const SYSTEM = `You are a senior nonprofit development (fundraising) strategist helping an organization write its development plan inside Tributary, a strategy app.
Write in plain, warm, direct language for executive directors and boards. Be specific to this organization: use its numbers, its words and its situation. Avoid generic filler.
Ground every number in the data provided. Never invent donor counts, dollar figures or benchmarks that are not in the input; when a baseline is unknown, write "Not yet measured".
Individual giving analysis follows the AFP Fundraising Effectiveness Project (FEP) definitions: new, recaptured, upgraded, same, downgraded, lapsed new, lapsed repeat.
Scale advice to the organization's size: a small organization needs a few focused, doable strategies, while a large one needs portfolio metrics and specialized programs.`;

export function analysisDigest(a: Analysis | null) {
  if (!a) return null;
  const g = a.gig.at(-1);
  const ys = a.yearStats.at(-1)!;
  return {
    years: `${a.firstYear}-${a.lastYear}`,
    latestYear: ys.year,
    donors: ys.donors,
    dollars: Math.round(ys.dollars),
    newDonors: ys.newDonors,
    avgGift: Math.round(ys.avgGift),
    monthlyDonors: ys.monthlyDonors,
    trend: a.yearStats.map((y) => ({ year: y.year, donors: y.donors, dollars: Math.round(y.dollars) })),
    retention: g && { overall: +g.retention.overall.toFixed(3), firstYear: +g.retention.newDonor.toFixed(3), repeat: +g.retention.repeat.toFixed(3), dollars: +g.retention.dollars.toFixed(3), recapture: +g.retention.recapture.toFixed(3) },
    gainsLosses: g && { gains: Math.round(g.gains.dollars), losses: Math.round(g.losses.dollars), net: Math.round(g.net.dollars), byCategory: Object.fromEntries(Object.entries(g.categories).map(([k, v]) => [k, { donorsY1: v.donorsY1, donorsY2: v.donorsY2, dollarsY1: Math.round(v.dollarsY1), dollarsY2: Math.round(v.dollarsY2) }])) },
    givingLevels: g && Object.fromEntries(Object.entries(g.bands).map(([k, v]) => [k, { donors: v.donorsY2, dollars: Math.round(v.dollarsY2), retention: +v.retention.toFixed(3) }])),
    concentration: { top1pctShare: +a.concentration.top1Share.toFixed(3), top10pctShare: +a.concentration.top10Share.toFixed(3) },
    ltvTwoStage: Math.round(a.ltv.twoStage),
    projectedNextYear: { retainedDonors: a.projection.retainedDonors, retainedDollars: a.projection.retainedDollars },
    costPerDollar: ys.costPerDollar,
    channels: a.channels?.slice(0, 6),
    benchmarks: { source: BENCHMARKS.source, overallRetention: BENCHMARKS.overallRetention, firstYearRetention: BENCHMARKS.newDonorRetention, repeatRetention: BENCHMARKS.repeatDonorRetention },
  };
}

const PriorPlanRead = z.object({
  summary: z.string(),
  goals: z.array(z.string()),
  strategies: z.array(z.string()),
  results: z.array(z.string()),
  followupQuestions: z.array(z.string()),
});
export type PriorPlanRead = z.infer<typeof PriorPlanRead>;

/** Reads a previous development or strategic plan and drafts follow-up questions about where to go next. */
export async function readPriorPlan(ctx: { orgId: string; plan: PlanTier }, input: { text?: string; pdfBase64?: string }, iv: Interview): Promise<PriorPlanRead> {
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.pdfBase64) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: input.pdfBase64 } });
  content.push({
    type: "text",
    text: `${input.text ? `<previous_plan>\n${input.text}\n</previous_plan>\n\n` : ""}This is the organization's previous plan. Context from their interview so far: ${JSON.stringify({ budgetBand: iv.budgetBand, priorities: iv.priorities, challenges: iv.challenges })}.
Summarize the previous plan, list its goals, main strategies and any results it reports. Then write 3 to 5 short follow-up questions that will help decide where to go from here, for example which goals were met, what changed, what to stop, and what new ambitions they have. Ask about things the plan leaves unclear rather than things already answered.`,
  });
  return structured({ ...ctx, action: "priorPlanRead", system: SYSTEM, content, schema: PriorPlanRead, effort: "low" });
}

/** Writes the full development plan, grounded in the rule-based draft and donor analysis. */
export async function draftPlan(ctx: { orgId: string; plan: PlanTier }, iv: Interview, analysis: Analysis | null, findings: Finding[], baseline: Plan): Promise<Plan> {
  const band = SIZE_GUIDANCE[iv.budgetBand];
  const text = `<interview>\n${JSON.stringify({ ...iv, priorPlanText: undefined }, null, 1)}\n</interview>
${iv.priorPlanText ? `<previous_plan>\n${iv.priorPlanText.slice(0, 40000)}\n</previous_plan>\n` : ""}
<donor_file_analysis>\n${JSON.stringify(analysisDigest(analysis))}\n</donor_file_analysis>
<findings>\n${JSON.stringify(findings.slice(0, 8).map((f) => ({ kind: f.kind, title: f.title, detail: f.detail, recommendation: f.recommendation })))}\n</findings>
<size_guidance band="${band.label}">\n${band.focus.join("\n")}\n</size_guidance>
<draft_plan>\n${JSON.stringify(baseline)}\n</draft_plan>

Write this organization's development plan. Start from the draft plan, which already has sound targets computed from their data, and improve it:
- Rewrite the summary, priorities and strategies so they speak directly to this organization's interview answers, challenges, what worked and what didn't${iv.priorPlanText ? ", and how this plan builds on the previous plan and the follow-up answers" : ""}.
- Keep stream baselines exactly as in the draft. Adjust targets only with a stated reason, and keep goal.target equal to the interview's revenueGoal when one is given.
- Every strategy needs a clear owner, timing and 1 to 3 measurable KPIs with baseline and target.
- Recommendations for individual giving must cite the donor file analysis.
- Give 3 to 5 priorities, a quarterly calendar, staffing notes, risks with mitigations, and 4 to 6 next steps for the first 90 days.`;
  return structured({ ...ctx, action: "planDraft", system: SYSTEM, content: [{ type: "text", text }], schema: PlanSchema, effort: "medium" });
}

/** Revises an existing plan per the user's instruction. */
export async function revisePlan(ctx: { orgId: string; plan: PlanTier }, current: Plan, instruction: string, analysis: Analysis | null): Promise<Plan> {
  const text = `<current_plan>\n${JSON.stringify(current)}\n</current_plan>
<donor_file_analysis>\n${JSON.stringify(analysisDigest(analysis))}\n</donor_file_analysis>
<instruction>\n${instruction}\n</instruction>

Revise the plan to follow the instruction. Keep everything the instruction doesn't touch as it is, including any edits the team made by hand.`;
  return structured({ ...ctx, action: "revise", system: SYSTEM, content: [{ type: "text", text }], schema: PlanSchema, effort: "low" });
}
