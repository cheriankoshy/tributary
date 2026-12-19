import type { Analysis } from "./analyze";
import { CATEGORY_LABEL, yearComparison } from "./analyze";
import { BENCHMARKS } from "./benchmarks";

export interface Finding {
  id: string;
  kind: "strength" | "risk" | "opportunity";
  title: string;
  detail: string;
  recommendation: string;
  /** rough size of the effect, used to rank findings (higher = more important) */
  score: number;
}

const pct = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Rule-based findings about what is distinctive in this donor file, ranked by impact. */
export function findings(a: Analysis): Finding[] {
  const out: Finding[] = [];
  const g = yearComparison(a);
  const ys = a.yearStats.at(-1)!;
  if (!g) return out;
  const B = BENCHMARKS;

  // First-year retention
  const rn = g.retention.newDonor;
  const newLost = g.categories.lapsedNew.donorsY1;
  if (g.newY1 && rn < B.newDonorRetention - 0.03) {
    out.push({
      id: "new-retention-low",
      kind: "risk",
      title: `Only ${pct(rn)} of first-time donors gave again`,
      detail: `${newLost.toLocaleString()} of last year's new donors lapsed, taking ${money(g.categories.lapsedNew.dollarsY1)} with them. The sector benchmark is about ${pct(B.newDonorRetention)}.`,
      recommendation: "Build a 90-day new-donor journey: thank within 48 hours, a welcome series that shows impact, and a second-gift ask before month six.",
      score: g.categories.lapsedNew.dollarsY1 * 1.2 + (B.newDonorRetention - rn) * 1e5,
    });
  } else if (g.newY1 && rn > B.newDonorRetention + 0.05) {
    out.push({
      id: "new-retention-high",
      kind: "strength",
      title: `First-time donor retention of ${pct(rn)} beats the sector`,
      detail: `The sector benchmark is about ${pct(B.newDonorRetention)}. Your onboarding is working.`,
      recommendation: "Protect what works here and invest more in acquisition: each new donor is worth more to you than to a typical organization.",
      score: (rn - B.newDonorRetention) * 2e5,
    });
  }

  // Repeat retention
  const rr = g.retention.repeat;
  if (g.repeatY1 && rr < B.repeatDonorRetention - 0.05) {
    out.push({
      id: "repeat-retention-low",
      kind: "risk",
      title: `Repeat donor retention is ${pct(rr)}`,
      detail: `Loyal donors are lapsing faster than the sector average of about ${pct(B.repeatDonorRetention)}. Lapsed repeat donors cost ${money(g.categories.lapsedRepeat.dollarsY1)} last year.`,
      recommendation: "Segment repeat donors by tenure and recency. Call or write personally to multi-year donors who have not given in 10+ months, before they lapse.",
      score: g.categories.lapsedRepeat.dollarsY1 * 1.3,
    });
  }

  // Biggest loss category
  const losses = [
    { k: "downgraded" as const, v: g.categories.downgraded.dollarsY1 - g.categories.downgraded.dollarsY2 },
    { k: "lapsedNew" as const, v: g.categories.lapsedNew.dollarsY1 },
    { k: "lapsedRepeat" as const, v: g.categories.lapsedRepeat.dollarsY1 },
  ].sort((x, y) => y.v - x.v);
  if (losses[0].k === "downgraded" && losses[0].v > 0) {
    out.push({
      id: "downgrades",
      kind: "risk",
      title: `Downgrades cost more than lapses: ${money(losses[0].v)}`,
      detail: `${g.categories.downgraded.donorsY2.toLocaleString()} donors kept giving but gave less. That is your largest single loss category.`,
      recommendation: "Ask retained donors for a specific amount based on last year's gift, and review whether mid-level and major donors were personally asked this year.",
      score: losses[0].v * 1.1,
    });
  }

  // Upgrade vs downgrade balance
  const up = g.categories.upgraded.donorsY2;
  const down = g.categories.downgraded.donorsY2;
  if (up + down > 30 && up > down * 1.3) {
    out.push({
      id: "upgrades-strong",
      kind: "strength",
      title: `${up.toLocaleString()} donors upgraded, ${(up / Math.max(1, down)).toFixed(1)}× the number who downgraded`,
      detail: `Upgrades added ${money(g.categories.upgraded.dollarsY2 - g.categories.upgraded.dollarsY1)} in growth.`,
      recommendation: "Find what upgraded donors have in common (channel, giving level, tenure) and replicate that ask strategy with the donors who stayed the same.",
      score: (g.categories.upgraded.dollarsY2 - g.categories.upgraded.dollarsY1) * 0.8,
    });
  }

  // Recapture opportunity
  if (g.lapsedPool > 50) {
    out.push({
      id: "recapture",
      kind: "opportunity",
      title: `${g.lapsedPool.toLocaleString()} lapsed donors are on file; you won back ${pct(g.retention.recapture, 1)}`,
      detail: `${g.categories.recaptured.donorsY2.toLocaleString()} donors came back last year and gave ${money(g.categories.recaptured.dollarsY2)}. ${g.recapturedLapsed1yr.toLocaleString()} of them had lapsed only one year.`,
      recommendation: "Run a reactivation appeal to donors lapsed 13–36 months, referencing their last gift. Recently lapsed donors respond far better than long-lapsed ones.",
      score: g.lapsedPool * (a.ltv.avgRepeatYear || 50) * 0.05,
    });
  }

  // Concentration
  const c = a.concentration;
  if (c.top10Share > 0.75) {
    out.push({
      id: "concentration",
      kind: "risk",
      title: `Your top 10% of donors give ${pct(c.top10Share)} of dollars`,
      detail: `Just ${c.donorsFor50pct.toLocaleString()} donors account for half of last year's revenue. Losing a handful would be felt.`,
      recommendation: "Assign every top donor to a relationship manager with a written stewardship plan, and build the mid-level pipeline so growth does not depend on a few people.",
      score: ys.dollars * (c.top10Share - 0.6),
    });
  } else if (c.top10Share < 0.5 && ys.donors > 200) {
    out.push({
      id: "broad-base",
      kind: "opportunity",
      title: `Giving is unusually broad: top 10% give only ${pct(c.top10Share)}`,
      detail: "Most organizations depend far more on a few large donors. You have a wide base but may be under-investing in major gifts.",
      recommendation: "Screen your most loyal donors for capacity and start a major gifts program with your top 50 prospects.",
      score: ys.dollars * 0.2,
    });
  }

  // Mid-level gap
  const midBand = g.bands["1000to4999"];
  const smallBand = g.bands["250to999"];
  if (smallBand.donorsY2 > 50 && midBand.donorsY2 < smallBand.donorsY2 * 0.15) {
    out.push({
      id: "mid-level-gap",
      kind: "opportunity",
      title: "You have a mid-level gap",
      detail: `${smallBand.donorsY2.toLocaleString()} donors give $250–$999, but only ${midBand.donorsY2.toLocaleString()} give $1,000–$4,999.`,
      recommendation: "Create a named $1,000+ giving society with real benefits, and move your most loyal $250–$999 donors up with personal asks.",
      score: smallBand.donorsY2 * 0.1 * 1000,
    });
  }

  // Monthly giving
  const monthlyShare = ys.donors ? ys.monthlyDonors / ys.donors : 0;
  if (ys.donors > 200 && monthlyShare < 0.05) {
    out.push({
      id: "monthly-low",
      kind: "opportunity",
      title: `Only ${pct(monthlyShare, 1)} of donors give monthly`,
      detail: `Monthly donors typically retain at much higher rates. You have ${ys.monthlyDonors.toLocaleString()} today, giving ${money(ys.monthlyDollars)}.`,
      recommendation: "Make monthly giving the default option on your donation page and invite second-year donors to convert to monthly.",
      score: ys.donors * 0.05 * (a.ltv.avgRepeatYear || 100),
    });
  } else if (monthlyShare >= 0.15) {
    out.push({
      id: "monthly-strong",
      kind: "strength",
      title: `${pct(monthlyShare)} of donors give monthly`,
      detail: `They gave ${money(ys.monthlyDollars)} last year, a stable revenue base.`,
      recommendation: "Add an annual upgrade ask for monthly donors and a separate thank-you track so they are not asked like one-time donors.",
      score: ys.monthlyDollars * 0.5,
    });
  }

  // One-time donors
  const oneTimeShare = a.donorCount ? countOneTime(a) / a.donorCount : 0;
  if (oneTimeShare > 0.55) {
    out.push({
      id: "one-time",
      kind: "risk",
      title: `${pct(oneTimeShare)} of everyone who ever gave made just one gift`,
      detail: "Most of your file never made a second gift. The second gift is the biggest single predictor of long-term giving.",
      recommendation: "Track second-gift conversion as a key result and give it its own budget and owner.",
      score: a.donorCount * oneTimeShare * 20,
    });
  }

  // Second gift within 12 months
  if (a.secondGiftRate !== null && a.secondGiftRate < 0.2) {
    out.push({
      id: "second-gift",
      kind: "opportunity",
      title: `${pct(a.secondGiftRate)} of new donors give again within 12 months`,
      detail: "The window right after a first gift is when a donor is most likely to give again.",
      recommendation: "Send a specific, impact-based second ask 60–90 days after the first gift.",
      score: ys.newDonors * (a.ltv.avgFirstYear || 50) * 0.5,
    });
  }

  // Donor count vs dollars trend (FEP "fewer donors giving more")
  if (a.yearStats.length >= 3) {
    const first = a.yearStats.at(-3)!;
    const dChange = (ys.donors - first.donors) / Math.max(1, first.donors);
    const $Change = (ys.dollars - first.dollars) / Math.max(1, first.dollars);
    if (dChange < -0.05 && $Change > 0) {
      out.push({
        id: "fewer-donors",
        kind: "risk",
        title: `Dollars are up ${pct($Change)} over two years but donors are down ${pct(-dChange)}`,
        detail: "Larger gifts from fewer people mask a shrinking base. The sector shows the same pattern, but it is a long-term risk.",
        recommendation: "Set a donor-count goal alongside the dollar goal, and fund acquisition and retention explicitly in the budget.",
        score: ys.dollars * -dChange,
      });
    }
  }

  // Seasonality
  const peak = [...a.seasonality].sort((x, y) => y.share - x.share)[0];
  if (peak && peak.share > 0.3) {
    const month = new Date(2000, peak.month - 1, 1).toLocaleString("en-US", { month: "long" });
    out.push({
      id: "seasonality",
      kind: "opportunity",
      title: `${pct(peak.share)} of all giving arrives in ${month}`,
      detail: "Revenue this concentrated in one month is a risk if that campaign underperforms.",
      recommendation: "Add a second strong appeal six months from your peak, such as a spring or fiscal-year-end campaign.",
      score: a.totalDollars * (peak.share - 0.25) * 0.3,
    });
  }

  // ROI
  if (ys.costPerDollar !== undefined) {
    const cpd = ys.costPerDollar;
    out.push({
      id: "roi",
      kind: cpd > 0.35 ? "risk" : "strength",
      title: `It costs you ${money(cpd * 100)} to raise $100`,
      detail: `Individual giving returned ${(ys.roi ?? 0).toFixed(1)}× its cost last year.`,
      recommendation: cpd > 0.35 ? "Review the cost of your lowest-yield appeals and events and shift budget to retention, which is cheaper than acquisition." : "Your efficiency gives you room to invest more in acquisition and donor care.",
      score: Math.abs(cpd - 0.25) * ys.dollars,
    });
  }

  // Channel retention
  if (a.channels) {
    const withRet = a.channels.filter((ch) => ch.newRetention !== null);
    if (withRet.length >= 2) {
      const best = withRet.reduce((x, y) => (y.newRetention! > x.newRetention! ? y : x));
      const worst = withRet.reduce((x, y) => (y.newRetention! < x.newRetention! ? y : x));
      if (best.newRetention! - worst.newRetention! > 0.1) {
        out.push({
          id: "channel-retention",
          kind: "opportunity",
          title: `Donors acquired through ${best.channel} retain at ${pct(best.newRetention!)}, vs ${pct(worst.newRetention!)} through ${worst.channel}`,
          detail: "Where a donor first gives says a lot about whether they stay.",
          recommendation: `Shift acquisition budget toward ${best.channel}, and add a stronger onboarding path for ${worst.channel} donors.`,
          score: (best.newRetention! - worst.newRetention!) * 1e5,
        });
      }
    }
  }

  // Net result
  if (g.net.dollars < 0) {
    out.push({
      id: "net-loss",
      kind: "risk",
      title: `Individual giving fell ${money(-g.net.dollars)} last year`,
      detail: `Gains of ${money(g.gains.dollars)} did not cover losses of ${money(-g.losses.dollars)}. Biggest loss: ${CATEGORY_LABEL[losses[0].k].toLowerCase()} donors.`,
      recommendation: "Every 10% cut in losses is worth more than a 10% gain in new money. Start with the largest loss category.",
      score: -g.net.dollars * 1.5,
    });
  }

  return out.sort((x, y) => y.score - x.score);
}

function countOneTime(a: Analysis) {
  // one-time donors across the file = sum of yearly one-time donors (each counted in the single year they gave)
  return a.yearStats.reduce((s, y) => s + y.oneTimeDonors, 0);
}
