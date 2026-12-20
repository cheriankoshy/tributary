/**
 * Scorecards: what to track, when to check it, and what to do when a number moves.
 * Splits lagging results (what happened) from leading signals (where to act now).
 */
import { yearComparison, type Analysis } from "./analyze";
import { BENCHMARKS } from "./benchmarks";
import type { ActionKey, Signals } from "./signals";

export type Status = "good" | "watch" | "act" | "track";
export type Cadence = "Weekly" | "Monthly" | "Quarterly" | "Yearly";

export interface ScoreRow {
  key: string;
  kind: "signal" | "result";
  label: string;
  value: string;
  compare: string;
  status: Status;
  cadence: Cadence;
  why: string;
  whenItMoves: string;
  listKey?: ActionKey;
}

/** How many donors on each action list already have a follow-up planned. */
export type Coverage = Partial<Record<ActionKey, { planned: number; total: number }>>;

const pct = (n: number) => `${(n * 100).toFixed(1).replace(/\.0$/, "")}%`;
const pts = (n: number) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(1).replace(/\.0$/, "")} pts`;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const change = (a: number, b: number) => (b > 0 ? (a - b) / b : null);

function vsBenchmark(v: number, bench: number): Status {
  if (v >= bench) return "good";
  if (v >= bench - 0.05) return "watch";
  return "act";
}

function coverageStatus(c?: { planned: number; total: number }): Status {
  if (!c || c.total === 0) return "good";
  const share = c.planned / c.total;
  return share >= 0.8 ? "good" : share >= 0.4 ? "watch" : "act";
}

function paceStatus(cur: number, prior: number, watch = -0.1, act = -0.2): Status {
  const ch = change(cur, prior);
  if (ch === null) return "track";
  return ch >= 0 ? "good" : ch >= act ? (ch >= watch ? "watch" : "act") : "act";
}

export function buildScorecard(a: Analysis, s: Signals | null, coverage: Coverage = {}): ScoreRow[] {
  const rows: ScoreRow[] = [];
  const list = (k: ActionKey) => s?.lists.find((l) => l.key === k);
  const planned = (k: ActionKey) => {
    const c = coverage[k];
    const l = list(k);
    if (!l) return "";
    return l.count === 0 ? "Nobody on this list right now" : `${c?.planned ?? 0} of ${l.count} have a follow-up planned`;
  };

  // ---------------- Signals ----------------
  if (s) {
    const rp = s.renewalPace;
    if (rp.current !== null) {
      const diff = rp.priorAtSamePoint !== null ? rp.current - rp.priorAtSamePoint : null;
      rows.push({
        key: "renewalPace",
        kind: "signal",
        label: "Renewal pace this year",
        value: pct(rp.current),
        compare: diff !== null ? `of last year's ${rp.base.toLocaleString()} donors have given again · ${pts(diff)} vs this point last year` : `of last year's ${rp.base.toLocaleString()} donors have given again`,
        status: diff === null ? "track" : diff >= 0 ? "good" : diff >= -0.03 ? "watch" : "act",
        cadence: "Monthly",
        why: "This is retention before the year is over. It tells you in March what the retention rate will say in December.",
        whenItMoves: "If you're 3 or more points behind last year's pace, work the renewals-due and just-lapsed lists this week before planning a new acquisition appeal.",
        listKey: "renewalsDue",
      });
    }
    const due = list("renewalsDue");
    if (due)
      rows.push({
        key: "renewalsDue",
        kind: "signal",
        label: "Renewals due in the next 30 days",
        value: `${due.count.toLocaleString()} donors`,
        compare: `${money(due.dollarsAtStake)} gave last year · ${planned("renewalsDue")}`,
        status: coverageStatus(coverage.renewalsDue),
        cadence: "Weekly",
        why: "Donors asked before their anniversary renew far more often than donors you chase after they lapse.",
        whenItMoves: "Every week, make sure every donor on this list has a renewal ask scheduled. Call the top 10 by amount yourself.",
        listKey: "renewalsDue",
      });
    const mm = list("monthlyMissed");
    if (mm && s.monthlyDonors > 0)
      rows.push({
        key: "monthlyMissed",
        kind: "signal",
        label: "Monthly donors who missed a gift",
        value: `${mm.count.toLocaleString()} of ${s.monthlyDonors.toLocaleString()}`,
        compare: planned("monthlyMissed"),
        status: mm.count === 0 ? "good" : coverageStatus(coverage.monthlyMissed) === "good" ? "watch" : "act",
        cadence: "Weekly",
        why: "Most missed monthly gifts are expired or declined cards. They're the easiest dollars to save.",
        whenItMoves: "Any time this is above zero, contact those donors within a few days to update payment details.",
        listKey: "monthlyMissed",
      });
    const sg = list("secondGift");
    if (sg)
      rows.push({
        key: "secondGift",
        kind: "signal",
        label: "New donors in the second-gift window",
        value: `${sg.count.toLocaleString()} donors`,
        compare: `${s.secondGift90.rate !== null ? `${pct(s.secondGift90.rate)} of recent new donors gave again within 90 days · ` : ""}${planned("secondGift")}`,
        status: coverageStatus(coverage.secondGift),
        cadence: "Weekly",
        why: "First-year retention is where most organizations lose the most donors. The second gift is the turning point.",
        whenItMoves: "If the 90-day second-gift rate slips, check that every new donor got a thank-you within 48 hours and a welcome series, then make the second ask sooner.",
        listKey: "secondGift",
      });
    const tq = list("topQuiet");
    if (tq)
      rows.push({
        key: "topQuiet",
        kind: "signal",
        label: "Top donors who have gone quiet",
        value: `${tq.count.toLocaleString()} donors`,
        compare: `${money(tq.dollarsAtStake)} gave last year · ${planned("topQuiet")}`,
        status: tq.count === 0 ? "good" : coverageStatus(coverage.topQuiet),
        cadence: "Monthly",
        why: "A few donors give most of the money. Noticing early that one is drifting is worth more than any appeal.",
        whenItMoves: "For each name, assign a personal touch from the executive director or a board member this month.",
        listKey: "topQuiet",
      });
    rows.push({
      key: "newDonorPace",
      kind: "signal",
      label: "New donors so far this year",
      value: s.newDonorPace.current.toLocaleString(),
      compare: `${s.newDonorPace.priorAtSamePoint.toLocaleString()} at this point last year`,
      status: paceStatus(s.newDonorPace.current, s.newDonorPace.priorAtSamePoint),
      cadence: "Monthly",
      why: "Acquisition shortfalls are hard to make up late in the year.",
      whenItMoves: "If you're 10% or more behind, look at which channel slowed and move budget to the one bringing donors who give again.",
    });
    rows.push({
      key: "dollarPace",
      kind: "signal",
      label: "Individual dollars so far this year",
      value: money(s.dollarPace.current),
      compare: `${money(s.dollarPace.priorAtSamePoint)} at this point last year`,
      status: paceStatus(s.dollarPace.current, s.dollarPace.priorAtSamePoint),
      cadence: "Monthly",
      why: "An early read on whether the year's goal is in reach, while there's still time to act.",
      whenItMoves: "If dollars lag but donor counts don't, focus on upgrades and top donors. If both lag, focus on renewals first.",
      listKey: "upgradeReady",
    });
    const jl = list("justLapsed");
    if (jl)
      rows.push({
        key: "justLapsed",
        kind: "signal",
        label: "Donors who just lapsed",
        value: `${jl.count.toLocaleString()} donors`,
        compare: `${money(jl.dollarsAtStake)} gave in their last year · ${planned("justLapsed")}`,
        status: jl.count === 0 ? "good" : coverageStatus(coverage.justLapsed),
        cadence: "Monthly",
        why: "Recapturing a donor in the first months after a missed renewal is far cheaper than after two years.",
        whenItMoves: "Send a 'we miss you' appeal to this group each month or quarter, and call the largest.",
        listKey: "justLapsed",
      });
  }

  // ---------------- Results ----------------
  const g = yearComparison(a);
  const gp = yearComparison(a, a.lastYear - 1);
  if (g) {
    const r = (key: string, label: string, v: number, prior: number | undefined, bench: number, why: string, whenItMoves: string, listKey?: ActionKey): ScoreRow => ({
      key,
      kind: "result",
      label,
      value: pct(v),
      compare: `Sector ${pct(bench)}${prior !== undefined ? ` · ${pts(v - prior)} vs prior year` : ""}`,
      status: vsBenchmark(v, bench),
      cadence: "Quarterly",
      why,
      whenItMoves,
      listKey,
    });
    rows.push(r("overallRetention", "Donor retention", g.retention.overall, gp?.retention.overall, BENCHMARKS.overallRetention, "The headline number boards and funders ask about. It reports last year, so it changes slowly.", "If it falls 3+ points, check whether first-year or repeat retention drove it, then work that signal's list.", "renewalsDue"));
    if (g.newY1) rows.push(r("firstYearRetention", "First-year retention", g.retention.newDonor, gp?.newY1 ? gp.retention.newDonor : undefined, BENCHMARKS.newDonorRetention, "Shows whether new donors are being welcomed and asked again.", "If it drops, fix onboarding: thank within 48 hours, welcome series, second ask within 90 days.", "secondGift"));
    if (g.repeatY1) rows.push(r("repeatRetention", "Repeat-donor retention", g.retention.repeat, gp?.repeatY1 ? gp.retention.repeat : undefined, BENCHMARKS.repeatDonorRetention, "Your loyal base. A drop here costs more than any other.", "If it drops, look at renewal timing and stewardship for multi-year donors, and check the top-donors-gone-quiet list.", "topQuiet"));
    rows.push(r("dollarRetention", "Dollar retention", g.retention.dollars, gp?.retention.dollars, BENCHMARKS.dollarRetention, "Share of last year's dollars that came back from the same donors.", "If dollars retain worse than donors, your larger donors are downgrading or leaving. Prioritize personal contact with them.", "topQuiet"));
    const ys = a.yearStats.at(-1)!;
    const yp = a.yearStats.at(-2);
    const dch = yp ? change(ys.dollars, yp.dollars) : null;
    rows.push({
      key: "dollars",
      kind: "result",
      label: `Individual giving, ${ys.year}`,
      value: money(ys.dollars),
      compare: dch !== null ? `${dch >= 0 ? "+" : ""}${pct(dch)} vs ${yp!.year} · ${ys.donors.toLocaleString()} donors` : `${ys.donors.toLocaleString()} donors`,
      status: dch === null ? "track" : dch >= 0 ? "good" : dch >= -0.05 ? "watch" : "act",
      cadence: "Quarterly",
      why: "What you report to the board. It reflects decisions made months earlier.",
      whenItMoves: "Read it next to the pace signals. If those are healthy, a dip here is already being fixed.",
    });
    rows.push({
      key: "netDonors",
      kind: "result",
      label: "Donors gained vs lost",
      value: `${g.net.donors >= 0 ? "+" : ""}${g.net.donors.toLocaleString()}`,
      compare: `${g.gains.donors.toLocaleString()} gained (new and recaptured) · ${g.losses.donors.toLocaleString()} lapsed`,
      status: g.net.donors >= 0 ? "good" : g.net.donors >= -0.05 * g.totals.donorsY1 ? "watch" : "act",
      cadence: "Yearly",
      why: "Whether the file is growing or shrinking, from the FEP growth-in-giving categories.",
      whenItMoves: "If losses outpace gains, retention work comes before more acquisition spending.",
    });
    if (ys.costPerDollar !== null && ys.costPerDollar !== undefined)
      rows.push({
        key: "costPerDollar",
        kind: "result",
        label: "Cost to raise a dollar",
        value: `$${ys.costPerDollar.toFixed(2)}`,
        compare: "Common guideline: $0.20–$0.35 overall",
        status: ys.costPerDollar <= 0.25 ? "good" : ys.costPerDollar <= 0.35 ? "watch" : "act",
        cadence: "Yearly",
        why: "Efficiency of the whole program, for budgeting and funders.",
        whenItMoves: "If it rises, compare channels: cut what brings one-time donors and fund what brings donors who renew.",
      });
  }
  return rows;
}

export const CADENCE_ORDER: Cadence[] = ["Weekly", "Monthly", "Quarterly", "Yearly"];
