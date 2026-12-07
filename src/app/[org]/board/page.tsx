import Link from "next/link";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { listObjectives, members } from "@/lib/queries";
import { metricValue } from "@/lib/metrics";
import { PageHeader, Ring, ProgressBar, HealthBadge, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { TaskItem } from "@/components/tasks";
import { createTask } from "../_actions/work";
import { PrintButton } from "@/components/print";
import { date, money, num, pct } from "@/lib/format";

export const metadata = { title: "Board portal" };

export default async function Board({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { org, role } = await getOrgContext(slug);
  const strategy = await db.strategy.findFirst({ where: { orgId: org.id, status: "ACTIVE" }, include: { pillars: { orderBy: { position: "asc" } } }, orderBy: { startDate: "desc" } });
  const [objectives, govTasks, people, grants, programs, comments] = await Promise.all([
    listObjectives(org.id, { parentId: null }),
    db.task.findMany({ where: { orgId: org.id, governance: true }, orderBy: [{ status: "asc" }, { dueDate: "asc" }] }),
    members(org.id),
    db.grant.findMany({ where: { orgId: org.id, status: { in: ["AWARDED", "APPLIED"] } }, select: { status: true, amount: true } }),
    db.program.findMany({ where: { orgId: org.id, active: true }, include: { metrics: { where: { kind: { in: ["OUTCOME", "IMPACT"] } }, include: { entries: true } } } }),
    db.comment.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "desc" }, take: 6 }),
  ]);
  const overall = objectives.length ? objectives.reduce((s, o) => s + o.progress, 0) / objectives.length : 0;
  const name = (id: string | null) => people.find((p) => p.id === id)?.name ?? "Someone";
  const commentHref = (c: { entityType: string; entityId: string }) =>
    c.entityType === "strategy" ? `/${slug}/strategy/${c.entityId}` : c.entityType === "program" ? `/${slug}/programs/${c.entityId}` : c.entityType === "grant" ? `/${slug}/grants/${c.entityId}` : `/${slug}/objectives/${c.entityId}`;
  const boardMembers = people.filter((p) => p.role === "BOARD");

  return (
    <>
      <PageHeader
        title="Board portal"
        sub="A live, plain-language view of strategy, results and governance for your board. Board members can comment and manage governance tasks."
        actions={<span className="print:hidden"><PrintButton /></span>}
      />
      <div className="mb-6 grid gap-3 md:grid-cols-4">
        <div className="card flex items-center gap-4 p-4"><Ring value={overall} size={64} /><div className="text-sm"><div className="font-semibold">Plan progress</div><div className="text-stone-500">{strategy?.name ?? "No active plan"}</div></div></div>
        <Stat label="Top-level objectives" value={objectives.length} sub={`${objectives.filter((o) => o.health === "on_track" || o.health === "done").length} on track or achieved`} />
        <Stat label="Grant revenue secured" value={money(grants.filter((g) => g.status === "AWARDED").reduce((s, g) => s + g.amount, 0))} sub={`${money(grants.filter((g) => g.status === "APPLIED").reduce((s, g) => s + g.amount, 0))} pending`} />
        <Stat label="Board members" value={boardMembers.length} sub={boardMembers.map((b) => b.name).join(", ") || "Invite them from Settings"} />
      </div>

      {strategy && (
        <section className="card mb-6 p-5">
          <h2 className="mb-1 font-semibold">{strategy.name}</h2>
          <p className="muted mb-4">{date(strategy.startDate)} – {date(strategy.endDate)}{strategy.vision && ` · ${strategy.vision}`}</p>
          <div className="space-y-5">
            {strategy.pillars.map((p) => {
              const os = objectives.filter((o) => o.pillarId === p.id);
              return (
                <div key={p.id}>
                  <div className="mb-2 flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: p.color }} /><h3 className="font-medium">{p.name}</h3></div>
                  <ul className="space-y-2 pl-5">
                    {os.map((o) => (
                      <li key={o.id} className="grid items-center gap-2 text-sm md:grid-cols-[1fr_200px_90px]">
                        <Link href={`/${slug}/objectives/${o.id}`} className="hover:underline">{o.title}</Link>
                        <div className="flex items-center gap-2"><ProgressBar value={o.progress} health={o.health} /><span className="w-9 text-xs">{pct(o.progress)}</span></div>
                        <HealthBadge health={o.health} />
                      </li>
                    ))}
                    {os.length === 0 && <li className="text-sm text-stone-400">No objectives yet</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-3 font-semibold">Mission outcomes</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {programs.flatMap((p) => p.metrics.map((m) => (
              <div key={m.id} className="rounded-lg bg-stone-50 p-3">
                <div className="text-xs text-stone-500">{p.name}</div>
                <div className="text-sm font-medium">{m.name}</div>
                <div className="text-lg font-semibold">{num(metricValue(m), m.unit)}{m.target != null && <span className="text-sm font-normal text-stone-500"> / {num(m.target, m.unit)}</span>}</div>
              </div>
            )))}
            {programs.every((p) => p.metrics.length === 0) && <p className="muted">Outcome metrics from programs will appear here.</p>}
          </div>
        </section>
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-2 font-semibold">Governance tasks</h2>
            {govTasks.length === 0 && <p className="muted">Track bylaw reviews, audits, ED evaluation, committee work and more.</p>}
            <ul className="divide-y divide-stone-100">{govTasks.map((t) => <TaskItem key={t.id} t={t} slug={slug} people={people} editable={can(role, "comment")} />)}</ul>
            {can(role, "comment") && (
              <form action={createTask} className="mt-3 space-y-2">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="governance" value="1" /><input type="hidden" name="back" value={`/${slug}/board`} />
                <input name="title" className="input" placeholder="e.g. Approve FY27 budget" required />
                <div className="flex gap-2">
                  <select name="assigneeId" className="input" defaultValue=""><option value="">Unassigned</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                  <input type="date" name="dueDate" className="input" aria-label="Due date" />
                </div>
                <Submit variant="secondary">Add governance task</Submit>
              </form>
            )}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Latest discussion</h2>
            {comments.length === 0 ? <p className="muted">Comments on the plan, objectives, programs and grants appear here.</p> : (
              <ul className="space-y-3 text-sm">{comments.map((c) => <li key={c.id}><Link href={commentHref(c)} className="hover:underline">&ldquo;{c.body.slice(0, 120)}{c.body.length > 120 ? "…" : ""}&rdquo;</Link><div className="text-xs text-stone-400">{name(c.userId)} · {date(c.createdAt)}</div></li>)}</ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
