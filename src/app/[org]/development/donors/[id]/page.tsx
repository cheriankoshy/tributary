import Link from "next/link";
import { notFound } from "next/navigation";
import clsx from "clsx";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PageHeader, Stat } from "@/components/ui";
import { PrintButton } from "@/components/print";
import { Submit } from "@/components/submit";
import { money } from "@/lib/format";
import { type Analysis, type GigYear, CATEGORY_LABEL, BANDS, whatIf, yearComparison, forecastInputs } from "@/lib/donors/analyze";
import { findings } from "@/lib/donors/findings";
import { BENCHMARKS } from "@/lib/donors/benchmarks";
import { expensesOf } from "@/lib/donors/store";
import { saveExpenses, deleteDataset } from "../../../_actions/donors";
import { Forecast } from "./forecast";

export const metadata = { title: "Donor file report" };

const pct = (n: number, d = 1) => `${(n * 100).toFixed(d)}%`;
const signed = (n: number) => (n < 0 ? `(${money(-n)})` : money(n));
const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function Section({ id, title, sub, children }: { id?: string; title: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="card break-inside-avoid p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {sub && <p className="muted mt-1 max-w-3xl">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Vs({ value, bench, higherIsBetter = true }: { value: number; bench: number; higherIsBetter?: boolean }) {
  const diff = value - bench;
  const good = higherIsBetter ? diff >= 0 : diff <= 0;
  return <span className={good ? "text-brand-700" : "text-red-700"}>{diff >= 0 ? "+" : ""}{(diff * 100).toFixed(1)} pts vs sector {pct(bench, 0)}</span>;
}

function GigTable({ g, kind }: { g: GigYear; kind: "dollars" | "donors" }) {
  const c = g.categories;
  const y1 = kind === "dollars" ? "dollarsY1" : "donorsY1";
  const y2 = kind === "dollars" ? "dollarsY2" : "donorsY2";
  const fmt = (v: number) => (kind === "dollars" ? money(v) : n0(v));
  const fmtS = (v: number) => (kind === "dollars" ? signed(v) : v < 0 ? `(${n0(-v)})` : n0(v));
  const totY1 = g.totals[y1];
  const gainCats = ["new", "recaptured", "upgraded"] as const;
  const lossCats = ["downgraded", "lapsedNew", "lapsedRepeat"] as const;
  const gain = (k: (typeof gainCats)[number] | "same" | (typeof lossCats)[number]) => (kind === "donors" && (k === "upgraded" || k === "downgraded" || k === "same") ? 0 : c[k][y2] - c[k][y1]);
  const gainsSub = gainCats.reduce((s, k) => s + gain(k), 0);
  const lossSub = lossCats.reduce((s, k) => s + gain(k), 0);
  const row = (k: keyof typeof c, sub: number | null) => {
    const v = gain(k);
    const hasY1 = !(k === "new" || k === "recaptured");
    const hasY2 = !(k === "lapsedNew" || k === "lapsedRepeat");
    return (
      <tr key={k} className="border-b border-stone-100">
        <td className="py-1.5 pl-4 pr-3">{CATEGORY_LABEL[k]}</td>
        <td className="py-1.5 pr-3 text-right tabular-nums">{hasY1 ? fmt(c[k][y1]) : "n/a"}</td>
        <td className="py-1.5 pr-3 text-right tabular-nums">{hasY2 ? fmt(c[k][y2]) : "n/a"}</td>
        <td className={clsx("py-1.5 pr-3 text-right tabular-nums", v < 0 && "text-red-700")}>{fmtS(v)}</td>
        <td className="py-1.5 pr-3 text-right tabular-nums">{totY1 ? pct(v / totY1) : "—"}</td>
        <td className="py-1.5 pr-3 text-right tabular-nums">{sub ? pct(Math.abs(v / sub)) : ""}</td>
        {kind === "donors" && <td className="py-1.5 text-right tabular-nums">{hasY2 && c[k].donorsY2 ? money(c[k].dollarsY2 / c[k].donorsY2) : "n/a"}</td>}
      </tr>
    );
  };
  const sumY = (cats: readonly (keyof typeof c)[], k: "dollarsY1" | "dollarsY2" | "donorsY1" | "donorsY2") => cats.reduce((s, x) => s + c[x][k], 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500">
            <th className="py-2 pr-3">Category</th>
            <th className="py-2 pr-3 text-right">{g.year - 1}</th>
            <th className="py-2 pr-3 text-right">{g.year}</th>
            <th className="py-2 pr-3 text-right">Gain (loss)</th>
            <th className="py-2 pr-3 text-right">Ratio</th>
            <th className="py-2 pr-3 text-right">Share</th>
            {kind === "donors" && <th className="py-2 text-right">Avg gift {g.year}</th>}
          </tr>
        </thead>
        <tbody>
          <tr><td colSpan={7} className="pt-3 text-xs font-semibold uppercase tracking-wide text-brand-700">Gains</td></tr>
          {gainCats.map((k) => row(k, gainsSub))}
          <tr className="border-b font-medium"><td className="py-1.5 pl-4">Subtotal gains</td><td className="text-right tabular-nums">{fmt(sumY(gainCats, y1))}</td><td className="text-right tabular-nums">{fmt(sumY(gainCats, y2))}</td><td className="text-right tabular-nums">{fmtS(gainsSub)}</td><td className="text-right tabular-nums">{totY1 ? pct(gainsSub / totY1) : ""}</td><td /><td /></tr>
          <tr><td colSpan={7} className="pt-3 text-xs font-semibold uppercase tracking-wide text-stone-500">Same</td></tr>
          {row("same", null)}
          <tr><td colSpan={7} className="pt-3 text-xs font-semibold uppercase tracking-wide text-red-700">Losses</td></tr>
          {lossCats.map((k) => row(k, lossSub))}
          <tr className="border-b font-medium"><td className="py-1.5 pl-4">Subtotal losses</td><td className="text-right tabular-nums">{fmt(sumY(lossCats, y1))}</td><td className="text-right tabular-nums">{fmt(sumY(lossCats, y2))}</td><td className="text-right tabular-nums text-red-700">{fmtS(lossSub)}</td><td className="text-right tabular-nums">{totY1 ? pct(lossSub / totY1) : ""}</td><td /><td /></tr>
          <tr className="font-semibold"><td className="py-2">Total</td><td className="text-right tabular-nums">{fmt(g.totals[y1])}</td><td className="text-right tabular-nums">{fmt(g.totals[y2])}</td><td className={clsx("text-right tabular-nums", g.totals[y2] - g.totals[y1] < 0 && "text-red-700")}>{fmtS(g.totals[y2] - g.totals[y1])}</td><td className="text-right tabular-nums">{totY1 ? pct((g.totals[y2] - g.totals[y1]) / totY1) : ""}</td><td /><td className="text-right tabular-nums">{kind === "donors" && g.totals.donorsY2 ? money(g.totals.dollarsY2 / g.totals.donorsY2) : ""}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

function Bars({ data, format }: { data: { label: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="flex items-end gap-2">
      {data.map((d) => (
        <div key={d.label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="text-[10px] tabular-nums text-stone-500">{format(d.value)}</span>
          <div className="flex h-28 w-full items-end">
            <div className="w-full rounded-t bg-brand-500" style={{ height: `${Math.max(1.5, (d.value / max) * 100)}%` }} />
          </div>
          <span className="text-xs text-stone-500">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export default async function DonorReport({ params, searchParams }: { params: Promise<{ org: string; id: string }>; searchParams: Promise<{ year?: string }> }) {
  const { org: slug, id } = await params;
  const { year: yearParam } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  const ds = await db.donorDataset.findFirst({ where: { id, orgId: org.id } });
  if (!ds) notFound();
  if (ds.status !== "ready" || !ds.analysis) {
    return (
      <>
        <PageHeader title={ds.name} />
        <div className="card p-6">
          <p>{ds.status === "error" ? `This analysis failed: ${ds.error}` : "This upload did not finish. Delete it and upload the file again."}</p>
          {can(role, "edit") && <form action={deleteDataset} className="mt-4"><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={ds.id} /><Submit>Delete</Submit></form>}
        </div>
      </>
    );
  }
  const a = ds.analysis as unknown as Analysis;
  const isFree = org.plan === "FREE";
  const latest = yearComparison(a);
  const comparisons = a.gig.filter(x => x.totals.donorsY1 && x.totals.donorsY2);
  const g = comparisons.find((x) => String(x.year) === yearParam) ?? latest ?? comparisons.at(-1);
  const annual = a.yearStats.filter(y => y.donors > 0);
  const ys = annual.at(-1)!;
  const prevYs = latest ? annual.at(-2) : undefined;
  const gaps = annual.length !== a.lastYear - a.firstYear + 1;
  const legacy = a.baseRates.hasHistory === undefined;
  const f = findings(a);
  const shown = isFree ? f.slice(0, 1) : f;
  const expenses = expensesOf(ds.expenses);
  const fyLabel = ds.fiscalYearEndMonth === 12 ? "calendar years" : `fiscal years ending in ${new Date(2000, ds.fiscalYearEndMonth - 1).toLocaleString("en-US", { month: "long" })}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={ds.name}
        sub={<>Individual giving, {a.firstYear}–{a.lastYear} ({fyLabel}). {n0(a.giftCount)} gifts from {n0(a.donorCount)} donors totaling {money(a.totalDollars)}.</>}
        actions={
          <div className="flex gap-2 print:hidden">
            <Link href={`/${slug}/development`} className="btn-secondary">All analyses</Link>
            <Link href={`/${slug}/development/scorecard?dataset=${ds.id}`} className="btn-primary">Scorecard and who to contact</Link>
            <PrintButton />
          </div>
        }
      />

      {a.excludedPartialYear && <div className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">Your file's most recent fiscal year ({a.excludedPartialYear.year}) only runs through {new Date(`${a.excludedPartialYear.lastGiftDate}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })}, so it is left out. Comparing a partial year with full years would look like a decline. Upload again after the year closes to include it.</div>}
      {!latest && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Renewal and growth estimates need two consecutive years of gifts. Include {a.lastYear - 1} and {a.lastYear}.</div>}

      {gaps && <p className="muted">Some years are missing. We compare only consecutive years. Donors who first appear in the file may have given in an earlier missing year.</p>}
      {latest && (!latest.repeatY1 || !latest.newY1) && <p className="muted">A group without prior history has no measured renewal rate. Its forecast uses the overall rate of {pct(latest.retention.overall)}.</p>}
      {latest && legacy && <p className="muted">This saved report predates the updated retention model. An editor can refresh the segment estimates with <a href="#roi" className="underline">Save expenses</a> under Cost and return.</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={`Donors ${ys.year}`} value={n0(ys.donors)} sub={prevYs ? `${ys.donors >= prevYs.donors ? "+" : ""}${pct((ys.donors - prevYs.donors) / Math.max(1, prevYs.donors))} vs ${prevYs.year}` : undefined} />
        <Stat label={`Dollars ${ys.year}`} value={money(ys.dollars)} sub={prevYs ? `${ys.dollars >= prevYs.dollars ? "+" : ""}${pct((ys.dollars - prevYs.dollars) / Math.max(1, prevYs.dollars))} vs ${prevYs.year}` : undefined} />
        <Stat label="Average gift" value={money(ys.avgGift)} sub={`Median ${money(ys.medianGift)} · ${money(ys.avgPerDonor)} per donor per year`} />
        {latest && !legacy && !gaps && <Stat label="Donor lifetime value" value={money(a.ltv.twoStage)} sub="Expected giving from a new donor" />}
        {latest && (
          <>
            <Stat label="Overall retention" value={pct(latest.retention.overall)} sub={<Vs value={latest.retention.overall} bench={BENCHMARKS.overallRetention} />} />
            {latest.newY1 > 0 && <Stat label="First-year retention" value={pct(latest.retention.newDonor)} sub={<Vs value={latest.retention.newDonor} bench={BENCHMARKS.newDonorRetention} />} />}
            {latest.repeatY1 > 0 && <Stat label="Repeat retention" value={pct(latest.retention.repeat)} sub={<Vs value={latest.retention.repeat} bench={BENCHMARKS.repeatDonorRetention} />} />}
            <Stat label="Dollar retention" value={pct(latest.retention.dollars)} sub={`Share of ${latest.year - 1} dollars given again by the same donors`} />
            {latest.newY1 > 0 && <Stat label="First-year donors lapsed" value={n0(latest.categories.lapsedNew.donorsY1)} sub={`${money(latest.categories.lapsedNew.dollarsY1)} they gave in ${latest.year - 1}`} />}
            {!legacy && <Stat label={`Expected retained donors ${a.projection.year}`} value={n0(a.projection.retainedDonors)} sub={`${n0(a.projection.lostDonors)} expected to lapse`} />}
            {!legacy && <Stat label={`Expected retained dollars ${a.projection.year}`} value={money(a.projection.retainedDollars)} sub={`${money(a.projection.newDollarsToStayFlat)} must come from new or recaptured donors to stay flat`} />}
            <Stat label="Growth in giving" value={signed(latest.net.dollars)} sub={`${pct(latest.totals.dollarsY1 ? latest.net.dollars / latest.totals.dollarsY1 : 0)} net change, ${latest.year - 1} to ${latest.year}`} />
          </>
        )}
      </div>

      <Section title="What's unique about your file" sub="Findings ranked by how much they matter to your revenue, each with a recommended next step.">
        {f.length === 0 ? <p className="muted">Nothing stands out yet. Upload more years of history for deeper findings.</p> : (
          <div className="space-y-3">
            {shown.map((x) => (
              <div key={x.id} className="rounded-lg border border-stone-200 p-4">
                <div className="flex items-start gap-3">
                  <span className={clsx("badge shrink-0", x.kind === "strength" ? "bg-brand-100 text-brand-800" : x.kind === "risk" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800")}>{x.kind}</span>
                  <div>
                    <div className="font-medium">{x.title}</div>
                    <p className="mt-1 text-sm text-stone-600">{x.detail}</p>
                    <p className="mt-2 text-sm"><span className="font-medium text-brand-800">Recommendation: </span>{x.recommendation}</p>
                  </div>
                </div>
              </div>
            ))}
            {isFree && f.length > 1 && (
              <div className="rounded-lg border border-dashed border-brand-300 bg-brand-50 p-4 text-sm">
                <span className="font-medium">{f.length - 1} more findings</span> are ready for this file. <Link href={`/${slug}/settings/billing`} className="link font-medium">Upgrade to Growth</Link> to see every finding and turn them into a development plan.
              </div>
            )}
          </div>
        )}
      </Section>

      {g && (
        <Section
          title={`Growth-in-giving report, ${g.year}`}
          sub="Fundraising Effectiveness Project gain and loss categories. Ratios are each gain or loss as a share of the prior year's total; share is each line's portion of total gains or total losses."
        >
          {comparisons.length > 1 && (
            <div className="mb-4 flex flex-wrap gap-1 print:hidden">
              {comparisons.map((x) => <Link key={x.year} href={`?year=${x.year}`} scroll={false} className={clsx("rounded-md px-2.5 py-1 text-sm", x.year === g.year ? "bg-brand-700 text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200")}>{x.year}</Link>)}
            </div>
          )}
          <h3 className="mb-2 font-medium">Amount of gifts</h3>
          <GigTable g={g} kind="dollars" />
          <h3 className="mb-2 mt-6 font-medium">Number of donors</h3>
          <GigTable g={g} kind="donors" />
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-lg bg-stone-50 p-3"><div className="text-xs uppercase text-stone-500">Recapture rate</div><div className="text-lg font-semibold">{pct(g.retention.recapture)}</div><div className="text-xs text-stone-500">{n0(g.categories.recaptured.donorsY2)} of {n0(g.lapsedPool)} lapsed donors came back; {n0(g.recapturedLapsed1yr)} had lapsed one year</div></div>
            <div className="rounded-lg bg-stone-50 p-3"><div className="text-xs uppercase text-stone-500">Total gains</div><div className="text-lg font-semibold text-brand-700">{money(g.gains.dollars)}</div><div className="text-xs text-stone-500">{n0(g.gains.donors)} new and recaptured donors</div></div>
            <div className="rounded-lg bg-stone-50 p-3"><div className="text-xs uppercase text-stone-500">Total losses</div><div className="text-lg font-semibold text-red-700">{signed(g.losses.dollars)}</div><div className="text-xs text-stone-500">{n0(-g.losses.donors)} lapsed donors</div></div>
          </div>
        </Section>
      )}

      {g && (
        <Section title={`What if gains increased or losses decreased? (${g.year})`} sub="Small improvements in retention usually move net growth more than the same improvement in acquisition.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2 pr-3">Scenario</th><th className="py-2 pr-3 text-right">Gains</th><th className="py-2 pr-3 text-right">Losses</th><th className="py-2 pr-3 text-right">Net</th><th className="py-2 text-right">Change in net</th></tr></thead>
              <tbody>
                {whatIf(g).map((r, i) => (
                  <tr key={r.label} className={clsx("border-b border-stone-100", i === 0 && "font-medium")}>
                    <td className="py-1.5 pr-3">{r.label}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(r.gains)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-red-700">{signed(r.losses)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{signed(r.net)}</td>
                    <td className="py-1.5 text-right tabular-nums">{i === 0 ? "—" : `+${money(r.net - whatIf(g)[0].net)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {g && (
        <Section title={`Retention by giving level, ${g.year}`} sub="Donors are placed by their larger annual total across the two years, using FEP giving levels.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2 pr-3">Giving level</th><th className="py-2 pr-3 text-right">Donors {g.year - 1}</th><th className="py-2 pr-3 text-right">Donors {g.year}</th><th className="py-2 pr-3 text-right">Retained</th><th className="py-2 pr-3 text-right">Retention</th><th className="py-2 pr-3 text-right">Dollars {g.year}</th><th className="py-2 text-right">Share of dollars</th></tr></thead>
              <tbody>
                {BANDS.map((b) => {
                  const r = g.bands[b.key];
                  return (
                    <tr key={b.key} className="border-b border-stone-100">
                      <td className="py-1.5 pr-3">{b.label}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{n0(r.donorsY1)}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{n0(r.donorsY2)}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{n0(r.retained)}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{r.donorsY1 ? pct(r.retention) : "—"}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{money(r.dollarsY2)}</td>
                      <td className="py-1.5 text-right tabular-nums">{g.totals.dollarsY2 ? pct(r.dollarsY2 / g.totals.dollarsY2) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-stone-600">Concentration in {a.lastYear}: the top 1% of donors ({n0(a.concentration.topDonorCount1pct)}) gave {pct(a.concentration.top1Share)} of dollars, the top 10% gave {pct(a.concentration.top10Share)}, and {n0(a.concentration.donorsFor50pct)} donors gave half of all dollars.</p>
        </Section>
      )}

      <Section title="Trends" sub="Every year in your file.">
        <div className="grid gap-6 md:grid-cols-2">
          <div><div className="mb-2 text-sm font-medium">Donors</div><Bars data={annual.map((y) => ({ label: String(y.year), value: y.donors }))} format={n0} /></div>
          <div><div className="mb-2 text-sm font-medium">Dollars</div><Bars data={annual.map((y) => ({ label: String(y.year), value: y.dollars }))} format={(v) => `$${Math.round(v / 1000).toLocaleString()}k`} /></div>
        </div>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2 pr-3">Year</th><th className="py-2 pr-3 text-right">Donors</th><th className="py-2 pr-3 text-right">New</th><th className="py-2 pr-3 text-right">Dollars</th><th className="py-2 pr-3 text-right">Gifts</th><th className="py-2 pr-3 text-right">Avg gift</th><th className="py-2 pr-3 text-right">Monthly donors</th><th className="py-2 pr-3 text-right">Overall ret.</th><th className="py-2 pr-3 text-right">First-year ret.</th><th className="py-2 text-right">Repeat ret.</th></tr></thead>
            <tbody>
              {annual.map((y) => {
                const gy = yearComparison(a, y.year);
                return (
                  <tr key={y.year} className="border-b border-stone-100">
                    <td className="py-1.5 pr-3 font-medium">{y.year}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(y.donors)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(y.newDonors)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(y.dollars)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(y.gifts)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(y.avgGift)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(y.monthlyDonors)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{gy ? pct(gy.retention.overall) : "—"}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{gy && gy.newY1 ? pct(gy.retention.newDonor) : "—"}</td>
                    <td className="py-1.5 text-right tabular-nums">{gy && gy.repeatY1 ? pct(gy.retention.repeat) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-6">
          <div className="mb-2 text-sm font-medium">When gifts arrive (share of all dollars by calendar month)</div>
          <Bars data={a.seasonality.map((s) => ({ label: MONTHS[s.month - 1], value: s.share }))} format={(v) => pct(v, 0)} />
        </div>
      </Section>

      {latest && !legacy && !gaps && <Section title="Donor lifetime value" sub="Three ways to estimate what a donor is worth, so you can judge how much to invest in acquiring and keeping one.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Two-stage LTV" value={money(a.ltv.twoStage)} sub={`First-year gift ${money(a.ltv.avgFirstYear)}, then ${pct(a.ltv.rNew, 0)} stay and give ${money(a.ltv.avgRepeatYear)} a year at ${pct(a.ltv.rRepeat, 0)} retention`} />
          <Stat label="Discounted LTV" value={money(a.ltv.twoStageDiscounted)} sub={`Two-stage, with future gifts discounted ${pct(a.ltv.discountRate, 0)} a year`} />
          <Stat label="Classic LTV" value={money(a.ltv.simple)} sub={`Average annual giving × 1 ÷ (1 − ${pct(a.ltv.rOverall, 0)} retention) = ${a.ltv.expectedLifespan.toFixed(1)} years`} />
          <Stat label="Actual 5-year value" value={a.ltv.historical5yr !== null ? money(a.ltv.historical5yr) : "Needs 5 years"} sub="What your oldest cohort actually gave per donor in its first five years" />
        </div>
        <p className="mt-3 text-sm text-stone-600">The two-stage figure is the one we recommend for planning: most donors who are lost leave after their first gift, so treating first-year and repeat donors separately avoids overstating value.</p>
        {a.cohorts.length > 1 && (
          <div className="mt-5 overflow-x-auto">
            <div className="mb-2 text-sm font-medium">Cohorts by first gift year: share still giving, and cumulative giving per donor</div>
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2 pr-3">First gift</th><th className="py-2 pr-3 text-right">Donors</th>{a.cohorts[0].survival.map((_, k) => <th key={k} className="py-2 pr-3 text-right">Year {k + 1}</th>)}</tr></thead>
              <tbody>
                {a.cohorts.map((c) => (
                  <tr key={c.year} className="border-b border-stone-100">
                    <td className="py-1.5 pr-3 font-medium">{c.year}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(c.donors)}</td>
                    {a.cohorts[0].survival.map((_, k) => (
                      <td key={k} className="py-1.5 pr-3 text-right tabular-nums">{c.survival[k] !== undefined ? <><div>{pct(c.survival[k], 0)}</div><div className="text-xs text-stone-500">{money(c.cumulative[k])}</div></> : ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>}

      {latest && !legacy && (
        <Section title={`Next year: what you can expect from today's donors (${a.projection.year})`} sub="Each segment's retention rate applied to this year's donors, at that segment's average annual gift.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2 pr-3">Segment ({a.lastYear} donors)</th><th className="py-2 pr-3 text-right">Donors</th><th className="py-2 pr-3 text-right">Expected retention</th><th className="py-2 pr-3 text-right">Expected donors</th><th className="py-2 pr-3 text-right">Avg gift</th><th className="py-2 text-right">Expected dollars</th></tr></thead>
              <tbody>
                {a.projection.bySegment.map((s) => (
                  <tr key={s.segment} className="border-b border-stone-100">
                    <td className="py-1.5 pr-3">{s.segment}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(s.donors)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{pct(s.retention, 0)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(s.expectedDonors)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(s.avgGift)}</td>
                    <td className="py-1.5 text-right tabular-nums">{money(s.expectedDollars)}</td>
                  </tr>
                ))}
                <tr className="font-semibold"><td className="py-2">Total</td><td className="text-right tabular-nums">{n0(ys.donors)}</td><td /><td className="text-right tabular-nums">{n0(a.projection.retainedDonors)}</td><td /><td className="text-right tabular-nums">{money(a.projection.retainedDollars)}</td></tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-stone-600">To match {a.lastYear}, you will need about {n0(a.projection.newDonorsToStayFlat)} new or recaptured donors giving {money(a.projection.newDollarsToStayFlat)}.</p>
        </Section>
      )}

      {latest && (
        <Section title="Five-year forecast scenarios" sub="Compare current trends with changes in renewal, gift size and acquisition.">
          <Forecast base={forecastInputs(a)} startYear={a.lastYear} />
        </Section>
      )}

      {a.channels && (
        <Section title={`Channels and appeals, ${a.lastYear}`} sub="First-year retention shows how many donors acquired through each channel the year before gave again.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2 pr-3">Channel</th><th className="py-2 pr-3 text-right">Donors</th><th className="py-2 pr-3 text-right">Gifts</th><th className="py-2 pr-3 text-right">Dollars</th><th className="py-2 pr-3 text-right">New donors</th><th className="py-2 text-right">First-year retention</th></tr></thead>
              <tbody>
                {a.channels.map((c) => (
                  <tr key={c.channel} className="border-b border-stone-100">
                    <td className="py-1.5 pr-3">{c.channel}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(c.donors)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(c.gifts)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(c.dollars)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{n0(c.newDonors)}</td>
                    <td className="py-1.5 text-right tabular-nums">{c.newRetention !== null ? pct(c.newRetention) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {a.donorTypes && (
        <Section title={`Donor types, ${a.lastYear}`}>
          <div className="grid gap-3 sm:grid-cols-3">
            {a.donorTypes.map((t) => <Stat key={t.type} label={t.type} value={money(t.dollars)} sub={`${n0(t.donors)} donors`} />)}
          </div>
        </Section>
      )}

      <Section id="roi" title="Cost and return" sub="Add your fundraising expenses for individual giving by year to see cost per dollar raised and return on investment.">
        {a.yearStats.some((y) => y.expense) && (
          <div className="mb-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2 pr-3">Year</th><th className="py-2 pr-3 text-right">Raised</th><th className="py-2 pr-3 text-right">Expenses</th><th className="py-2 pr-3 text-right">Cost to raise $1</th><th className="py-2 pr-3 text-right">ROI</th><th className="py-2 text-right">Cost per donor</th></tr></thead>
              <tbody>
                {a.yearStats.filter((y) => y.expense).map((y) => (
                  <tr key={y.year} className="border-b border-stone-100">
                    <td className="py-1.5 pr-3 font-medium">{y.year}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(y.dollars)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{money(y.expense)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">${(y.costPerDollar ?? 0).toFixed(2)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{(y.roi ?? 0).toFixed(1)}×</td>
                    <td className="py-1.5 text-right tabular-nums">{money((y.expense ?? 0) / Math.max(1, y.donors))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {can(role, "edit") ? (
          <form action={saveExpenses} className="print:hidden">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="id" value={ds.id} />
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {a.years.map((y) => (
                <label key={y} className="block">
                  <span className="label">{y} expenses</span>
                  <input className="input" name={`exp_${y}`} inputMode="decimal" defaultValue={expenses[y] ?? ""} placeholder="$0" />
                </label>
              ))}
            </div>
            <div className="mt-3"><Submit>Save expenses</Submit></div>
          </form>
        ) : !a.yearStats.some((y) => y.expense) && <p className="muted">No expenses entered yet.</p>}
      </Section>

      <section className="text-xs text-stone-500">
        <p><strong>Definitions</strong> (Fundraising Effectiveness Project): New donors gave for the first time this year. Recaptured donors gave before last year, skipped last year, and gave this year. Upgraded, same and downgraded donors gave in both years, more, the same or less this year. Lapsed new donors gave for the first time last year but not this year. Lapsed repeat donors gave last year and earlier, but not this year. Monthly donors made 6–24 gifts in the year or were flagged as recurring.</p>
        <p className="mt-2">Sector comparisons: {BENCHMARKS.source}. Growth-in-giving methodology from the AFP Fundraising Effectiveness Project.</p>
        {can(role, "edit") && (
          <form action={deleteDataset} className="mt-4 print:hidden">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="id" value={ds.id} />
            <button className="btn-ghost text-red-700" type="submit">Delete this analysis and its gift data</button>
          </form>
        )}
      </section>
    </div>
  );
}
