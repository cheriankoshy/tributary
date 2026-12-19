/**
 * Rule-based development plan generator. Used on its own when AI is not configured,
 * and as grounding (sector playbook + computed targets) for the AI-written plan.
 */
import type { Analysis } from "../donors/analyze";
import { forecast, forecastInputs, yearComparison, SCENARIOS } from "../donors/analyze";
import type { Finding } from "../donors/findings";
import { BENCHMARKS } from "../donors/benchmarks";
import { STREAMS, STREAM_LABEL, mentionsExcluded, type Interview, type Plan, type PlanStrategy, type StreamKey, type BudgetBand } from "./types";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Typical role of each stream by organization size, distilled from common sector practice. */
export const SIZE_GUIDANCE: Record<BudgetBand, { label: string; focus: string[]; staffing: string[] }> = {
  lt250k: {
    label: "small organization",
    focus: [
      "The executive director is the chief fundraiser; protect time each week for donor calls and visits.",
      "Get to 100% board giving before asking others, and have every board member make thank-you calls.",
      "Build individual giving on retention: prompt thank-yous, impact updates and a monthly giving option.",
      "Limit events to one signature event and judge it on net revenue and new donors, not gross.",
      "Apply to a short list of local and community foundations that already fund your work.",
    ],
    staffing: ["Executive director leads fundraising with board support; consider a part-time development coordinator or contractor for gift entry and acknowledgments.", "Use a simple donor database and keep one clean record per donor."],
  },
  "250k1m": {
    label: "growing organization",
    focus: [
      "Add or strengthen a dedicated development role so fundraising isn't squeezed by program work.",
      "Identify your top 25–50 donors and prospects and give each a personal cultivation plan.",
      "Start a mid-level ($1,000–$4,999) giving circle as the bridge between annual and major gifts.",
      "Build a foundation grants calendar with renewals, new prospects and reporting deadlines.",
      "Introduce bequest messaging (\"remember us in your will\") in newsletters and on the website.",
    ],
    staffing: ["A development director or manager who owns the plan, with the executive director carrying a small major-donor portfolio.", "Part-time support for data, gift processing and acknowledgments."],
  },
  "1m10m": {
    label: "established organization",
    focus: [
      "Run a portfolio-based major gifts program: each gift officer manages roughly 100–150 qualified prospects with moves management.",
      "Segment the annual fund by giving level, tenure and channel, with distinct journeys for first-year, loyal and lapsed donors.",
      "Launch or formalize planned giving with a legacy society and a list of loyal long-term donors to approach.",
      "Use prospect research and wealth screening to find capacity in your existing file.",
      "Diversify institutional revenue so no single funder or stream dominates.",
    ],
    staffing: ["Development team with distinct annual fund, major gifts and grants roles, plus data and operations support.", "Quarterly board development committee reviews of pipeline and KPIs."],
  },
  gt10m: {
    label: "large organization",
    focus: [
      "Build principal and major gift pipelines with clear portfolio metrics (contacts, solicitations, closes).",
      "Use donor analytics to target retention and upgrade efforts by segment and channel.",
      "Grow planned giving into a core revenue stream with dedicated staff and stewardship.",
      "Develop corporate partnerships beyond sponsorship: cause marketing, employee giving and matching gifts.",
      "Assess readiness for a comprehensive campaign with a feasibility study.",
    ],
    staffing: ["Specialized teams for individual, institutional, planned and corporate giving, with analytics and stewardship functions.", "Executive and board leadership engaged in principal gift cultivation."],
  },
};

function strategy(title: string, detail: string, owner: string, timing: string, kpis: [string, string, string][] = []): PlanStrategy {
  return { title, detail, owner, timing, kpis: kpis.map(([name, baseline, target]) => ({ name, baseline, target })) };
}

/** Removes everything about revenue streams the organization said it can't pursue. Applied to every plan, AI-written or not. */
export function applyConstraints(plan: Plan, excluded: readonly string[]): Plan {
  if (!excluded.length) return plan;
  const ok = (t: string) => !mentionsExcluded(t, excluded);
  return {
    ...plan,
    priorities: plan.priorities.filter((p) => ok(p.title)),
    streams: plan.streams
      .filter((st) => !excluded.includes(st.key))
      .map((st) => ({ ...st, strategies: st.strategies.filter((x) => ok(`${x.title} ${x.detail}`)) })),
    individualGiving: { ...plan.individualGiving, insights: plan.individualGiving.insights.filter(ok) },
    calendar: plan.calendar.map((c) => ({ ...c, actions: c.actions.filter(ok) })),
    staffing: plan.staffing.filter(ok),
    risks: plan.risks.filter((r) => ok(`${r.risk} ${r.mitigation}`)),
    nextSteps: plan.nextSteps.filter(ok),
  };
}

export function generatePlan(iv: Interview, analysis: Analysis | null, findings: Finding[]): Plan {
  const excluded = iv.excludedStreams ?? [];
  const band = SIZE_GUIDANCE[iv.budgetBand];
  const mix = Object.fromEntries(STREAMS.map((s) => [s.key, iv.mix[s.key] ?? 0])) as Record<StreamKey, number>;
  // If a donor analysis is linked and individual giving wasn't entered, use the file's latest year
  const ys = analysis?.yearStats.at(-1);
  const g = analysis ? yearComparison(analysis) : undefined;
  if (ys && !mix.individual) mix.individual = ys.dollars;
  const baseline = Object.values(mix).reduce((s, v) => s + v, 0);
  const largest = (Object.entries(mix) as [StreamKey, number][]).sort((a, b) => b[1] - a[1])[0];
  const share = (k: StreamKey) => (baseline ? mix[k] / baseline : 0);

  // Individual giving target from the donor file forecast (retention-focus scenario), else 8% growth
  let indTarget = mix.individual * 1.08;
  let indRationale = "8% growth assumed for individual giving.";
  if (analysis && g) {
    const ret = forecast(forecastInputs(analysis), analysis.lastYear, 1, SCENARIOS.find((s) => s.key === "retention")!.adj)[0];
    if (ret) {
      indTarget = Math.max(ret.dollars, mix.individual);
      indRationale = `The retention scenario estimates ${money(ret.dollars)} by raising first-year retention up to 10 points and repeat retention up to 5 points. Groups without renewal history start at the overall rate.`;
    }
  }

  const growthDefault: Record<StreamKey, number> = { individual: 0, majorGifts: 0.15, foundations: 0.08, corporate: 0.1, government: 0.02, events: 0.03, plannedGiving: 0.1, other: 0.03 };
  const streams: Plan["streams"] = [];
  const add = (key: StreamKey, role: Plan["streams"][number]["role"], target: number, strategies: PlanStrategy[]) =>
    !excluded.includes(key) && streams.push({ key, name: STREAM_LABEL[key], baseline: Math.round(mix[key]), target: Math.round(target), role, strategies });

  // Individual giving (FEP-informed)
  const ind: PlanStrategy[] = [];
  if (g && analysis) {
    if (g.newY1) ind.push(
      strategy(
        "First-year donor onboarding",
        `${g.retention.newDonor < BENCHMARKS.newDonorRetention ? "Only " : ""}${pct(g.retention.newDonor)} of first-time donors gave again (sector about ${pct(BENCHMARKS.newDonorRetention)}), and first-year lapses are where most donors are lost. Thank every new donor within 48 hours, send a three-touch welcome series that shows impact, and make a specific second-gift ask within 90 days.`,
        "Annual fund lead",
        "Launch in Q1, review monthly",
        [["First-year retention", pct(g.retention.newDonor), pct(Math.min(1, g.retention.newDonor + 0.1))], ["Second gift within 12 months", analysis.secondGiftRate !== null ? pct(analysis.secondGiftRate) : "Not yet measured", "+10 points"]],
      ),
    );
    if (g.repeatY1) ind.push(
      strategy(
        "Retain and upgrade repeat donors",
        `Repeat retention is ${pct(g.retention.repeat)}. Ask each retained donor for a specific amount tied to last year's gift, report impact twice a year, and call multi-year donors who haven't given in 10 months.`,
        "Annual fund lead",
        "Ongoing; upgrade asks in fall appeal",
        [["Repeat retention", pct(g.retention.repeat), pct(Math.min(1, g.retention.repeat + 0.05))], ["Upgraded donors", String(g.categories.upgraded.donorsY2), String(Math.round(g.categories.upgraded.donorsY2 * 1.15))]],
      ),
    );
    if (g.lapsedPool > 50)
      ind.push(strategy("Win back lapsed donors", `${g.lapsedPool.toLocaleString()} lapsed donors are on file and you recaptured ${pct(g.retention.recapture)}. Send a reactivation appeal to donors lapsed 13–36 months that references their last gift.`, "Annual fund lead", "Spring and fall", [["Recaptured donors", String(g.categories.recaptured.donorsY2), String(Math.round(g.categories.recaptured.donorsY2 * 1.25))]]));
  } else {
    ind.push(strategy("Measure donor retention", "Upload your gift history to Tributary's donor file analysis to set retention baselines and targets for this plan.", "Development lead", "Month 1", [["Donor retention", "Unknown", "Baseline set"]]));
    ind.push(strategy("Prompt, personal thank-yous", "Thank every gift within 48 hours and every first gift with a call or handwritten note.", "Development lead", "Ongoing", [["Days to thank", "Unknown", "2 or fewer"]]));
  }
  if (!iv.hasMonthlyProgram || (ys && ys.donors > 0 && ys.monthlyDonors / ys.donors < 0.05))
    ind.push(strategy("Launch or grow monthly giving", "Make monthly the default on the donation page, invite second-year donors to convert, and give monthly donors their own thank-you track.", "Annual fund lead", "Q1 setup, conversion asks each quarter", [["Monthly donors", ys ? String(ys.monthlyDonors) : "0", ys ? String(Math.max(25, Math.round(ys.monthlyDonors * 1.3))) : "25"]]));
  add("individual", "grow", indTarget, ind);

  // Major gifts
  const mgRole = mix.majorGifts > 0 ? "grow" : iv.budgetBand === "lt250k" ? "start" : "start";
  const topDonors = analysis ? analysis.concentration.topDonorCount1pct : 0;
  add("majorGifts", mgRole, mix.majorGifts > 0 ? mix.majorGifts * (1 + growthDefault.majorGifts) : Math.max(10000, baseline * 0.05), [
    strategy(
      mix.majorGifts > 0 ? "Portfolio and moves management" : "Start a major gifts pipeline",
      `${analysis ? `Your top 1% (${topDonors} donors) gave ${pct(analysis.concentration.top1Share)} of individual dollars. ` : ""}Identify the top ${iv.budgetBand === "lt250k" ? "25" : iv.budgetBand === "250k1m" ? "50" : "150"} donors and prospects, assign each to a relationship manager, and track every contact, ask and close.`,
      iv.budgetBand === "lt250k" ? "Executive director" : "Major gifts officer",
      "Portfolio set by end of Q1; monthly pipeline review",
      [["Qualified prospects in portfolio", "—", iv.budgetBand === "lt250k" ? "25" : iv.budgetBand === "250k1m" ? "50" : "150"], ["Face-to-face visits per month", "—", iv.budgetBand === "lt250k" ? "4" : "12"]],
    ),
    strategy("Mid-level giving circle", "Create a named $1,000+ giving society with real benefits (briefings, site visits) and move loyal $250–$999 donors up with personal asks.", "Development lead", "Launch by Q2", [["Donors giving $1,000–$4,999", analysis && g ? String(g.bands["1000to4999"].donorsY2) : "—", analysis && g ? String(Math.round(g.bands["1000to4999"].donorsY2 * 1.2)) : "+20%"]]),
  ]);

  // Foundations
  if (mix.foundations > 0 || iv.priorities.includes("Win more foundation grants"))
    add("foundations", share("foundations") > 0.4 ? "sustain" : "grow", mix.foundations * (share("foundations") > 0.4 ? 1.02 : 1 + growthDefault.foundations), [
      strategy("Grants calendar and pipeline", "Track renewals, new prospects and report deadlines in one calendar; aim for a 3:1 ratio of applications in progress to grants needed.", "Grants manager", "Calendar built in Month 1", [["Win rate on new applications", "—", "30%+"], ["Renewal rate", "—", "85%+"]]),
      strategy("Funder stewardship", "Send every funder a short impact update between formal reports and invite program officers to see the work.", "Grants manager", "Twice a year per funder", [["Funders with an off-cycle update", "—", "100%"]]),
    ]);

  // Corporate
  if (mix.corporate > 0 || iv.priorities.includes("Grow corporate partnerships") || iv.budgetBand !== "lt250k")
    add("corporate", mix.corporate > 0 ? "grow" : "start", mix.corporate > 0 ? mix.corporate * (1 + growthDefault.corporate) : Math.max(5000, baseline * 0.02), [
      strategy("Corporate partnership packages", "Offer tiered packages that combine sponsorship, employee volunteering and matching gifts, and pitch companies whose employees already give to you.", "Development lead", "Packages ready by Q2", [["Corporate partners", "—", "+3"], ["Matching gift revenue", "—", "Tracked"]]),
    ]);

  // Government
  if (mix.government > 0)
    add("government", share("government") > 0.4 ? "sustain" : "sustain", mix.government * 1.02, [
      strategy("Protect government funding", "Keep compliance and reporting spotless, and diversify so a single contract loss can't threaten operations.", "Finance and programs", "Ongoing", [["Share of revenue from government", pct(share("government")), share("government") > 0.4 ? "Below 40%" : "Stable"]]),
    ]);

  // Events
  if (mix.events > 0)
    add("events", share("events") > 0.25 ? "reduce" : "sustain", mix.events * (share("events") > 0.25 ? 0.95 : 1 + growthDefault.events), [
      strategy("Judge events on net and new donors", "Report each event's net revenue, cost per dollar raised and new donors acquired; convert event attendees into annual donors within 60 days.", "Events lead", "Post-event review within 30 days", [["Cost per dollar raised (events)", "—", "$0.50 or less"], ["Event attendees who give again within a year", "—", "25%+"]]),
    ]);

  // Planned giving
  if (mix.plannedGiving > 0 || iv.hasPlannedGiving || iv.priorities.includes("Start a planned giving program") || (iv.orgAgeYears ?? 0) >= 10)
    add("plannedGiving", mix.plannedGiving > 0 || iv.hasPlannedGiving ? "grow" : "start", mix.plannedGiving > 0 ? mix.plannedGiving * (1 + growthDefault.plannedGiving) : 0, [
      strategy(
        mix.plannedGiving > 0 || iv.hasPlannedGiving ? "Grow the legacy society" : "Launch bequest marketing",
        `Ask loyal donors (those who have given ${analysis ? "5 or more years" : "consistently for years"}) to include you in their will, recognize them in a legacy society, and add a bequest line to every newsletter.`,
        "Development lead",
        "Mailing to loyal donors in Q2",
        [["Known legacy intentions", "—", "+10"]],
      ),
    ]);

  if (mix.other > 0) add("other", "sustain", mix.other * 1.03, []);

  const streamTotal = streams.reduce((s, x) => s + x.target, 0) + (mix.government && !streams.some((s) => s.key === "government") ? mix.government : 0);
  const target = iv.revenueGoal && iv.revenueGoal > 0 ? iv.revenueGoal : streamTotal;

  // Priorities
  const priorities: Plan["priorities"] = [];
  if (g) priorities.push({ title: "Keep more of the donors you have", why: `Losses of ${money(-g.losses.dollars)} last year offset ${money(g.gains.dollars)} in gains. Retention is the cheapest growth available.` });
  if (largest && share(largest[0]) > 0.4) priorities.push({ title: "Diversify revenue", why: `${STREAM_LABEL[largest[0]]} is ${pct(share(largest[0]))} of contributed revenue. Most advisors recommend no single source above about a quarter to a third.` });
  if ((iv.boardGivingPct ?? 100) < 100) priorities.push({ title: "Reach 100% board giving", why: `Board giving participation is ${iv.boardGivingPct}%. Funders and major donors ask about it, and it sets the tone for every other ask.` });
  if (mgRole === "start" || iv.priorities.includes("Build a major gifts program")) priorities.push({ title: "Build the major gifts pipeline", why: "A small number of personal relationships usually produce most new dollars as an organization grows." });
  // User-picked priorities that one of the generated priorities already covers
  const covered: Record<string, string> = {
    "Keep more of the donors we have": "Keep more of the donors you have",
    "Build a major gifts program": "Build the major gifts pipeline",
    "Diversify revenue": "Diversify revenue",
    "Increase board giving and engagement": "Reach 100% board giving",
  };
  for (const p of iv.priorities) {
    const dup = covered[p];
    const existing = dup ? priorities.find((x) => x.title === dup) : undefined;
    if (existing) {
      if (!existing.why.includes("You also named")) existing.why += " You also named this as a priority.";
      continue;
    }
    if (priorities.length < 5 && !priorities.some((x) => x.title.toLowerCase() === p.toLowerCase())) priorities.push({ title: p, why: "You named this as a priority." });
  }
  while (priorities.length > 5) priorities.pop();

  const insights = findings.slice(0, 5).map((f) => `${f.title}. ${f.recommendation}`);

  return applyConstraints({
    title: `${iv.horizon === 3 ? "Three-year" : "One-year"} development plan${iv.orgName ? `: ${iv.orgName}` : ""}`,
    summary: `As a ${band.label} raising about ${money(baseline)} in contributed revenue, the plan aims for ${money(target)} next year (${baseline ? `${target >= baseline ? "+" : ""}${pct((target - baseline) / baseline)}` : "a first baseline"}). ${g ? `Your donor file shows ${pct(g.retention.overall)} overall retention against a sector average near ${pct(BENCHMARKS.overallRetention)}, so individual giving growth leans on retention before acquisition. ` : ""}${band.focus[0]}`,
    goal: { baseline: Math.round(baseline), target: Math.round(target), rationale: `${iv.revenueGoal ? "Your stated goal." : "Sum of the stream targets below."} ${indRationale}` },
    priorities,
    streams,
    individualGiving: g
      ? { headline: analysis?.baseRates.hasHistory
        ? `${pct(g.retention.overall)} retention, ${money(analysis.ltv.twoStage)} lifetime value per new donor, ${money(analysis.projection.retainedDollars)} expected from current donors next year`
        : `${pct(g.retention.overall)} of last year’s donors gave again.`, insights }
      : { headline: "Include two consecutive fiscal years of gift history to estimate renewals.", insights: [] },
    calendar: [
      { period: "Q1", actions: ["Finalize goals and budget with the board", "Set up first-year donor onboarding and monthly giving", "Build the major gifts portfolio and grants calendar"] },
      { period: "Q2", actions: ["Spring appeal and lapsed-donor reactivation", "Launch the mid-level giving circle", "Legacy mailing to loyal donors"] },
      { period: "Q3", actions: ["Donor impact report", "Major donor visits and proposals", "Mid-year KPI review with the board"] },
      { period: "Q4", actions: ["Fall and year-end appeals with upgrade asks", "Close major gift proposals", "Thank-a-thon with board members", "Draft next year's plan"] },
    ],
    staffing: band.staffing.concat(iv.devStaffFte !== undefined ? [`Current development staffing: ${iv.devStaffFte} FTE.`] : []),
    risks: [
      ...(largest && share(largest[0]) > 0.4 ? [{ risk: `Dependence on ${STREAM_LABEL[largest[0]].toLowerCase()}`, mitigation: "Grow at least two other streams this year and build a reserve." }] : []),
      ...(analysis && analysis.concentration.top10Share > 0.7 ? [{ risk: "A few donors give most of the money", mitigation: "Write a stewardship plan for each top donor and grow the mid-level pipeline." }] : []),
      { risk: "Staff turnover interrupts donor relationships", mitigation: "Keep contact reports in the database and pair each top donor with a second relationship (executive director or board member)." },
    ],
    nextSteps: ["Share this draft with your executive director and board development committee", "Assign an owner to every strategy", "Set the KPI baselines you don't know yet", "Schedule quarterly plan reviews in Tributary"],
  }, excluded);
}
