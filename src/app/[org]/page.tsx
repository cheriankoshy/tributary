import Link from "next/link";
import { db } from "@/lib/db";
import { getOrgContext } from "@/lib/tenancy";
import { listObjectives, healthSummary, upcomingDeliverables, upcomingApplications } from "@/lib/queries";
import { metricValue } from "@/lib/metrics";
import { PageHeader, Stat, StackBar, Ring, Empty } from "@/components/ui";
import { ObjectiveCard } from "@/components/objective";
import { date, money, num, relative, daysUntil } from "@/lib/format";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ denied?: string }> }) {
  const { org: slug } = await params;
  const { denied } = await searchParams;
  const { org, user } = await getOrgContext(slug);
  const [objectives, deliverables, apps, grants, programs, activity, myTasks, strategy] = await Promise.all([
    listObjectives(org.id),
    upcomingDeliverables(org.id, 45),
    upcomingApplications(org.id, 45),
    db.grant.findMany({ where: { orgId: org.id }, select: { status: true, amount: true } }),
    db.program.findMany({ where: { orgId: org.id, active: true }, include: { metrics: { include: { entries: true } } } }),
    db.activity.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "desc" }, take: 8 }),
    db.task.findMany({ where: { orgId: org.id, assigneeId: user.id, status: { not: "DONE" } }, orderBy: { dueDate: "asc" }, take: 6 }),
    db.strategy.findFirst({ where: { orgId: org.id, status: "ACTIVE" }, orderBy: { startDate: "desc" } }),
  ]);
  const top = objectives.filter((o) => !o.parentId);
  const sum = healthSummary(objectives);
  const overall = top.length ? top.reduce((s, o) => s + o.progress, 0) / top.length : 0;
  const awarded = grants.filter((g) => g.status === "AWARDED").reduce((s, g) => s + g.amount, 0);
  const pending = grants.filter((g) => g.status === "APPLIED").reduce((s, g) => s + g.amount, 0);
  const needsAttention = objectives.filter((o) => o.health === "off_track" || o.health === "at_risk").slice(0, 4);
  const outcomes = programs.flatMap((p) => p.metrics.filter((m) => m.kind !== "OUTPUT").map((m) => ({ ...m, programName: p.name, programId: p.id }))).slice(0, 6);
  const isNew = objectives.length === 0 && programs.length === 0 && grants.length === 0;

  return (
    <>
      {denied && <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">Your role doesn&apos;t allow that change. Ask an admin if you need edit access.</div>}
      <PageHeader title={`Good to see you, ${user.name.split(" ")[0]}`} sub={org.mission ?? "Add your mission in Settings so it anchors every plan and report."} />

      {isNew && (
        <div className="card mb-6 flex flex-wrap items-center justify-between gap-4 border-brand-200 bg-brand-50 p-5">
          <div><div className="font-semibold text-brand-900">Let&apos;s set up your workspace</div><p className="text-sm text-brand-800">A guided setup creates your plan, first objectives and a program in about five minutes.</p></div>
          <Link href={`/${slug}/welcome`} className="btn-primary">Start guided setup</Link>
        </div>
      )}

      <div className="mb-6 grid gap-3 md:grid-cols-4">
        <div className="card flex items-center gap-4 p-4">
          <Ring value={overall} />
          <div><div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Strategy progress</div><div className="text-sm text-stone-600">{strategy ? <Link className="link" href={`/${slug}/strategy/${strategy.id}`}>{strategy.name}</Link> : "No active plan"}</div></div>
        </div>
        <Stat label="Objectives on track" value={`${sum.on_track + sum.done} / ${objectives.length}`} sub={`${sum.at_risk} at risk · ${sum.off_track} off track`} href={`/${slug}/objectives`} />
        <Stat label="Grants awarded" value={money(awarded)} sub={`${money(pending)} pending decisions`} href={`/${slug}/grants`} />
        <Stat label="Active programs" value={programs.length} sub={`${programs.reduce((s, p) => s + p.metrics.length, 0)} metrics tracked`} href={`/${slug}/programs`} />
      </div>

      {objectives.length > 0 && (
        <div className="card mb-6 p-5">
          <div className="mb-3 text-sm font-semibold">Objective health</div>
          <StackBar parts={[
            { label: `Achieved ${sum.done}`, value: sum.done, className: "bg-brand-700" },
            { label: `On track ${sum.on_track}`, value: sum.on_track, className: "bg-brand-400" },
            { label: `At risk ${sum.at_risk}`, value: sum.at_risk, className: "bg-amber-400" },
            { label: `Off track ${sum.off_track}`, value: sum.off_track, className: "bg-red-500" },
            { label: `Not started ${sum.not_started}`, value: sum.not_started, className: "bg-stone-300" },
          ]} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section>
            <h2 className="mb-3 font-semibold">Needs attention</h2>
            {needsAttention.length === 0 ? <Empty title={objectives.length ? "Everything is on track" : "No objectives yet"} /> : (
              <div className="grid gap-3 md:grid-cols-2">{needsAttention.map((o) => <ObjectiveCard key={o.id} o={o} slug={slug} />)}</div>
            )}
          </section>
          <section>
            <h2 className="mb-3 font-semibold">Program outcomes</h2>
            {outcomes.length === 0 ? <Empty title="No outcome metrics yet">Add outcome metrics to your programs to see impact here.</Empty> : (
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                {outcomes.map((m) => (
                  <Link key={m.id} href={`/${slug}/programs/${m.programId}`} className="card p-4 hover:border-brand-300">
                    <div className="text-xs text-stone-500">{m.programName}</div>
                    <div className="mt-1 text-sm font-medium">{m.name}</div>
                    <div className="mt-1 text-xl font-semibold">{num(metricValue(m), m.unit)}</div>
                    {m.target != null && <div className="text-xs text-stone-500">target {num(m.target, m.unit)}</div>}
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Coming up</h2>
            {deliverables.length + apps.length === 0 ? <p className="muted">No grant deadlines in the next 45 days.</p> : (
              <ul className="space-y-2.5 text-sm">
                {deliverables.map((d) => (
                  <li key={d.id}><Link className="link" href={`/${slug}/grants/${d.grantId}`}>{d.title}</Link><div className={`text-xs ${daysUntil(d.dueDate) < 0 ? "font-semibold text-red-600" : "text-stone-500"}`}>{d.grant.funder.name} · {relative(d.dueDate)}</div></li>
                ))}
                {apps.map((g) => (
                  <li key={g.id}><Link className="link" href={`/${slug}/grants/${g.id}`}>Application: {g.title}</Link><div className="text-xs text-stone-500">{g.funder.name} · {relative(g.applicationDue!)}</div></li>
                ))}
              </ul>
            )}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">My tasks</h2>
            {myTasks.length === 0 ? <p className="muted">Nothing assigned to you.</p> : (
              <ul className="space-y-2 text-sm">{myTasks.map((t) => <li key={t.id}>{t.title}{t.dueDate && <span className="text-xs text-stone-500"> · {date(t.dueDate)}</span>}</li>)}</ul>
            )}
            <Link href={`/${slug}/work?mine=1`} className="link mt-3 block text-sm">Open work board</Link>
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Recent activity</h2>
            {activity.length === 0 ? <p className="muted">Activity will show up here.</p> : (
              <ul className="space-y-2 text-sm">
                {activity.map((a) => <li key={a.id}>{a.href ? <Link href={a.href} className="hover:underline">{a.summary}</Link> : a.summary}<div className="text-xs text-stone-400">{relative(a.createdAt)}</div></li>)}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
