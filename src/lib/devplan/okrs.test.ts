import { describe, it, expect } from "vitest";
import { generatePlan, applyConstraints } from "./playbook";
import { fallbackOkrs, parseKpiValue } from "./okrs";
import { mentionsExcluded } from "./types";

const iv = { budgetBand: "1m10m" as const, mix: { individual: 400000, corporate: 50000, foundations: 300000, events: 120000 }, horizon: 1 as const, priorities: ["Grow corporate partnerships", "Diversify revenue"] };

describe("constraints", () => {
  it("drops an excluded stream and every mention of it", () => {
    const plan = generatePlan({ ...iv, excludedStreams: ["corporate"] }, null, []);
    expect(plan.streams.some((s) => s.key === "corporate")).toBe(false);
    const text = JSON.stringify({ ...plan, summary: "", title: "" });
    expect(mentionsExcluded(text, ["corporate"])).toBe(false);
  });
  it("still includes the stream when not excluded", () => {
    const plan = generatePlan(iv, null, []);
    expect(plan.streams.some((s) => s.key === "corporate")).toBe(true);
  });
  it("cleans an AI-written plan after the fact", () => {
    const plan = generatePlan(iv, null, []);
    const cleaned = applyConstraints(plan, ["events", "corporate"]);
    expect(cleaned.streams.map((s) => s.key)).not.toContain("events");
    expect(cleaned.priorities.map((p) => p.title)).not.toContain("Grow corporate partnerships");
  });
});

describe("OKR fallback", () => {
  it("parses KPI values", () => {
    expect(parseKpiValue("35%")).toEqual({ value: 35, unit: "%" });
    expect(parseKpiValue("$12,500")).toEqual({ value: 12500, unit: "$" });
    expect(parseKpiValue("150 donors")).toEqual({ value: 150, unit: "donors" });
    expect(parseKpiValue("Tracked")).toBeNull();
  });
  it("builds one objective per stream with revenue KRs and dependencies", () => {
    const plan = generatePlan(iv, null, []);
    const p = fallbackOkrs(plan);
    expect(p.objectives).toHaveLength(plan.streams.length);
    for (const o of p.objectives) expect(o.keyResults[0].unit).toBe("$");
    const mg = p.objectives.find((o) => o.streamKey === "majorGifts");
    expect(mg?.dependsOn[0]?.id).toBe("D-individual");
  });
});
