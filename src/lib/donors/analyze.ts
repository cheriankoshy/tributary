/**
 * Donor-file analytics modeled on the AFP Fundraising Effectiveness Project (FEP)
 * Fitness Test and Growth-in-Giving (GiG) reports, plus LTV, projections and ROI.
 *
 * Pure functions only: safe to run on the server or in the browser.
 */

export interface Gift {
  donorId: string;
  amount: number;
  /** ISO date yyyy-mm-dd */
  date: string;
  channel?: string | null;
  recurring?: boolean | null;
  donorType?: string | null;
}

export const CATEGORIES = ["new", "recaptured", "upgraded", "same", "downgraded", "lapsedNew", "lapsedRepeat"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  new: "New",
  recaptured: "Recaptured",
  upgraded: "Upgraded",
  same: "Same",
  downgraded: "Downgraded",
  lapsedNew: "Lapsed new",
  lapsedRepeat: "Lapsed repeat",
};

/** FEP Fitness Test giving levels, by a donor's larger annual total across the two years. */
export const BANDS = [
  { key: "under100", label: "Under $100", min: 0, max: 100 },
  { key: "100to249", label: "$100–$249", min: 100, max: 250 },
  { key: "250to999", label: "$250–$999", min: 250, max: 1000 },
  { key: "1000to4999", label: "$1,000–$4,999", min: 1000, max: 5000 },
  { key: "5000up", label: "$5,000+", min: 5000, max: Infinity },
] as const;
export type BandKey = (typeof BANDS)[number]["key"];

export function bandOf(amount: number): BandKey {
  for (const b of BANDS) if (amount >= b.min && amount < b.max) return b.key;
  return "5000up";
}

export interface CatRow {
  donorsY1: number;
  donorsY2: number;
  dollarsY1: number;
  dollarsY2: number;
}

export interface GigYear {
  year: number;
  categories: Record<Category, CatRow>;
  totals: { donorsY1: number; donorsY2: number; dollarsY1: number; dollarsY2: number };
  gains: { dollars: number; donors: number };
  losses: { dollars: number; donors: number };
  net: { dollars: number; donors: number };
  retention: {
    overall: number; // donors who gave in Y1 and Y2 / Y1 donors
    newDonor: number; // first-year donors in Y1 retained / first-year donors in Y1
    repeat: number; // repeat donors in Y1 retained / repeat donors in Y1
    dollars: number; // Y2 $ from retained donors / Y1 $ (FEP gift retention)
    recapture: number; // recaptured / lapsed pool (donors on file before Y1 who did not give in Y1)
  };
  recapturedLapsed1yr: number;
  lapsedPool: number;
  newY1: number; // first-year donors in Y1 (base for first-year retention)
  repeatY1: number; // repeat donors in Y1 (base for repeat retention)
  bands: Record<BandKey, CatRow & { retained: number; retention: number }>;
}

export interface YearStat {
  year: number;
  donors: number;
  dollars: number;
  gifts: number;
  newDonors: number;
  avgGift: number;
  medianGift: number;
  avgPerDonor: number;
  oneTimeDonors: number; // gave exactly one gift ever, and it was this year
  monthlyDonors: number; // FEP: 6–24 gifts in the year, or flagged recurring
  monthlyDollars: number;
  multiYearDonors: number; // gave this year and in 2+ prior years
  databaseEOY: number; // donors on file (ever gave) at end of year
  expense?: number;
  costPerDollar?: number;
  roi?: number;
}

export interface Cohort {
  year: number;
  donors: number;
  /** average cumulative giving per donor after 1..n years */
  cumulative: number[];
  /** share of cohort still giving in year k (k=0 is 100%) */
  survival: number[];
}

export interface Ltv {
  /** avg annual giving × 1/(1-r), the classic formula */
  simple: number;
  /** first year at new-donor retention, then repeat retention: A_new + r_new·A_rep/(1-r_rep) */
  twoStage: number;
  /** two-stage, discounted at `discountRate` */
  twoStageDiscounted: number;
  /** actual average cumulative giving after 5 years for the oldest cohort with 5 years of data */
  historical5yr: number | null;
  avgFirstYear: number;
  avgRepeatYear: number;
  rNew: number;
  rRepeat: number;
  rOverall: number;
  expectedLifespan: number;
  discountRate: number;
}

export interface Projection {
  year: number;
  retainedDonors: number;
  retainedDollars: number;
  lostDonors: number;
  newDonorsToStayFlat: number;
  newDollarsToStayFlat: number;
  bySegment: { segment: string; donors: number; retention: number; expectedDonors: number; avgGift: number; expectedDollars: number }[];
}

export interface Concentration {
  top1Share: number;
  top10Share: number;
  top20Share: number;
  donorsFor50pct: number;
  topDonorCount1pct: number;
}

export interface Analysis {
  fiscalYearEndMonth: number;
  /** a trailing fiscal year with less than ~11 months of data, left out of the analysis */
  excludedPartialYear: { year: number; lastGiftDate: string } | null;
  years: number[];
  firstYear: number;
  lastYear: number;
  giftCount: number;
  donorCount: number;
  totalDollars: number;
  yearStats: YearStat[];
  gig: GigYear[];
  cohorts: Cohort[];
  ltv: Ltv;
  projection: Projection;
  concentration: Concentration;
  secondGiftRate: number | null; // share of new donors (latest complete cohort) giving again within 12 months
  seasonality: { month: number; share: number }[]; // by calendar month across all years
  channels: { channel: string; donors: number; dollars: number; gifts: number; newDonors: number; newRetention: number | null }[] | null;
  donorTypes: { type: string; donors: number; dollars: number }[] | null;
  baseRates: ForecastInputs;
}

/** Fiscal year label = the calendar year in which the fiscal year ends. */
export function fiscalYear(date: string, fiscalYearEndMonth = 12): number {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  if (fiscalYearEndMonth === 12) return y;
  return m > fiscalYearEndMonth ? y + 1 : y;
}

const emptyRow = (): CatRow => ({ donorsY1: 0, donorsY2: 0, dollarsY1: 0, dollarsY2: 0 });
const safe = (n: number, d: number) => (d > 0 ? n / d : 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

function median(nums: number[]) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

interface DonorYear {
  amount: number;
  gifts: number;
}
interface Donor {
  id: string;
  years: Map<number, DonorYear>;
  first: number;
  giftDates: string[];
  recurring: boolean;
  type?: string;
  firstChannel?: string;
}

function buildDonors(gifts: Gift[], fyEnd: number) {
  const donors = new Map<string, Donor>();
  for (const g of gifts) {
    const fy = fiscalYear(g.date, fyEnd);
    let d = donors.get(g.donorId);
    if (!d) {
      d = { id: g.donorId, years: new Map(), first: fy, giftDates: [], recurring: false };
      donors.set(g.donorId, d);
    }
    const dy = d.years.get(fy) ?? { amount: 0, gifts: 0 };
    dy.amount += g.amount;
    dy.gifts += 1;
    d.years.set(fy, dy);
    d.giftDates.push(g.date);
    if (fy < d.first) d.first = fy;
    if (g.recurring) d.recurring = true;
    if (g.donorType && !d.type) d.type = g.donorType;
  }
  for (const d of donors.values()) d.giftDates.sort();
  return donors;
}

function gigFor(donors: Map<string, Donor>, y2: number): GigYear {
  const y1 = y2 - 1;
  const categories = Object.fromEntries(CATEGORIES.map((c) => [c, emptyRow()])) as Record<Category, CatRow>;
  const bands = Object.fromEntries(BANDS.map((b) => [b.key, { ...emptyRow(), retained: 0, retention: 0 }])) as GigYear["bands"];
  let retained = 0,
    y1Donors = 0,
    newY1 = 0,
    newY1Retained = 0,
    repY1 = 0,
    repY1Retained = 0,
    retainedDollars = 0,
    y1Dollars = 0,
    lapsedPool = 0,
    recaptured = 0,
    recapLapsed1 = 0;

  for (const d of donors.values()) {
    const a = d.years.get(y1);
    const b = d.years.get(y2);
    // Lapsed pool going into Y2: gave before Y1 but not in Y1
    if (!a && d.first < y1) lapsedPool += 1;
    if (!a && !b) continue;
    let cat: Category;
    if (b && !a) {
      if (d.first === y2) cat = "new";
      else {
        cat = "recaptured";
        recaptured++;
        if (d.years.has(y1 - 1)) recapLapsed1++;
      }
    } else if (a && !b) {
      cat = d.first === y1 ? "lapsedNew" : "lapsedRepeat";
    } else {
      const diff = round2(b!.amount) - round2(a!.amount);
      cat = Math.abs(diff) < 0.005 ? "same" : diff > 0 ? "upgraded" : "downgraded";
    }
    const row = categories[cat];
    const band = bands[bandOf(Math.max(a?.amount ?? 0, b?.amount ?? 0))];
    if (a) {
      row.donorsY1++;
      row.dollarsY1 += a.amount;
      band.donorsY1++;
      band.dollarsY1 += a.amount;
      y1Donors++;
      y1Dollars += a.amount;
      if (d.first === y1) newY1++;
      else repY1++;
    }
    if (b) {
      row.donorsY2++;
      row.dollarsY2 += b.amount;
      band.donorsY2++;
      band.dollarsY2 += b.amount;
    }
    if (a && b) {
      retained++;
      band.retained++;
      retainedDollars += b.amount;
      if (d.first === y1) newY1Retained++;
      else repY1Retained++;
    }
  }
  for (const b of Object.values(bands)) b.retention = safe(b.retained, b.donorsY1);

  const sum = (k: keyof CatRow, cats: readonly Category[] = CATEGORIES) => cats.reduce((s, c) => s + categories[c][k], 0);
  const gainCats = ["new", "recaptured", "upgraded"] as const;
  const lossCats = ["downgraded", "lapsedNew", "lapsedRepeat"] as const;
  const gainsD = sum("dollarsY2", gainCats) - sum("dollarsY1", gainCats);
  const lossesD = sum("dollarsY2", lossCats) - sum("dollarsY1", lossCats);
  const gainsN = categories.new.donorsY2 + categories.recaptured.donorsY2;
  const lossesN = -(categories.lapsedNew.donorsY1 + categories.lapsedRepeat.donorsY1);
  const totals = { donorsY1: sum("donorsY1"), donorsY2: sum("donorsY2"), dollarsY1: sum("dollarsY1"), dollarsY2: sum("dollarsY2") };

  return {
    year: y2,
    categories,
    totals,
    gains: { dollars: gainsD, donors: gainsN },
    losses: { dollars: lossesD, donors: lossesN },
    net: { dollars: totals.dollarsY2 - totals.dollarsY1, donors: totals.donorsY2 - totals.donorsY1 },
    retention: {
      overall: safe(retained, y1Donors),
      newDonor: safe(newY1Retained, newY1),
      repeat: safe(repY1Retained, repY1),
      dollars: safe(retainedDollars, y1Dollars),
      recapture: safe(recaptured, lapsedPool),
    },
    recapturedLapsed1yr: recapLapsed1,
    lapsedPool,
    newY1,
    repeatY1: repY1,
    bands,
  };
}

export interface ForecastInputs {
  /** False when there is no observed year-to-year transition. */
  hasHistory?: boolean;
  donors: number; // current-year donors
  newDonors: number; // new donors acquired per year
  repeatDonors: number; // current-year donors who are not new
  rNew: number; // first-year retention
  rRepeat: number; // repeat retention
  recapturedPerYear: number;
  avgNewGift: number; // avg annual giving of a first-year donor
  avgRepeatGift: number; // avg annual giving of a retained/repeat donor
  avgRecapturedGift: number;
}

export interface ScenarioAdjust {
  rNewPts?: number; // +percentage points, e.g. 0.05
  rRepeatPts?: number;
  acquisitionPct?: number; // +% new donors, e.g. 0.2
  avgGiftPct?: number; // +% average gift for repeat donors
  recapturePct?: number;
}

export interface ForecastYear {
  year: number;
  donors: number;
  newDonors: number;
  retainedDonors: number;
  recaptured: number;
  dollars: number;
}

/** Old saved reports may contain synthetic zero-volume years. */
export function yearComparison(a: Analysis, year = a.lastYear) {
  return a.gig.find(g => g.year === year && g.totals.donorsY1 > 0 && g.totals.donorsY2 > 0);
}

function cohortRates(g?: GigYear) {
  const overall = g?.retention.overall ?? 0;
  return {
    rNew: g?.newY1 ? g.retention.newDonor : overall,
    rRepeat: g?.repeatY1 ? g.retention.repeat : overall,
  };
}

/** Repair the assumptions from pre-fix summaries without loading any gift rows. */
export function forecastInputs(a: Analysis): ForecastInputs {
  const latest = yearComparison(a);
  return { ...a.baseRates, ...cohortRates(latest), hasHistory: !!latest && a.baseRates.hasHistory !== false };
}

/** Cohort-flow forecast: each year = retained first-year donors + retained repeat donors + recaptured + newly acquired. */
export function forecast(base: ForecastInputs, startYear: number, years = 5, adj: ScenarioAdjust = {}): ForecastYear[] {
  if (base.hasHistory === false) return [];
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const rNew = clamp(base.rNew + (adj.rNewPts ?? 0));
  const rRep = clamp(base.rRepeat + (adj.rRepeatPts ?? 0));
  const acquired = base.newDonors * (1 + (adj.acquisitionPct ?? 0));
  const recap = base.recapturedPerYear * (1 + (adj.recapturePct ?? 0));
  const repGift = base.avgRepeatGift * (1 + (adj.avgGiftPct ?? 0));
  let firstYear = base.newDonors;
  let repeat = base.repeatDonors;
  const out: ForecastYear[] = [];
  for (let i = 1; i <= years; i++) {
    const retained = firstYear * rNew + repeat * rRep;
    const donors = retained + recap + acquired;
    const dollars = retained * repGift + recap * base.avgRecapturedGift + acquired * base.avgNewGift;
    out.push({ year: startYear + i, donors: Math.round(donors), newDonors: Math.round(acquired), retainedDonors: Math.round(retained), recaptured: Math.round(recap), dollars: Math.round(dollars) });
    repeat = retained + recap;
    firstYear = acquired;
  }
  return out;
}

export const SCENARIOS: { key: string; label: string; description: string; adj: ScenarioAdjust }[] = [
  { key: "baseline", label: "Current trend", description: "Your latest retention, acquisition and gift sizes held steady.", adj: {} },
  { key: "retention", label: "Retention focus", description: "First-year retention up 10 points and repeat retention up 5 points.", adj: { rNewPts: 0.1, rRepeatPts: 0.05 } },
  { key: "upgrade", label: "Upgrade focus", description: "Repeat donors give 10% more each year.", adj: { avgGiftPct: 0.1 } },
  { key: "acquisition", label: "Acquisition push", description: "20% more new donors every year at today's retention.", adj: { acquisitionPct: 0.2 } },
  { key: "combined", label: "All three", description: "Retention, upgrade and acquisition gains together.", adj: { rNewPts: 0.1, rRepeatPts: 0.05, avgGiftPct: 0.1, acquisitionPct: 0.2 } },
];

/** FEP "What if" table: gains up and/or losses down, applied to the latest GiG year. */
export function whatIf(g: GigYear) {
  const gains = g.gains.dollars;
  const losses = g.losses.dollars; // negative
  const net = gains + losses;
  const row = (label: string, gn: number, ls: number) => ({ label, gains: gn, losses: ls, net: gn + ls, change: net !== 0 ? (gn + ls - net) / Math.abs(net) : 0 });
  return [
    row("Current results", gains, losses),
    row("Gains increase 20%", gains * 1.2, losses),
    row("Losses decrease 20%", gains, losses * 0.8),
    row("Losses decrease 40%", gains, losses * 0.6),
    row("Gains +20% and losses −40%", gains * 1.2, losses * 0.6),
  ];
}

export function analyze(gifts: Gift[], opts: { fiscalYearEndMonth?: number; expenses?: Record<number, number>; discountRate?: number; includePartialYear?: boolean } = {}): Analysis {
  const fyEnd = opts.fiscalYearEndMonth ?? 12;
  let clean = gifts.filter((g) => g.donorId && Number.isFinite(g.amount) && g.amount > 0 && /^\d{4}-\d{2}-\d{2}/.test(g.date));
  if (!clean.length) throw new Error("No valid gifts found. Each row needs a donor ID, a positive amount and a date.");
  // Leave out a trailing fiscal year that is less than ~11 months complete, so a partial year isn't read as a decline
  let excludedPartialYear: Analysis["excludedPartialYear"] = null;
  if (opts.includePartialYear !== true) {
    const lastGift = clean.reduce((m, g) => (g.date > m ? g.date : m), "0000-00-00");
    const lastFy = fiscalYear(lastGift, fyEnd);
    const endDay = fyEnd === 2 ? "28" : [4, 6, 9, 11].includes(fyEnd) ? "30" : "31";
    const fyEndDate = `${lastFy}-${String(fyEnd).padStart(2, "0")}-${endDay}`;
    const daysShort = (Date.parse(fyEndDate) - Date.parse(lastGift)) / 864e5;
    const fyYears = new Set(clean.map((g) => fiscalYear(g.date, fyEnd)));
    if (daysShort > 31 && fyYears.size >= 3) {
      clean = clean.filter((g) => fiscalYear(g.date, fyEnd) !== lastFy);
      excludedPartialYear = { year: lastFy, lastGiftDate: lastGift };
    }
  }
  const donors = buildDonors(clean, fyEnd);
  const yearSet = new Set<number>();
  for (const g of clean) yearSet.add(fiscalYear(g.date, fyEnd));
  const firstYear = Math.min(...yearSet);
  const lastYear = Math.max(...yearSet);
  const years = [...yearSet].sort((a, b) => a - b);

  // Year stats
  const giftsByYear = new Map<number, number[]>();
  for (const g of clean) {
    const fy = fiscalYear(g.date, fyEnd);
    const arr = giftsByYear.get(fy) ?? [];
    arr.push(g.amount);
    giftsByYear.set(fy, arr);
  }
  const yearStats: YearStat[] = years.map((y) => {
    const amounts = giftsByYear.get(y) ?? [];
    let donorsN = 0,
      newN = 0,
      oneTime = 0,
      monthly = 0,
      monthlyD = 0,
      multi = 0,
      onFile = 0;
    for (const d of donors.values()) {
      if (d.first <= y) onFile++;
      const dy = d.years.get(y);
      if (!dy) continue;
      donorsN++;
      if (d.first === y) newN++;
      if (d.giftDates.length === 1) oneTime++;
      if ((dy.gifts >= 6 && dy.gifts <= 24) || d.recurring) {
        monthly++;
        monthlyD += dy.amount;
      }
      let prior = 0;
      for (const yy of d.years.keys()) if (yy < y) prior++;
      if (prior >= 2) multi++;
    }
    const dollars = amounts.reduce((s, a) => s + a, 0);
    const expense = opts.expenses?.[y];
    return {
      year: y,
      donors: donorsN,
      dollars,
      gifts: amounts.length,
      newDonors: newN,
      avgGift: safe(dollars, amounts.length),
      medianGift: median(amounts),
      avgPerDonor: safe(dollars, donorsN),
      oneTimeDonors: oneTime,
      monthlyDonors: monthly,
      monthlyDollars: monthlyD,
      multiYearDonors: multi,
      databaseEOY: onFile,
      ...(expense ? { expense, costPerDollar: safe(expense, dollars), roi: safe(dollars - expense, expense) } : {}),
    };
  });

  // Missing years provide no evidence of a loss, gain or renewal.
  const gig = years.filter((y) => yearSet.has(y - 1)).map((y) => gigFor(donors, y));

  // Cohorts
  const cohorts: Cohort[] = years.map((cy) => {
    const members = [...donors.values()].filter((d) => d.first === cy);
    const span = lastYear - cy + 1;
    const cumulative: number[] = [];
    const survival: number[] = [];
    let running = 0;
    for (let k = 0; k < span; k++) {
      let active = 0;
      for (const m of members) {
        const dy = m.years.get(cy + k);
        if (dy) {
          running += dy.amount;
          active++;
        }
      }
      cumulative.push(safe(running, members.length));
      survival.push(safe(active, members.length));
    }
    return { year: cy, donors: members.length, cumulative, survival };
  });

  const latest = gig.find((g) => g.year === lastYear);
  const latestStats = yearStats.at(-1)!;
  const rOverall = latest?.retention.overall ?? 0;
  // With two file years the first year has no known prior history. Borrow
  // the observed overall rate only if the cohort has no denominator.
  // A measured 0% or 100% must remain intact.
  const { rNew, rRepeat } = cohortRates(latest);

  // Average annual giving: first-year donors (latest year) vs repeat donors (latest year)
  let newSum = 0,
    newCount = 0,
    repSum = 0,
    repCount = 0,
    recapSum = 0,
    recapCount = 0;
  for (const d of donors.values()) {
    const dy = d.years.get(lastYear);
    if (!dy) continue;
    if (d.first === lastYear) {
      newSum += dy.amount;
      newCount++;
    } else if (d.years.has(lastYear - 1)) {
      repSum += dy.amount;
      repCount++;
    } else {
      recapSum += dy.amount;
      recapCount++;
    }
  }
  const avgFirstYear = safe(newSum, newCount);
  const avgRepeatYear = safe(repSum, repCount) || avgFirstYear;
  const avgAll = latestStats.avgPerDonor;
  const discountRate = opts.discountRate ?? 0.05;
  const lifespan = rOverall < 1 ? 1 / (1 - Math.min(rOverall, 0.95)) : 20;
  const rRepC = Math.min(rRepeat, 0.95);
  const historicalCohort = cohorts.find((c) => c.cumulative.length >= 5 && c.donors >= 20);
  const ltv: Ltv = {
    simple: avgAll * lifespan,
    twoStage: avgFirstYear + (rNew * avgRepeatYear) / (1 - rRepC),
    twoStageDiscounted: avgFirstYear + (rNew * avgRepeatYear) / (1 + discountRate - rRepC),
    historical5yr: historicalCohort ? historicalCohort.cumulative[4] : null,
    avgFirstYear,
    avgRepeatYear,
    rNew,
    rRepeat,
    rOverall,
    expectedLifespan: lifespan,
    discountRate,
  };

  // Projection for next year, by segment and giving level
  const segs = new Map<string, { donors: number; retention: number; avg: number }>();
  if (latest) {
    // retention of each band in the latest year applied to this year's donors in that band
    for (const b of BANDS) {
      const inBandNew = [...donors.values()].filter((d) => d.years.has(lastYear) && d.first === lastYear && bandOf(d.years.get(lastYear)!.amount) === b.key);
      const inBandRep = [...donors.values()].filter((d) => d.years.has(lastYear) && d.first !== lastYear && bandOf(d.years.get(lastYear)!.amount) === b.key);
      const bandRet = latest.bands[b.key].donorsY1 >= 10 ? latest.bands[b.key].retention : rOverall;
      // scale band retention by first-year vs repeat ratio
      const ratioNew = rOverall > 0 ? rNew / rOverall : 1;
      const ratioRep = rOverall > 0 ? rRepeat / rOverall : 1;
      const avgB = (arr: Donor[]) => safe(arr.reduce((s, d) => s + d.years.get(lastYear)!.amount, 0), arr.length);
      if (inBandNew.length) segs.set(`First-year donors, ${b.label}`, { donors: inBandNew.length, retention: Math.min(1, bandRet * ratioNew), avg: avgB(inBandNew) });
      if (inBandRep.length) segs.set(`Repeat donors, ${b.label}`, { donors: inBandRep.length, retention: Math.min(1, bandRet * ratioRep), avg: avgB(inBandRep) });
    }
  }
  const bySegment = [...segs.entries()].map(([segment, s]) => ({
    segment,
    donors: s.donors,
    retention: s.retention,
    expectedDonors: s.donors * s.retention,
    avgGift: s.avg,
    expectedDollars: s.donors * s.retention * s.avg,
  }));
  const retainedDonors = bySegment.reduce((s, x) => s + x.expectedDonors, 0);
  const retainedDollars = bySegment.reduce((s, x) => s + x.expectedDollars, 0);
  const lost = latestStats.donors - retainedDonors;
  const projection: Projection = {
    year: lastYear + 1,
    retainedDonors: Math.round(retainedDonors),
    retainedDollars: Math.round(retainedDollars),
    lostDonors: Math.round(lost),
    newDonorsToStayFlat: Math.max(0, Math.round(lost)),
    newDollarsToStayFlat: Math.max(0, Math.round(latestStats.dollars - retainedDollars)),
    bySegment,
  };

  // Concentration (latest year)
  const lastAmounts = [...donors.values()].map((d) => d.years.get(lastYear)?.amount ?? 0).filter((a) => a > 0).sort((a, b) => b - a);
  const lastTotal = lastAmounts.reduce((s, a) => s + a, 0);
  const share = (p: number) => safe(lastAmounts.slice(0, Math.max(1, Math.ceil(lastAmounts.length * p))).reduce((s, a) => s + a, 0), lastTotal);
  let acc = 0,
    for50 = 0;
  for (const a of lastAmounts) {
    acc += a;
    for50++;
    if (acc >= lastTotal / 2) break;
  }
  const concentration: Concentration = { top1Share: share(0.01), top10Share: share(0.1), top20Share: share(0.2), donorsFor50pct: for50, topDonorCount1pct: Math.max(1, Math.ceil(lastAmounts.length * 0.01)) };

  // Second gift within 12 months, for donors whose first gift is at least 12 months before the last gift date in the file
  const lastDate = clean.reduce((m, g) => (g.date > m ? g.date : m), "0000-00-00");
  const cutoff = shiftYears(lastDate, -1);
  let eligible = 0,
    second = 0;
  for (const d of donors.values()) {
    const f = d.giftDates[0];
    if (f > cutoff || d.first === firstYear) continue; // exclude the first file year: we can't tell who is truly new
    eligible++;
    const within = shiftYears(f, 1);
    if (d.giftDates.slice(1).some((x) => x > f && x <= within)) second++;
  }

  // Seasonality
  const byMonth = new Array(12).fill(0);
  for (const g of clean) byMonth[Number(g.date.slice(5, 7)) - 1] += g.amount;
  const totalDollars = clean.reduce((s, g) => s + g.amount, 0);
  const seasonality = byMonth.map((v, i) => ({ month: i + 1, share: safe(v, totalDollars) }));

  // Channels (latest year), when present
  let channels: Analysis["channels"] = null;
  if (clean.some((g) => g.channel)) {
    const firstChannel = new Map<string, string>();
    const sorted = [...clean].sort((a, b) => a.date.localeCompare(b.date));
    for (const g of sorted) if (!firstChannel.has(g.donorId)) firstChannel.set(g.donorId, g.channel || "Unknown");
    const map = new Map<string, { donors: Set<string>; dollars: number; gifts: number; newDonors: Set<string> }>();
    for (const g of clean) {
      if (fiscalYear(g.date, fyEnd) !== lastYear) continue;
      const ch = g.channel || "Unknown";
      const m = map.get(ch) ?? { donors: new Set(), dollars: 0, gifts: 0, newDonors: new Set() };
      m.donors.add(g.donorId);
      m.dollars += g.amount;
      m.gifts++;
      if (donors.get(g.donorId)!.first === lastYear && firstChannel.get(g.donorId) === ch) m.newDonors.add(g.donorId);
      map.set(ch, m);
    }
    // first-year retention by acquisition channel, using the prior year's new donors
    const prev = lastYear - 1;
    const chRet = new Map<string, { n: number; r: number }>();
    for (const d of donors.values()) {
      if (d.first !== prev) continue;
      const ch = firstChannel.get(d.id) || "Unknown";
      const v = chRet.get(ch) ?? { n: 0, r: 0 };
      v.n++;
      if (d.years.has(lastYear)) v.r++;
      chRet.set(ch, v);
    }
    channels = [...map.entries()]
      .map(([channel, m]) => {
        const r = chRet.get(channel);
        return { channel, donors: m.donors.size, dollars: m.dollars, gifts: m.gifts, newDonors: m.newDonors.size, newRetention: r && r.n >= 10 ? r.r / r.n : null };
      })
      .sort((a, b) => b.dollars - a.dollars);
  }

  let donorTypes: Analysis["donorTypes"] = null;
  if (clean.some((g) => g.donorType)) {
    const map = new Map<string, { donors: number; dollars: number }>();
    for (const d of donors.values()) {
      const dy = d.years.get(lastYear);
      if (!dy) continue;
      const t = d.type || "Unknown";
      const m = map.get(t) ?? { donors: 0, dollars: 0 };
      m.donors++;
      m.dollars += dy.amount;
      map.set(t, m);
    }
    donorTypes = [...map.entries()].map(([type, m]) => ({ type, ...m })).sort((a, b) => b.dollars - a.dollars);
  }

  const baseRates: ForecastInputs = {
    hasHistory: !!latest?.totals.donorsY1,
    donors: latestStats.donors,
    newDonors: latestStats.newDonors,
    repeatDonors: latestStats.donors - latestStats.newDonors,
    rNew,
    rRepeat,
    recapturedPerYear: latest?.categories.recaptured.donorsY2 ?? 0,
    avgNewGift: avgFirstYear,
    avgRepeatGift: avgRepeatYear,
    avgRecapturedGift: safe(recapSum, recapCount) || avgFirstYear,
  };

  return {
    fiscalYearEndMonth: fyEnd,
    excludedPartialYear,
    years,
    firstYear,
    lastYear,
    giftCount: clean.length,
    donorCount: donors.size,
    totalDollars,
    yearStats,
    gig,
    cohorts,
    ltv,
    projection,
    concentration,
    secondGiftRate: eligible >= 20 ? second / eligible : null,
    seasonality,
    channels,
    donorTypes,
    baseRates,
  };
}

function shiftYears(iso: string, n: number) {
  return `${String(Number(iso.slice(0, 4)) + n).padStart(4, "0")}${iso.slice(4, 10)}`;
}
