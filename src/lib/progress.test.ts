import { describe, it, expect } from "vitest";
import { krProgress, objectiveProgress, health } from "./progress";
import { isWithinLimit, limitFor } from "./plans";
import { metricValue, metricSeries } from "./metrics";
import { slugify, num } from "./format";

describe("krProgress", () => {
  it("measures increasing targets", () => {
    expect(krProgress({ startValue: 0, targetValue: 200, currentValue: 50 })).toBe(0.25);
  });
  it("measures decreasing targets", () => {
    expect(krProgress({ startValue: 45, targetValue: 25, currentValue: 35 })).toBe(0.5);
  });
  it("clamps to 0..1", () => {
    expect(krProgress({ startValue: 0, targetValue: 10, currentValue: 20 })).toBe(1);
    expect(krProgress({ startValue: 10, targetValue: 20, currentValue: 0 })).toBe(0);
  });
  it("handles zero span", () => {
    expect(krProgress({ startValue: 5, targetValue: 5, currentValue: 5 })).toBe(1);
  });
});

describe("objectiveProgress", () => {
  it("averages key results", () => {
    expect(objectiveProgress({ keyResults: [{ startValue: 0, targetValue: 10, currentValue: 10 }, { startValue: 0, targetValue: 10, currentValue: 0 }] })).toBe(0.5);
  });
  it("rolls up from aligned children when it has no key results", () => {
    const child = { keyResults: [{ startValue: 0, targetValue: 4, currentValue: 3 }] };
    expect(objectiveProgress({ keyResults: [], children: [child, { keyResults: [] }] })).toBe(0.375);
  });
});

describe("health", () => {
  const start = new Date("2026-01-01");
  const due = new Date("2026-12-31");
  const mid = new Date("2026-07-02");
  it("is on track when progress keeps pace with time", () => expect(health(0.45, start, due, mid)).toBe("on_track"));
  it("is at risk when moderately behind", () => expect(health(0.25, start, due, mid)).toBe("at_risk"));
  it("is off track when far behind", () => expect(health(0.05, start, due, mid)).toBe("off_track"));
  it("is done at 100%", () => expect(health(1, start, due, mid)).toBe("done"));
  it("is not started early with no progress", () => expect(health(0, start, due, new Date("2026-01-03"))).toBe("not_started"));
});

describe("plan limits", () => {
  it("enforces free tier caps", () => {
    expect(isWithinLimit("FREE", "programs", 2)).toBe(true);
    expect(isWithinLimit("FREE", "programs", 3)).toBe(false);
  });
  it("treats unlimited as Infinity", () => {
    expect(limitFor("IMPACT", "members")).toBe(Infinity);
    expect(isWithinLimit("IMPACT", "members", 10_000)).toBe(true);
  });
});

describe("metrics", () => {
  const entries = [{ value: 10, date: new Date("2026-02-01") }, { value: 5, date: new Date("2026-01-01") }];
  it("sums cumulative metrics", () => expect(metricValue({ cumulative: true, entries })).toBe(15));
  it("takes latest for rate metrics", () => expect(metricValue({ cumulative: false, entries })).toBe(10));
  it("builds running series in date order", () => expect(metricSeries({ cumulative: true, entries })).toEqual([5, 15]));
});

describe("format", () => {
  it("slugifies org names", () => expect(slugify("Riverside Literacy Project!")).toBe("riverside-literacy-project"));
  it("formats units", () => {
    expect(num(42.5, "%")).toBe("42.5%");
    expect(num(1200, "$")).toBe("$1,200");
  });
});
