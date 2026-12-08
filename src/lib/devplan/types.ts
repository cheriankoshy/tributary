import { z } from "zod";

export const STREAMS = [
  { key: "individual", label: "Individual giving (annual fund)" },
  { key: "majorGifts", label: "Major gifts" },
  { key: "foundations", label: "Foundation grants" },
  { key: "corporate", label: "Corporate giving and sponsorship" },
  { key: "government", label: "Government grants and contracts" },
  { key: "events", label: "Events" },
  { key: "plannedGiving", label: "Planned giving and bequests" },
  { key: "other", label: "Other or earned revenue" },
] as const;
export type StreamKey = (typeof STREAMS)[number]["key"];
export const STREAM_LABEL = Object.fromEntries(STREAMS.map((s) => [s.key, s.label])) as Record<StreamKey, string>;

/** Words that mark a strategy, action or priority as belonging to a revenue stream, so excluded streams can be kept out. */
export const STREAM_TERMS: Partial<Record<StreamKey, RegExp>> = {
  corporate: /\b(corporate|corporation|business(es)?|sponsor(s|ship|ships)?|cause[- ]marketing|employee giving|matching gifts?)\b/i,
  events: /\b(events?|gala|galas|auction|golf|run\/walk|fundraising dinner)\b/i,
  government: /\b(government|federal|state contract|municipal|county)\b/i,
  plannedGiving: /\b(planned giving|bequests?|legacy (society|giving)|estate gifts?)\b/i,
  majorGifts: /\b(major gifts?|major donors?|principal gifts?)\b/i,
  foundations: /\b(foundations?|grant ?writing|grant proposals?)\b/i,
};

/** True when text is about one of the excluded streams. */
export function mentionsExcluded(text: string, excluded: readonly string[]) {
  return excluded.some((k) => STREAM_TERMS[k as StreamKey]?.test(text));
}

export const BUDGET_BANDS = [
  { key: "lt250k", label: "Under $250,000" },
  { key: "250k1m", label: "$250,000 – $1 million" },
  { key: "1m10m", label: "$1 million – $10 million" },
  { key: "gt10m", label: "Over $10 million" },
] as const;
export type BudgetBand = (typeof BUDGET_BANDS)[number]["key"];

export const PRIORITIES = [
  "Grow the number of donors",
  "Keep more of the donors we have",
  "Build a major gifts program",
  "Diversify revenue",
  "Launch or grow monthly giving",
  "Start a planned giving program",
  "Increase board giving and engagement",
  "Win more foundation grants",
  "Grow corporate partnerships",
  "Prepare for a capital or comprehensive campaign",
  "Improve fundraising efficiency",
] as const;

export const InterviewSchema = z.object({
  orgName: z.string().max(200).optional(),
  mission: z.string().max(2000).optional(),
  budgetBand: z.enum(["lt250k", "250k1m", "1m10m", "gt10m"]),
  annualBudget: z.number().nonnegative().optional(),
  mix: z.record(z.string(), z.number().nonnegative()).default({}),
  devStaffFte: z.number().nonnegative().optional(),
  boardSize: z.number().int().nonnegative().optional(),
  boardGivingPct: z.number().min(0).max(100).optional(),
  orgAgeYears: z.number().int().nonnegative().optional(),
  hasMonthlyProgram: z.boolean().optional(),
  hasPlannedGiving: z.boolean().optional(),
  revenueGoal: z.number().nonnegative().optional(),
  horizon: z.union([z.literal(1), z.literal(3)]).default(1),
  priorities: z.array(z.string().max(200)).max(11).default([]),
  challenges: z.string().max(4000).optional(),
  worked: z.string().max(4000).optional(),
  didnt: z.string().max(4000).optional(),
  excludedStreams: z.array(z.string().max(40)).max(8).optional(),
  constraints: z.string().max(4000).optional(),
  donorDatasetId: z.string().max(40).optional(),
  priorPlanText: z.string().max(60000).optional(),
  followups: z.array(z.object({ q: z.string(), a: z.string() })).max(10).optional(),
});
export type Interview = z.infer<typeof InterviewSchema>;

const Kpi = z.object({ name: z.string(), baseline: z.string(), target: z.string() });
const Strategy = z.object({
  title: z.string(),
  detail: z.string(),
  owner: z.string(),
  timing: z.string(),
  kpis: z.array(Kpi),
});
export const PlanSchema = z.object({
  title: z.string(),
  summary: z.string(),
  goal: z.object({ baseline: z.number(), target: z.number(), rationale: z.string() }),
  priorities: z.array(z.object({ title: z.string(), why: z.string() })),
  streams: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      baseline: z.number(),
      target: z.number(),
      role: z.enum(["grow", "sustain", "start", "reduce"]),
      strategies: z.array(Strategy),
    }),
  ),
  individualGiving: z.object({ headline: z.string(), insights: z.array(z.string()) }),
  calendar: z.array(z.object({ period: z.string(), actions: z.array(z.string()) })),
  staffing: z.array(z.string()),
  risks: z.array(z.object({ risk: z.string(), mitigation: z.string() })),
  nextSteps: z.array(z.string()),
});
export type Plan = z.infer<typeof PlanSchema>;
export type PlanStrategy = z.infer<typeof Strategy>;
