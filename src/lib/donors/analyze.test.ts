import { describe, it, expect } from "vitest";
import { analyze, fiscalYear, forecast, forecastInputs, yearComparison, whatIf, bandOf, type Gift } from "./analyze";
import { findings } from "./findings";

const g = (donorId: string, date: string, amount: number): Gift => ({ donorId, date, amount });

// Hand-built file covering every FEP gain/loss category for Year 2 = 2024
const gifts: Gift[] = [
  g("old", "2022-03-01", 50), // gave 2022 only -> lapsed pool for 2024, recaptured in 2024
  g("old", "2024-05-01", 80),
  g("rep", "2022-01-01", 100), // repeat donor, lapses in 2024
  g("rep", "2023-01-01", 100),
  g("ln", "2023-06-01", 40), // new in 2023, lapses in 2024 -> lapsed new
  g("up", "2022-02-01", 10),
  g("up", "2023-02-01", 100),
  g("up", "2024-02-01", 150), // upgraded
  g("up", "2024-03-01", 50),
  g("same", "2023-04-01", 25),
  g("same", "2024-04-01", 25), // same (also new in 2023 -> retained new)
  g("down", "2023-07-01", 500),
  g("down", "2024-07-01", 300), // downgraded
  g("new", "2024-09-01", 60), // new
];

describe("fiscal year", () => {
  it("labels by the calendar year the fiscal year ends in", () => {
    expect(fiscalYear("2024-12-15", 12)).toBe(2024);
    expect(fiscalYear("2024-07-01", 6)).toBe(2025);
    expect(fiscalYear("2024-06-30", 6)).toBe(2024);
  });
});

describe("bands", () => {
  it("uses FEP giving levels", () => {
    expect(bandOf(99.99)).toBe("under100");
    expect(bandOf(100)).toBe("100to249");
    expect(bandOf(999)).toBe("250to999");
    expect(bandOf(1000)).toBe("1000to4999");
    expect(bandOf(5000)).toBe("5000up");
  });
});

describe("growth-in-giving categories", () => {
  const a = analyze(gifts, { includePartialYear: true });
  const y = a.gig.find((x) => x.year === 2024)!;
  it("classifies every donor", () => {
    expect(y.categories.new).toEqual({ donorsY1: 0, donorsY2: 1, dollarsY1: 0, dollarsY2: 60 });
    expect(y.categories.recaptured).toEqual({ donorsY1: 0, donorsY2: 1, dollarsY1: 0, dollarsY2: 80 });
    expect(y.categories.upgraded).toEqual({ donorsY1: 1, donorsY2: 1, dollarsY1: 100, dollarsY2: 200 });
    expect(y.categories.same).toEqual({ donorsY1: 1, donorsY2: 1, dollarsY1: 25, dollarsY2: 25 });
    expect(y.categories.downgraded).toEqual({ donorsY1: 1, donorsY2: 1, dollarsY1: 500, dollarsY2: 300 });
    expect(y.categories.lapsedNew).toEqual({ donorsY1: 1, donorsY2: 0, dollarsY1: 40, dollarsY2: 0 });
    expect(y.categories.lapsedRepeat).toEqual({ donorsY1: 1, donorsY2: 0, dollarsY1: 100, dollarsY2: 0 });
  });
  it("computes gains, losses and net like the GiG report", () => {
    expect(y.gains.dollars).toBe(60 + 80 + 100);
    expect(y.losses.dollars).toBe(-200 - 40 - 100);
    expect(y.net.dollars).toBe(665 - 765);
    expect(y.totals.dollarsY1).toBe(765);
    expect(y.totals.dollarsY2).toBe(665);
  });
  it("computes retention rates", () => {
    // Y1 (2023) donors: rep, ln, up, same, down = 5; retained: up, same, down = 3
    expect(y.retention.overall).toBeCloseTo(3 / 5);
    // new in 2023: ln, same, down -> retained same, down
    expect(y.retention.newDonor).toBeCloseTo(2 / 3);
    // repeat in 2023: rep, up -> retained up
    expect(y.retention.repeat).toBeCloseTo(1 / 2);
    expect(y.retention.dollars).toBeCloseTo(525 / 765);
    // lapsed pool going into 2024: "old" only (gave 2022, not 2023)
    expect(y.lapsedPool).toBe(1);
    expect(y.retention.recapture).toBe(1);
    expect(y.recapturedLapsed1yr).toBe(1);
  });
  it("produces year stats and cohorts", () => {
    const s = a.yearStats.find((x) => x.year === 2024)!;
    expect(s.donors).toBe(5);
    expect(s.gifts).toBe(6);
    expect(s.dollars).toBe(665);
    expect(s.newDonors).toBe(1);
    const c2022 = a.cohorts.find((c) => c.year === 2022)!;
    expect(c2022.donors).toBe(3);
    expect(c2022.survival[0]).toBe(1);
  });
  it("respects fiscal years", () => {
    const b = analyze([g("x", "2023-07-01", 10), g("x", "2024-06-30", 10), g("x", "2024-07-01", 10)], { fiscalYearEndMonth: 6 });
    expect(b.years).toEqual([2024, 2025]);
    expect(b.yearStats[0].dollars).toBe(20);
  });
  it("computes ROI when expenses are given", () => {
    const b = analyze(gifts, { includePartialYear: true, expenses: { 2024: 133 } });
    const s = b.yearStats.at(-1)!;
    expect(s.costPerDollar).toBeCloseTo(0.2);
    expect(s.roi).toBeCloseTo(4);
  });
});

describe("partial years", () => {
  it("leaves out a trailing fiscal year that is not complete", () => {
    const a = analyze([...gifts, g("late", "2025-02-01", 10)]);
    expect(a.excludedPartialYear).toEqual({ year: 2025, lastGiftDate: "2025-02-01" });
    expect(a.lastYear).toBe(2024);
    expect(analyze([...gifts, g("late", "2025-02-01", 10)], { includePartialYear: true }).lastYear).toBe(2025);
  });
  it("keeps a complete final year", () => {
    expect(analyze([...gifts, g("late", "2024-12-20", 10)]).excludedPartialYear).toBeNull();
  });
});

describe("LTV and forecasts", () => {
  it("two-stage LTV follows the formula", () => {
    const a = analyze(gifts, { includePartialYear: true });
    const l = a.ltv;
    expect(l.twoStage).toBeCloseTo(l.avgFirstYear + (l.rNew * l.avgRepeatYear) / (1 - l.rRepeat));
    expect(l.twoStageDiscounted).toBeLessThan(l.twoStage);
  });
  it("forecast flows donors through retention", () => {
    const f = forecast({ donors: 1000, newDonors: 400, repeatDonors: 600, rNew: 0.2, rRepeat: 0.6, recapturedPerYear: 50, avgNewGift: 100, avgRepeatGift: 200, avgRecapturedGift: 120 }, 2024, 2);
    expect(f[0].retainedDonors).toBe(400 * 0.2 + 600 * 0.6);
    expect(f[0].donors).toBe(440 + 50 + 400);
    expect(f[0].dollars).toBe(440 * 200 + 50 * 120 + 400 * 100);
    expect(f[1].retainedDonors).toBe(Math.round(400 * 0.2 + 490 * 0.6));
  });
  it("what-if mirrors the FEP template", () => {
    const a = analyze(gifts, { includePartialYear: true });
    const w = whatIf(a.gig.at(-1)!);
    expect(w[0].net).toBe(-100);
    expect(w[3].losses).toBeCloseTo(-340 * 0.6);
  });
  it("findings never throw and are ranked", () => {
    const f = findings(analyze(gifts, { includePartialYear: true }));
    for (let i = 1; i < f.length; i++) expect(f[i - 1].score).toBeGreaterThanOrEqual(f[i].score);
  });
});

describe("retention history for planning", () => {
  const all = (year: number) =>
    Array.from({ length: 100 }, (_, id) => g(String(id), year + "-12-31", 100));

  it("does not extrapolate from a single year", () => {
    const a = analyze(all(2027));
    expect(forecast(a.baseRates, 2027)).toEqual([]);
  });

  it.each([2026, 2025])("preserves perfect renewal with history starting in %i", (startYear) => {
    const a = analyze([...(startYear === 2025 ? all(2025) : []), ...all(2026), ...all(2027)]);
    expect(a.baseRates.rRepeat).toBe(1);
    expect(a.projection.retainedDollars).toBe(10000);
    expect(forecast(a.baseRates, 2027)).toHaveLength(5);
    expect(forecast(a.baseRates, 2027)[0]).toMatchObject({year: 2028, donors: 100, dollars: 10000});
  });

  it("distinguishes zero observed repeat renewals from an absent cohort", () => {
    const a = analyze([g("old", "2025-12-31", 25), g("old", "2026-12-31", 25),
      g("new", "2026-12-31", 25), g("new", "2027-12-31", 25)]);
    expect(a.gig.at(-1)?.retention.overall).toBe(0.5);
    expect(a.baseRates.rRepeat).toBe(0);
  });
});

describe("missing history and saved reports", () => {
  it("does not interpret a gap as a loss, gain or fresh baseline", () => {
    const a = analyze([2024, 2025, 2027].map(y => g("h", y + "-12-31", 100)));
    expect(a.yearStats.map(y => y.year)).toEqual([2024, 2025, 2027]);
    expect(a.gig.map(y => y.year)).toEqual([2025]);
    expect(yearComparison(a)).toBeUndefined();
    expect(forecast(a.baseRates, a.lastYear)).toEqual([]);
    expect(findings(a)).toEqual([]);
  });

  it("keeps projections for the latest consecutive pair after an older gap", () => {
    const a = analyze([2023, 2026, 2027].map(y => g("h", y + "-12-31", 100)));
    expect(yearComparison(a)?.year).toBe(2027);
    expect(forecast(a.baseRates, a.lastYear)[0].dollars).toBe(100);
  });

  it("repairs cached two-year rates from aggregates without rewriting them", () => {
    const a = analyze([g("h", "2026-12-31", 100), g("h", "2027-12-31", 100)]);
    delete a.baseRates.hasHistory;
    a.baseRates.rRepeat = 0;
    expect(forecast(forecastInputs(a), a.lastYear)[0].dollars).toBe(100);
    expect(a.baseRates.rRepeat).toBe(0);
    expect(findings(a).some(f => f.id === "repeat-retention-low")).toBe(false);
    a.gig[0].totals.donorsY1 = 0;
    expect(forecast(forecastInputs(a), a.lastYear)).toEqual([]);
  });
});
