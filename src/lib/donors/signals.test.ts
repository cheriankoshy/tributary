import { describe, it, expect } from "vitest";
import { computeSignals, fillTemplate } from "./signals";
import { buildScorecard } from "./scorecard";
import { analyze, type Gift } from "./analyze";
import { sampleGifts } from "./sample";

const g = (donorId: string, date: string, amount: number, recurring = false): Gift => ({ donorId, date, amount, recurring });

describe("signals", () => {
  const gifts: Gift[] = [
    // as-of anchor
    g("anchor", "2026-11-30", 25),
    // renewal due: last gift 350 days before 2026-11-30
    g("due", "2024-12-10", 100), g("due", "2025-12-15", 500),
    // second-gift window: first gift 45 days ago
    g("newbie", "2026-10-16", 50),
    // monthly donor missed: monthly gifts stopped 3 months ago
    ...["2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08"].map((m) => g("monthly", `${m}-05`, 20, true)),
    // just lapsed: 14 months
    g("lapsed", "2025-09-20", 300),
    // upgrade-ready: steady $250 each of 3 years
    g("steady", "2024-02-01", 250), g("steady", "2025-02-01", 250), g("steady", "2026-02-01", 250),
  ];
  const s = computeSignals(gifts)!;
  const ids = (k: string) => s.lists.find((l) => l.key === k)!.donors.map((d) => d.donorId);
  it("uses the newest gift as the as-of date", () => expect(s.asOf).toBe("2026-11-30"));
  it("finds renewals due", () => expect(ids("renewalsDue")).toEqual(["due"]));
  it("finds the second-gift window", () => expect(ids("secondGift")).toContain("newbie"));
  it("finds missed monthly gifts", () => expect(ids("monthlyMissed")).toEqual(["monthly"]));
  it("finds just lapsed donors", () => expect(ids("justLapsed")).toEqual(["lapsed"]));
  it("finds upgrade-ready donors", () => expect(ids("upgradeReady")).toEqual(["steady"]));
  it("stakes renewals on last year's giving", () => expect(s.lists.find((l) => l.key === "renewalsDue")!.dollarsAtStake).toBe(500));
  it("fills task templates", () => expect(fillTemplate("Renewal ask: donor {id} (gave {amount} last year)", s.lists.find((l) => l.key === "renewalsDue")!.donors[0], "renewalsDue")).toBe("Renewal ask: donor due (gave $500 last year)"));
  it("never puts a donor on two lists", () => {
    const all = s.lists.flatMap((l) => l.donors.map((d) => d.donorId));
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("scorecard on sample data", () => {
  const gifts = sampleGifts({ startYear: 2021, years: 6 });
  const a = analyze(gifts);
  const s = computeSignals(gifts)!;
  const rows = buildScorecard(a, s, { renewalsDue: { planned: 0, total: s.lists.find((l) => l.key === "renewalsDue")!.count } });
  it("has both signals and results", () => {
    expect(rows.some((r) => r.kind === "signal")).toBe(true);
    expect(rows.some((r) => r.kind === "result")).toBe(true);
  });
  it("every row says when to check and what to do", () => {
    for (const r of rows) {
      expect(r.cadence).toBeTruthy();
      expect(r.whenItMoves.length).toBeGreaterThan(20);
    }
  });
  it("flags unplanned renewals", () => {
    const due = rows.find((r) => r.key === "renewalsDue")!;
    if (s.lists.find((l) => l.key === "renewalsDue")!.count > 0) expect(due.status).toBe("act");
  });
  it("produces a renewal pace", () => expect(s.renewalPace.current).not.toBeNull());
});
