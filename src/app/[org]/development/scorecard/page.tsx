import Link from "next/link";
import clsx from "clsx";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { members } from "@/lib/queries";
import { PageHeader, Empty } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print";
import { money } from "@/lib/format";
import type { Analysis } from "@/lib/donors/analyze";
import { signalsFor } from "@/lib/donors/store";
import type { ActionKey } from "@/lib/donors/signals";
import { buildScorecard, CADENCE_ORDER, type Coverage, type ScoreRow, type Status } from "@/lib/donors/scorecard";
import { createFollowups } from "../../_actions/donors";

export const metadata = { title: "Fundraising scorecard" };

const STATUS: Record<Status, { label: string; cls: string; dot: string }> = {
  good: { label: "On track", cls: "bg-brand-100 text-brand-800", dot: "bg-brand-600" },
  watch: { label: "Watch", cls: "bg-amber-100 text-amber-800", dot: "bg-amber-500" },
  act: { label: "Act now", cls: "bg-red-100 text-red-800", dot: "bg-red-600" },
  track: { label: "Tracking", cls: "bg-stone-100 text-stone-700", dot: "bg-stone-400" },
};
const PRIORITY: ActionKey[] = ["monthlyMissed", "renewalsDue", "secondGift", "topQuiet", "justLapsed", "upgradeReady", "winBack"];
const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function Card({ r, slug, datasetId }: { r: ScoreRow; slug: string; datasetId: string }) {
  const st = STATUS[r.status];
  return (
    <div className="card flex flex-col p-4 break-inside-avoid">
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm font-medium text-stone-700">{r.label}</div>
        <span className={clsx("badge shrink-0", st.cls)}>{st.label}</span>
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{r.value}</div>
      <div className="text-xs text-stone-500">{r.compare}</div>
      <p className="mt-3 text-xs text-stone-600">{r.why}</p>
      <div className="mt-3 rounded-md bg-stone-50 p-2.5 text-xs">
        <div className="font-semibold text-stone-700">Check: {r.cadence.toLowerCase()}</div>
        <div className="mt-0.5 text-stone-700"><span className="font-semibold">When it moves:</span> {r.whenItMoves}</div>
      </div>
      {r.listKey && <a href={`/${slug}/development/scorecard?dataset=${datasetId}#list-${r.listKey}`} className="mt-3 text-xs font-medium text-brand-700 print:hidden">See who to contact →</a>}
    </div>
  );
}

export default async function Scorecard({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ dataset?: string }> }) {
  const { org: slug } = await params;
  const { dataset: dsParam } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  const all = await db.donorDataset.findMany({ where: { orgId: org.id, status: "ready" }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, isSample: true, fiscalYearEndMonth: true, signals: true, analysis: true } });
  const ds = all.find((d) => d.id === dsParam) ?? all.find((d) => !d.isSample) ?? all[0];
  if (!ds) {
    return (
      <>
        <PageHeader title="Fundraising scorecard" />
        <Empty title="Upload a donor file to get your scorecard">
          The scorecard separates the results you report from the early signals you can act on, and lists the donors to contact this week.
          <div className="mt-4"><Link href={`/${slug}/development/donors/new`} className="btn-primary">Analyze a donor file</Link></div>
        </Empty>
      </>
    );
  }
  const a = ds.analysis as unknown as Analysis;
  const signals = await signalsFor(ds);
  const editable = can(role, "edit");
  const isFree = org.plan === "FREE";

  // Which listed donors already have a follow-up (open, or finished in the last 60 days)
  const listDonors = signals?.lists.flatMap((l) => l.donors.map((d) => d.donorId)) ?? [];
  const tasks = listDonors.length
    ? await db.task.findMany({
        where: { orgId: org.id, donorRef: { in: listDonors }, OR: [{ status: { not: "DONE" } }, { createdAt: { gte: new Date(Date.now() - 60 * 864e5) } }] },
        select: { id: true, donorRef: true, status: true, assigneeId: true, dueDate: true },
      })
    : [];
  const people = await members(org.id);
  const taskBy = new Map(tasks.map((t) => [t.donorRef!, t]));
  const coverage: Coverage = {};
  for (const l of signals?.lists ?? []) coverage[l.key] = { planned: l.donors.filter((d) => taskBy.has(d.donorId)).length, total: l.count };
  const rows = buildScorecard(a, signals, coverage);
  const signalRows = rows.filter((r) => r.kind === "signal");
  const resultRows = rows.filter((r) => r.kind === "result");
  const objectives = editable ? await db.objective.findMany({ where: { orgId: org.id }, select: { id: true, title: true, devPlanId: true }, orderBy: { createdAt: "desc" }, take: 100 }) : [];
  const defaultObjective = objectives.find((o) => o.devPlanId && /individual/i.test(o.title))?.id ?? "";

  const lists = PRIORITY.map((k) => signals?.lists.find((l) => l.key === k)).filter((l): l is NonNullable<typeof l> => Boolean(l));
  const startHere = lists
    .map((l) => {
      const open = l.donors.filter((d) => !taskBy.has(d.donorId));
      return { l, open: open.length + Math.max(0, l.count - l.donors.length), stake: open.reduce((s, d) => s + (l.key === "winBack" ? d.lifetime : d.lastYearTotal || d.lastGiftAmount), 0) };
    })
    .filter((x) => x.open > 0)
    .slice(0, 3);
  const daysOld = signals ? Math.round((Date.now() - Date.parse(`${signals.asOf}T00:00:00Z`)) / 864e5) : 0;
  const name = (id: string | null) => people.find((p) => p.id === id)?.name ?? "Unassigned";

  return (
    <div className="space-y-8">
      <PageHeader
        title="Fundraising scorecard"
        sub={<>From <Link className="link" href={`/${slug}/development/donors/${ds.id}`}>{ds.name}</Link>{signals && <>, with gifts through {fmtDate(signals.asOf)}</>}. Results tell you what happened; signals tell you where to start.</>}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {all.length > 1 && (
              <form className="flex gap-2">
                <select name="dataset" className="input" defaultValue={ds.id} aria-label="Donor file">{all.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
                <button className="btn-secondary">Show</button>
              </form>
            )}
            <PrintButton />
          </div>
        }
      />

      {signals && daysOld > 45 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Your newest gift in this file is {daysOld} days old, so the signals below describe {fmtDate(signals.asOf)}, not today. Upload a fresh export each month (it only takes a minute) to keep the action lists current.
          {editable && <> <Link href={`/${slug}/development/donors/new`} className="font-medium underline">Upload a new export</Link></>}
        </div>
      )}

      {startHere.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Start here this week</h2>
          <p className="muted">The donors most worth a call or note right now, with no follow-up planned yet.</p>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {startHere.map(({ l, open, stake }, i) => (
              <a key={l.key} href={`#list-${l.key}`} className="card block p-4 hover:border-brand-300">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-700"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-700 text-white">{i + 1}</span>{l.title}</div>
                <div className="mt-2 text-2xl font-semibold">{open.toLocaleString()} <span className="text-base font-normal text-stone-500">donors</span></div>
                <div className="text-xs text-stone-500">{money(stake)} {l.key === "winBack" ? "lifetime giving" : "gave in their last year"}</div>
                <p className="mt-2 text-sm text-stone-700">{l.action}</p>
              </a>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="text-lg font-semibold">Signals you can act on</h2>
        <p className="muted">Rolling numbers that move while there&apos;s still time to change the result.</p>
        <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{signalRows.map((r) => <Card key={r.key} r={r} slug={slug} datasetId={ds.id} />)}</div>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Results you report</h2>
        <p className="muted">{resultRows.length ? `Compare your ${a.lastYear} results with the sector.` : "To compare results, include two consecutive fiscal years of giving."}</p>
        <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{resultRows.map((r) => <Card key={r.key} r={r} slug={slug} datasetId={ds.id} />)}</div>
      </section>

      <section className="card p-5 break-inside-avoid">
        <h2 className="text-lg font-semibold">Your check-in rhythm</h2>
        <div className="mt-3 grid gap-4 md:grid-cols-4">
          {CADENCE_ORDER.map((c) => {
            const items = rows.filter((r) => r.cadence === c);
            if (!items.length) return null;
            return (
              <div key={c}>
                <div className="text-sm font-semibold">{c === "Weekly" ? "Every week" : c === "Monthly" ? "Every month" : c === "Quarterly" ? "Every quarter" : "Once a year"}</div>
                <ul className="mt-1.5 space-y-1 text-sm text-stone-700">{items.map((r) => <li key={r.key} className="flex items-center gap-2"><span className={clsx("h-2 w-2 shrink-0 rounded-full", STATUS[r.status].dot)} />{r.label}</li>)}</ul>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-stone-500">Signals come from your donor file, so upload a fresh export before each monthly check-in.</p>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Who to contact</h2>
        {lists.map((l) => {
          const shown = isFree ? l.donors.slice(0, 3) : l.donors.slice(0, 50);
          const unplanned = l.donors.filter((d) => !taskBy.has(d.donorId)).length;
          return (
            <details key={l.key} id={`list-${l.key}`} className="card p-5 break-inside-avoid" open={startHere.some((x) => x.l.key === l.key)}>
              <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{l.title}</span>
                <span className="text-sm text-stone-500">{l.count.toLocaleString()} donors · {money(l.dollarsAtStake)} · {coverage[l.key]?.planned ?? 0} planned</span>
              </summary>
              <p className="mt-2 text-sm text-stone-600">{l.why}</p>
              <p className="mt-1 text-sm"><span className="font-medium">What to do:</span> {l.action}</p>
              {l.count === 0 ? <p className="muted mt-3">Nobody on this list right now.</p> : (
                <form action={createFollowups} className="mt-3">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="datasetId" value={ds.id} />
                  <input type="hidden" name="listKey" value={l.key} />
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-xs uppercase tracking-wide text-stone-500"><th className="w-8 py-1"></th><th className="py-1 pr-3">Donor ID</th><th className="py-1 pr-3">Last gift</th><th className="py-1 pr-3 text-right">Amount</th><th className="py-1 pr-3 text-right">Last year</th><th className="py-1 pr-3">Why now</th><th className="py-1">Follow-up</th></tr></thead>
                      <tbody>
                        {shown.map((d) => {
                          const t = taskBy.get(d.donorId);
                          return (
                            <tr key={d.donorId} className="border-t border-stone-100">
                              <td className="py-1.5">{editable && !isFree && !t && <input type="checkbox" name="donor" value={d.donorId} defaultChecked aria-label={`Select donor ${d.donorId}`} />}</td>
                              <td className="py-1.5 pr-3 font-mono text-xs">{d.donorId}</td>
                              <td className="py-1.5 pr-3">{fmtDate(d.lastGiftDate)}</td>
                              <td className="py-1.5 pr-3 text-right tabular-nums">{money(d.lastGiftAmount)}</td>
                              <td className="py-1.5 pr-3 text-right tabular-nums">{money(d.lastYearTotal)}</td>
                              <td className="py-1.5 pr-3 text-stone-600">{d.note}</td>
                              <td className="py-1.5">{t ? <Link className="link text-xs" href={`/${slug}/work`}>{t.status === "DONE" ? "Done" : `Planned · ${name(t.assigneeId)}`}</Link> : <span className="text-xs text-red-700">None yet</span>}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {isFree ? (
                    <p className="mt-3 rounded-md bg-brand-50 p-3 text-sm text-brand-900">The free plan shows the first three donors on each list. <Link className="font-medium underline" href={`/${slug}/settings/billing`}>Upgrade to Growth</Link> to see every donor and turn them into follow-up tasks.</p>
                  ) : editable && unplanned > 0 ? (
                    <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-stone-100 pt-3 print:hidden">
                      <label className="block"><span className="label">Assign to</span><select name="assigneeId" className="input" defaultValue=""><option value="">Unassigned</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                      {objectives.length > 0 && <label className="block"><span className="label">Count toward objective</span><select name="objectiveId" className="input max-w-xs" defaultValue={defaultObjective}><option value="">None</option>{objectives.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></label>}
                      <Submit variant="secondary" pendingLabel="Planning…">Plan follow-ups for selected</Submit>
                      {l.donors.length > shown.length && <button type="submit" name="all" value="1" className="btn-ghost text-sm">Plan all {unplanned.toLocaleString()} unplanned</button>}
                      <span className="text-xs text-stone-500">Due in {l.dueInDays} days. They appear on the team work board.</span>
                    </div>
                  ) : null}
                  {!isFree && l.count > shown.length && <p className="mt-2 text-xs text-stone-500">Showing {shown.length} of {l.count.toLocaleString()}, largest first.</p>}
                </form>
              )}
            </details>
          );
        })}
      </section>
      <p className="text-xs text-stone-400">A donor appears on at most one list, the most urgent one. Lists show up to 250 donors, largest first.</p>
    </div>
  );
}
