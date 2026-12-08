import { describe, it, expect } from "vitest";
import { parseCsv, guessMapping, toIsoDate, toAmount, toGiftRows } from "./parse";

describe("donor file parsing", () => {
  it("parses quoted CSV", () => {
    expect(parseCsv('Acct,Date,Amt\r\n1,"1/2/2024","$1,250.00"\n2,2024-03-04,50\n')).toEqual([["Acct", "Date", "Amt"], ["1", "1/2/2024", "$1,250.00"], ["2", "2024-03-04", "50"]]);
  });
  it("guesses FEP-style headers", () => {
    expect(guessMapping(["Acct", "Date", "Amt"])).toEqual({ donorId: 0, date: 1, amount: 2 });
    expect(guessMapping(["Constituent ID", "Gift Date", "Gift Amount", "Appeal", "Recurring"])).toMatchObject({ donorId: 0, date: 1, amount: 2, channel: 3, recurring: 4 });
  });
  it("normalizes dates and amounts", () => {
    expect(toIsoDate("1/2/2024")).toBe("2024-01-02");
    expect(toIsoDate("1/2/2024", true)).toBe("2024-02-01");
    expect(toIsoDate("25/12/23")).toBe("2023-12-25");
    expect(toIsoDate(45292)).toBe("2024-01-01");
    expect(toIsoDate(new Date(Date.UTC(2024, 5, 30)))).toBe("2024-06-30");
    expect(toIsoDate("20240315")).toBe("2024-03-15");
    expect(toAmount("$1,250.50")).toBe(1250.5);
    expect(toAmount("(25)")).toBe(-25);
  });
  it("skips bad rows and reports them", () => {
    const r = toGiftRows([["a", "50", "2024-01-01"], ["", "50", "2024-01-01"], ["b", "-5", "2024-01-01"], ["c", "10", "nope"]], { donorId: 0, amount: 1, date: 2 });
    expect(r.rows).toEqual([["a", 50, "2024-01-01", null, null, null]]);
    expect(r.skipped).toBe(3);
  });
});
