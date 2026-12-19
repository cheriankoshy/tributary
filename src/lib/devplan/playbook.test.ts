import { describe, it, expect } from "vitest";
import { generatePlan } from "./playbook";
import { PlanSchema } from "./types";
import { analyze } from "../donors/analyze";
import { findings } from "../donors/findings";
import { sampleGifts } from "../donors/sample";

describe("rule-based development plan", () => {
  it("builds a valid plan without donor data", () => {
    const p = generatePlan({ budgetBand: "lt250k", mix: { individual: 80000, events: 60000, foundations: 40000 }, horizon: 1, priorities: [], boardGivingPct: 60 }, null, []);
    expect(PlanSchema.safeParse(p).success).toBe(true);
    expect(p.goal.baseline).toBe(180000);
    expect(p.priorities.some((x) => x.title.includes("board giving"))).toBe(true);
    expect(p.streams.find((s) => s.key === "events")?.role).toBe("reduce");
  });
  it("uses donor analysis for individual giving targets and KPIs", () => {
    const a = analyze(sampleGifts());
    const p = generatePlan({ budgetBand: "1m10m", mix: { foundations: 900000, government: 200000 }, horizon: 3, priorities: ["Start a planned giving program"], revenueGoal: 2500000 }, a, findings(a));
    expect(PlanSchema.safeParse(p).success).toBe(true);
    const ind = p.streams.find((s) => s.key === "individual")!;
    expect(ind.baseline).toBe(Math.round(a.yearStats.at(-1)!.dollars));
    expect(ind.target).toBeGreaterThanOrEqual(ind.baseline);
    expect(ind.strategies[0].kpis[0].name).toBe("First-year retention");
    expect(p.goal.target).toBe(2500000);
    expect(p.streams.some((s) => s.key === "plannedGiving")).toBe(true);
    expect(p.individualGiving.insights.length).toBeGreaterThan(0);
  });
});

it("uses the stated fallback assumption rather than an empty projection when a year is missing", () => {
  const a = analyze([2024, 2025, 2027].map(year => ({ donorId: "h", date: year + "-12-31", amount: 100 })));
  const p = generatePlan({ budgetBand: "lt250k", mix: {}, horizon: 1, priorities: [] }, a, findings(a));
  expect(p.streams.find(s => s.key === "individual")?.target).toBe(108);
  expect(p.goal.rationale).toContain("8% growth assumed");
  expect(p.individualGiving.headline).toContain("consecutive");
});
