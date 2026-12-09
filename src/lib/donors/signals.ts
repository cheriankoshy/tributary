/**
 * Early signals and action lists from a donor file.
 *
 * Results (retention, dollars, LTV) tell you what happened. Signals are measured on rolling
 * windows as of the newest gift in the file and point at specific donors to contact now.
 * Pure functions only.
 */
import { fiscalYear, type Gift } from "./analyze";

const DAY = 864e5;

export interface ActionDonor {
  donorId: string;
  lastGiftDate: string;
  lastGiftAmount: number;
  /** giving in the 12 months ending at their last gift */
  lastYearTotal: number;
  lifetime: number;
  gifts: number;
  note: string;
}

export const ACTION_KEYS = ["renewalsDue", "secondGift", "monthlyMissed", "topQuiet", "justLapsed", "upgradeReady", "winBack"] as const;
export type ActionKey = (typeof ACTION_KEYS)[number];

export interface ActionList {
  key: ActionKey;
  title: string;
  why: string;
  action: string;
  /** Suggested task title; {id} and {amount} are filled in per donor */
  taskTemplate: string;
  /** Days from today to set the follow-up due date */
  dueInDays: number;
  count: number;
  dollarsAtStake: number;
  donors: ActionDonor[]; // capped
}

export interface PaceSignal {
  current: number | null;
  priorAtSamePoint: number | null;
  base: number;
}

export interface Signals {
  asOf: string;
  fiscalYear: number;
  /** share of the fiscal year elapsed at asOf (0-1) */
  yearElapsed: number;
  lists: ActionList[];
  /** of last fiscal year's donors, share who have given again so far this fiscal year, vs the same point last year */
  renewalPace: PaceSignal;
  /** new donors so far this fiscal year vs the same point last year */
  newDonorPace: { current: number; priorAtSamePoint: number };
  /** dollars so far this fiscal year vs the same point last year */
  dollarPace: { current: number; priorAtSamePoint: number };
  /** first-time donors acquired 3-9 months ago who gave a second gift within 90 days */
  secondGift90: { rate: number | null; base: number };
  monthlyDonors: number;
}

interface DonorAgg {
  id: string;
  dates: number[]; // sorted ms
  amounts: number[];
  recurringFlag: boolean;
  lifetime: number;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Start of the fiscal year with the given label (the year it ends in). */
function fyStart(fy: number, endMonth: number) {
  // FY ends at end of endMonth in calendar year fy, so starts the day after the previous one ended
  const startMonth = endMonth % 12; // 0-based month index of the first month
  const startYear = endMonth === 12 ? fy : fy - 1;
  return Date.UTC(startYear, startMonth, 1);
}

export function computeSignals(gifts: Gift[], opts: { fiscalYearEndMonth?: number; cap?: number } = {}): Signals | null {
  if (!gifts.length) return null;
  const endMonth = opts.fiscalYearEndMonth ?? 12;
  const cap = opts.cap ?? 250;

  const by = new Map<string, DonorAgg>();
  let asOfMs = 0;
  for (const g of gifts) {
    if (!(g.amount > 0)) continue;
    const t = ms(g.date);
    if (!Number.isFinite(t)) continue;
    if (t > asOfMs) asOfMs = t;
    let d = by.get(g.donorId);
    if (!d) by.set(g.donorId, (d = { id: g.donorId, dates: [], amounts: [], recurringFlag: false, lifetime: 0 }));
    d.dates.push(t);
    d.amounts.push(g.amount);
    d.lifetime += g.amount;
    if (g.recurring) d.recurringFlag = true;
  }
  // sort each donor's gifts by date
  for (const d of by.values()) {
    const idx = d.dates.map((_, i) => i).sort((a, b) => d.dates[a] - d.dates[b]);
    d.dates = idx.map((i) => d.dates[i]);
    d.amounts = idx.map((i) => d.amounts[i]);
  }
  const asOf = asOfMs;
  const daysAgo = (t: number) => Math.round((asOf - t) / DAY);
  const sumBetween = (d: DonorAgg, from: number, to: number) => d.dates.reduce((s, t, i) => (t > from && t <= to ? s + d.amounts[i] : s), 0);
  const countBetween = (d: DonorAgg, from: number, to: number) => d.dates.filter((t) => t > from && t <= to).length;

  const row = (d: DonorAgg, note: string): ActionDonor => {
    const last = d.dates.at(-1)!;
    return { donorId: d.id, lastGiftDate: iso(last), lastGiftAmount: d.amounts.at(-1)!, lastYearTotal: sumBetween(d, last - 365 * DAY, last), lifetime: d.lifetime, gifts: d.dates.length, note };
  };

  const donors = [...by.values()];
  const isMonthly = (d: DonorAgg) => d.recurringFlag || countBetween(d, asOf - 365 * DAY, asOf) >= 6;
  const monthly = donors.filter(isMonthly);

  // Top donors: top 10% by giving over the last 24 months (at least $1,000)
  const last24 = donors.map((d) => ({ d, v: sumBetween(d, asOf - 730 * DAY, asOf) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const topCut = Math.max(1000, last24[Math.max(0, Math.floor(last24.length * 0.1) - 1)]?.v ?? Infinity);
  const top = new Set(last24.filter((x) => x.v >= topCut).map((x) => x.d.id));

  const used = new Set<string>();
  const lists: ActionList[] = [];
  const make = (key: ActionKey, meta: Omit<ActionList, "key" | "count" | "dollarsAtStake" | "donors">, rows: ActionDonor[], stake: (r: ActionDonor) => number, exclusive = true) => {
    const filtered = exclusive ? rows.filter((r) => !used.has(r.donorId)) : rows;
    if (exclusive) for (const r of filtered) used.add(r.donorId);
    filtered.sort((a, b) => stake(b) - stake(a));
    lists.push({ key, ...meta, count: filtered.length, dollarsAtStake: Math.round(filtered.reduce((s, r) => s + stake(r), 0)), donors: filtered.slice(0, cap) });
  };

  // 1. Monthly donors who missed (most urgent: card failures are fixable)
  make(
    "monthlyMissed",
    {
      title: "Monthly donors who missed a gift",
      why: "A missed monthly gift is usually an expired card, not a decision to stop. Every month it goes unfixed, the odds of getting the donor back fall.",
      action: "Check the payment record, then call or email to update the card. Thank them for their monthly support first.",
      taskTemplate: "Fix monthly gift: donor {id} (last {amount})",
      dueInDays: 3,
    },
    monthly.filter((d) => daysAgo(d.dates.at(-1)!) > 45 && daysAgo(d.dates.at(-1)!) <= 365).map((d) => row(d, `${daysAgo(d.dates.at(-1)!)} days since last monthly gift`)),
    (r) => r.lastYearTotal,
  );

  // 2. Renewals due in the next 30 days: anniversary of their last gift, no gift since
  make(
    "renewalsDue",
    {
      title: "Renewals due in the next 30 days",
      why: "These donors gave about a year ago and haven't given since. Most annual donors renew close to their anniversary, and a donor asked before they lapse is far easier to keep than one you have to win back.",
      action: "Send a personal renewal ask that names last year's gift and what it made possible. Call the largest gifts first.",
      taskTemplate: "Renewal ask: donor {id} (gave {amount} last year)",
      dueInDays: 7,
    },
    donors.filter((d) => {
      const a = daysAgo(d.dates.at(-1)!);
      return a >= 335 && a < 365;
    }).map((d) => row(d, `Anniversary in ${365 - daysAgo(d.dates.at(-1)!)} days`)),
    (r) => r.lastYearTotal,
  );

  // 3. Second-gift window: first-time donors 30-90 days in
  make(
    "secondGift",
    {
      title: "New donors in the second-gift window",
      why: "First-year donors are where most donors are lost. Those who give a second time are far more likely to stay, and the 30-90 days after a first gift is when that ask works best.",
      action: "Make sure they got a thank-you and a welcome series, then make a specific second ask (monthly giving works well here).",
      taskTemplate: "Second-gift ask: new donor {id} (first gift {amount})",
      dueInDays: 7,
    },
    donors.filter((d) => d.dates.length === 1 && daysAgo(d.dates[0]) >= 30 && daysAgo(d.dates[0]) <= 90).map((d) => row(d, `First gift ${daysAgo(d.dates[0])} days ago`)),
    (r) => r.lastGiftAmount,
  );

  // 4. Top donors gone quiet: past their usual rhythm but not yet at the anniversary
  make(
    "topQuiet",
    {
      title: "Top donors who have gone quiet",
      why: "A handful of donors give most of the money. When one of them falls out of their usual rhythm, a personal touch now costs little; losing them costs a lot.",
      action: "Have the executive director or a board member reach out with a call, visit or update. No ask needed on the first touch.",
      taskTemplate: "Personal touch: top donor {id} (gave {amount} last year)",
      dueInDays: 14,
    },
    donors
      .filter((d) => {
        if (!top.has(d.id)) return false;
        const a = daysAgo(d.dates.at(-1)!);
        if (a < 120 || a >= 335) return false;
        const gaps = d.dates.slice(1).map((t, i) => (t - d.dates[i]) / DAY);
        const usual = gaps.length ? gaps.sort((x, y) => x - y)[gaps.length >> 1] : 365;
        return a > Math.max(120, usual * 1.5);
      })
      .map((d) => row(d, `${daysAgo(d.dates.at(-1)!)} days since last gift`)),
    (r) => r.lastYearTotal,
  );

  // 5. Just lapsed: 12-18 months since last gift, still recoverable
  make(
    "justLapsed",
    {
      title: "Donors who just lapsed",
      why: "These donors missed their renewal in the last six months. Recapture rates drop sharply after the first year, so this is the cheapest group to bring back.",
      action: "Send a 'we miss you' appeal that references their last gift, then follow up by phone with the larger donors.",
      taskTemplate: "Win back: donor {id} (last gift {amount})",
      dueInDays: 14,
    },
    donors.filter((d) => {
      const a = daysAgo(d.dates.at(-1)!);
      return a >= 365 && a < 548;
    }).map((d) => row(d, `Lapsed ${Math.round((daysAgo(d.dates.at(-1)!) - 365) / 30)} months`)),
    (r) => r.lastYearTotal,
  );

  // 6. Upgrade-ready: steady givers for 3+ years at the same level
  make(
    "upgradeReady",
    {
      title: "Loyal donors ready to be asked for more",
      why: "These donors have given at about the same level for three years running. Loyal donors are the most likely to upgrade, but most are never asked for a specific larger amount.",
      action: "In their next ask, name a specific amount about 15-25% above last year and tie it to a concrete result.",
      taskTemplate: "Upgrade ask: donor {id} (steady at {amount}/yr)",
      dueInDays: 30,
    },
    donors
      .filter((d) => {
        const y1 = sumBetween(d, asOf - 365 * DAY, asOf);
        const y2 = sumBetween(d, asOf - 730 * DAY, asOf - 365 * DAY);
        const y3 = sumBetween(d, asOf - 1095 * DAY, asOf - 730 * DAY);
        if (!(y1 > 0 && y2 > 0 && y3 > 0) || isMonthly(d)) return false;
        return Math.max(y1, y2, y3) / Math.min(y1, y2, y3) <= 1.15;
      })
      .map((d) => row(d, "Same level three years running")),
    (r) => r.lastYearTotal,
  );

  // 7. Win-back: lapsed 18-36 months with real history
  make(
    "winBack",
    {
      title: "Long-lapsed donors worth winning back",
      why: "These donors gave meaningfully or repeatedly but stopped 18 months to 3 years ago. A targeted reactivation costs less than acquiring a new donor.",
      action: "Include them in a reactivation mailing with a personal note; call anyone who gave $1,000 or more.",
      taskTemplate: "Reactivation: donor {id} (lifetime {amount})",
      dueInDays: 30,
    },
    donors
      .filter((d) => {
        const a = daysAgo(d.dates.at(-1)!);
        return a >= 548 && a < 1095 && (d.lifetime >= 250 || d.dates.length >= 3);
      })
      .map((d) => row(d, `Last gave ${iso(d.dates.at(-1)!)}`)),
    (r) => r.lifetime,
  );

  // ---- Pace signals: this fiscal year to date vs the same point last year ----
  const fy = fiscalYear(iso(asOf), endMonth);
  const start = fyStart(fy, endMonth);
  const prevStart = fyStart(fy - 1, endMonth);
  const prev2Start = fyStart(fy - 2, endMonth);
  const elapsed = asOf - start;
  const yearElapsed = Math.min(1, Math.max(0, elapsed / (start - prevStart)));
  const inRange = (d: DonorAgg, from: number, to: number) => d.dates.some((t) => t >= from && t <= to);

  const lastFyDonors = donors.filter((d) => inRange(d, prevStart, start - 1));
  const renewedNow = lastFyDonors.filter((d) => inRange(d, start, asOf)).length;
  const prior2Donors = donors.filter((d) => inRange(d, prev2Start, prevStart - 1));
  const renewedThen = prior2Donors.filter((d) => inRange(d, prevStart, prevStart + elapsed)).length;

  const firstGift = (d: DonorAgg) => d.dates[0];
  const newNow = donors.filter((d) => firstGift(d) >= start && firstGift(d) <= asOf).length;
  const newThen = donors.filter((d) => firstGift(d) >= prevStart && firstGift(d) <= prevStart + elapsed).length;
  const dollarsNow = donors.reduce((s, d) => s + sumBetween(d, start - 1, asOf), 0);
  const dollarsThen = donors.reduce((s, d) => s + sumBetween(d, prevStart - 1, prevStart + elapsed), 0);

  const cohort = donors.filter((d) => daysAgo(firstGift(d)) >= 90 && daysAgo(firstGift(d)) <= 270);
  const second = cohort.filter((d) => d.dates.length > 1 && d.dates[1] - d.dates[0] <= 90 * DAY).length;

  return {
    asOf: iso(asOf),
    fiscalYear: fy,
    yearElapsed,
    lists,
    renewalPace: {
      current: lastFyDonors.length ? renewedNow / lastFyDonors.length : null,
      priorAtSamePoint: prior2Donors.length ? renewedThen / prior2Donors.length : null,
      base: lastFyDonors.length,
    },
    newDonorPace: { current: newNow, priorAtSamePoint: newThen },
    dollarPace: { current: Math.round(dollarsNow), priorAtSamePoint: Math.round(dollarsThen) },
    secondGift90: { rate: cohort.length >= 10 ? second / cohort.length : null, base: cohort.length },
    monthlyDonors: monthly.length,
  };
}

export function fillTemplate(t: string, d: ActionDonor, key: ActionKey) {
  const amount = key === "winBack" ? d.lifetime : key === "secondGift" ? d.lastGiftAmount : d.lastYearTotal || d.lastGiftAmount;
  return t.replace("{id}", d.donorId).replace("{amount}", money0(amount));
}
