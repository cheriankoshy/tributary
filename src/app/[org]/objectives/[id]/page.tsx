import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { objectiveInclude, withProgress, members } from "@/lib/queries";
import { formOptions } from "@/lib/options";
import { krProgress, health } from "@/lib/progress";
import { PageHeader, Drawer, Field, HealthBadge, ProgressBar, Ring, Sparkline } from "@/components/ui";
import { Submit } from "@/components/submit";
import { ObjectiveCard, ObjectiveFields } from "@/components/objective";
import { Comments } from "@/components/comments";
import { addKeyResult, checkIn, deleteKeyResult, deleteObjective, updateKeyResult, updateObjective, createObjective, addDependency, removeDependency, addBlocker, toggleBlocker } from "../../_actions/objectives";
import { createTask } from "../../_actions/work";
import { TaskList } from "@/components/tasks";
import { date, num, money, toDateInput } from "@/lib/format";

export default async function ObjectivePage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org: slug, id } = await params;
  const { org, role } = await getOrgContext(slug);
  const raw = await db.objective.findFirst({
    where: { id, orgId: org.id },
    include: {
      ...objectiveInclude,
      parent: true,
      strategy: true,
      grants: { include: { funder: true } },
      devPlan: { select: { id: true, name: true } },
      dependsOn: { include: { dependsOn: { select: { id: true, title: true } } } },
      requiredBy: { include: { objective: { select: { id: true, title: true } } } },
      blockers: { orderBy: [{ resolved: "asc" }, { createdAt: "desc" }] },
    },
  });
  if (!raw) notFound();
  const o = withProgress(raw);
  const [opts, people, checkins, tasks, children, linkedMetrics] = await Promise.all([
    formOptions(org.id),
    members(org.id),
    db.checkIn.findMany({ where: { keyResult: { objectiveId: id } }, orderBy: { createdAt: "asc" } }),
    db.task.findMany({ where: { orgId: org.id, objectiveId: id }, orderBy: [{ status: "asc" }, { dueDate: "asc" }] }),
    db.objective.findMany({ where: { orgId: org.id, parentId: id }, include: objectiveInclude }),
    db.programMetric.findMany({ where: { keyResult: { objectiveId: id } }, include: { program: true } }),
  ]);
  const editable = can(role, "edit");
  const owner = people.find((p) => p.id === o.ownerId);
  const back = `/${slug}/objectives/${id}`;
  const name = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? "Someone";

  return (
    <>
      <div className="mb-2 flex flex-wrap gap-2 text-sm text-stone-500">
        <Link href={`/${slug}/objectives`} className="link">Objectives</Link>
        {o.strategy && <>/ <Link href={`/${slug}/strategy/${o.strategy.id}`} className="link">{o.strategy.name}</Link></>}
        {o.parent && <>/ aligns to <Link href={`/${slug}/objectives/${o.parent.id}`} className="link">{o.parent.title}</Link></>}
        {raw.devPlan && <>· from <Link href={`/${slug}/development/plans/${raw.devPlan.id}`} className="link">{raw.devPlan.name}</Link></>}
      </div>
      <PageHeader
        title={o.title}
        sub={o.description ?? undefined}
        actions={editable && (
          <Drawer label="Edit" primary={false}>
            <form action={updateObjective}>
              <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
              <ObjectiveFields {...opts} objectives={opts.objectives.filter((x) => x.id !== id)} values={o} />
              <div className="mt-4"><Submit>Save</Submit></div>
            </form>
            <form action={deleteObjective} className="mt-4 border-t border-stone-200 pt-4">
              <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
              <Submit variant="danger">Delete objective</Submit>
            </form>
          </Drawer>
        )}
      />

      <div className="card mb-6 flex flex-wrap items-center gap-6 p-5">
        <Ring value={o.progress} size={72} />
        <div className="grid flex-1 grid-cols-2 gap-4 text-sm md:grid-cols-5">
          <div><div className="label">Status</div><HealthBadge health={o.health} /></div>
          <div><div className="label">Owner</div>{owner?.name ?? "Unassigned"}</div>
          <div><div className="label">Team</div>{o.team?.name ?? "Organization-wide"}</div>
          <div><div className="label">Priority</div>{o.pillar?.name ?? "—"}</div>
          <div><div className="label">Timeline</div>{date(o.startDate)} – {date(o.dueDate)}</div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold">Key results</h2>
              {editable && (
                <Drawer label="Add key result" primary={false}>
                  <form action={addKeyResult} className="space-y-3">
                    <input type="hidden" name="slug" value={slug} /><input type="hidden" name="objectiveId" value={id} />
                    <Field label="Key result"><input name="title" className="input" placeholder="Youth completing the program" required /></Field>
                    <div className="grid grid-cols-3 gap-3">
                      <Field label="Start"><input name="startValue" className="input" defaultValue="0" inputMode="decimal" /></Field>
                      <Field label="Target"><input name="targetValue" className="input" required inputMode="decimal" /></Field>
                      <Field label="Unit" hint="%, $, people…"><input name="unit" className="input" /></Field>
                    </div>
                    <Submit>Add</Submit>
                  </form>
                </Drawer>
              )}
            </div>
            {o.keyResults.length === 0 && <p className="muted">{children.length ? "Progress rolls up from aligned objectives below." : "Add 2–4 measurable key results."}</p>}
            <ul className="divide-y divide-stone-100">
              {o.keyResults.map((kr) => {
                const p = krProgress(kr);
                const h = health(p, o.startDate, o.dueDate);
                const series = checkins.filter((c) => c.keyResultId === kr.id).map((c) => c.value);
                const last = checkins.filter((c) => c.keyResultId === kr.id).at(-1);
                const metric = linkedMetrics.find((m) => m.id === kr.programMetricId);
                return (
                  <li key={kr.id} className="py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{kr.title}</div>
                        <div className="mt-0.5 text-xs text-stone-500">
                          {num(kr.currentValue, kr.unit)} of {num(kr.targetValue, kr.unit)} (from {num(kr.startValue, kr.unit)})
                          {metric && <> · synced from <Link className="link" href={`/${slug}/programs/${metric.programId}`}>{metric.program.name}</Link></>}
                        </div>
                        {last?.note && <p className="mt-1 text-xs italic text-stone-500">&ldquo;{last.note}&rdquo; — {name(last.userId)}, {date(last.createdAt)}</p>}
                      </div>
                      <Sparkline values={[kr.startValue, ...series]} width={110} height={32} />
                      <HealthBadge health={h} />
                    </div>
                    <div className="mt-2"><ProgressBar value={p} health={h} /></div>
                    {editable && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <form action={checkIn} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="slug" value={slug} /><input type="hidden" name="keyResultId" value={kr.id} />
                          <input name="value" className="input w-28" placeholder="New value" inputMode="decimal" required aria-label="New value" />
                          <select name="confidence" className="input w-36" defaultValue="3" aria-label="Confidence">
                            <option value="5">Very confident</option><option value="4">Confident</option><option value="3">Neutral</option><option value="2">Concerned</option><option value="1">Very concerned</option>
                          </select>
                          <input name="note" className="input w-56" placeholder="What changed? (optional)" aria-label="Note" />
                          <Submit variant="secondary">Check in</Submit>
                        </form>
                        <details className="relative">
                          <summary className="btn-ghost cursor-pointer list-none text-xs">Edit</summary>
                          <div className="card absolute z-10 mt-1 w-80 p-4 shadow-lg">
                            <form action={updateKeyResult} className="space-y-2">
                              <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={kr.id} />
                              <input name="title" className="input" defaultValue={kr.title} />
                              <div className="grid grid-cols-3 gap-2">
                                <input name="startValue" className="input" defaultValue={kr.startValue} aria-label="Start" />
                                <input name="targetValue" className="input" defaultValue={kr.targetValue} aria-label="Target" />
                                <input name="unit" className="input" defaultValue={kr.unit} aria-label="Unit" />
                              </div>
                              <Submit variant="secondary">Save</Submit>
                            </form>
                            <form action={deleteKeyResult} className="mt-2">
                              <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={kr.id} />
                              <Submit variant="danger">Delete</Submit>
                            </form>
                          </div>
                        </details>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Aligned objectives</h2>
              {editable && (
                <Drawer label="Add aligned objective" primary={false}>
                  <form action={createObjective}>
                    <input type="hidden" name="slug" value={slug} /><input type="hidden" name="back" value={back} />
                    <ObjectiveFields {...opts} withTemplates values={{ parentId: id, pillarId: o.pillarId, strategyId: o.strategyId, dueDate: o.dueDate }} />
                    <div className="mt-4"><Submit>Add</Submit></div>
                  </form>
                </Drawer>
              )}
            </div>
            {children.length === 0 ? <p className="muted">Teams can align their own objectives to this one.</p> : (
              <div className="grid gap-3 md:grid-cols-2">{children.map((c) => <ObjectiveCard key={c.id} o={withProgress(c)} slug={slug} />)}</div>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Initiatives & tasks</h2>
            <TaskList tasks={tasks} slug={slug} people={people} editable={editable} />
            {editable && (
              <form action={createTask} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="objectiveId" value={id} /><input type="hidden" name="teamId" value={o.teamId ?? ""} /><input type="hidden" name="back" value={back} />
                <input name="title" className="input flex-1" placeholder="Add a task that moves this forward" required />
                <select name="assigneeId" className="input w-40" defaultValue=""><option value="">Unassigned</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <input type="date" name="dueDate" className="input w-40" aria-label="Due date" />
                <Submit variant="secondary">Add</Submit>
              </form>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Blockers</h2>
            {raw.blockers.length === 0 ? <p className="muted">Nothing is blocking this right now.</p> : (
              <ul className="space-y-3 text-sm">
                {raw.blockers.map((b) => (
                  <li key={b.id} className={b.resolved ? "text-stone-400 line-through" : ""}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium">{!b.resolved && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-500" aria-hidden />}{b.title}</span>
                      {editable && <form action={toggleBlocker}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={b.id} /><button className="text-xs text-brand-700 no-underline">{b.resolved ? "Reopen" : "Resolve"}</button></form>}
                    </div>
                    {b.detail && <p className="mt-0.5 text-xs text-stone-500">{b.detail}</p>}
                  </li>
                ))}
              </ul>
            )}
            {editable && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-brand-700">+ Flag a blocker</summary>
                <form action={addBlocker} className="mt-2 space-y-2">
                  <input type="hidden" name="slug" value={slug} /><input type="hidden" name="objectiveId" value={id} />
                  <input name="title" className="input" placeholder="What's in the way?" required />
                  <textarea name="detail" rows={2} className="input" placeholder="Details or what would unblock it (optional)" />
                  <Submit variant="secondary">Add blocker</Submit>
                </form>
              </details>
            )}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Dependencies</h2>
            {raw.dependsOn.length === 0 && raw.requiredBy.length === 0 && <p className="muted">No dependencies on other objectives.</p>}
            {raw.dependsOn.length > 0 && (
              <div className="mb-3">
                <div className="label">Needs first</div>
                <ul className="space-y-2 text-sm">
                  {raw.dependsOn.map((d) => (
                    <li key={d.id}>
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/${slug}/objectives/${d.dependsOn.id}`} className="link">{d.dependsOn.title}</Link>
                        {editable && <form action={removeDependency}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={d.id} /><input type="hidden" name="objectiveId" value={id} /><button className="text-xs text-stone-400" aria-label="Remove dependency">✕</button></form>}
                      </div>
                      {d.note && <p className="text-xs text-stone-500">{d.note}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {raw.requiredBy.length > 0 && (
              <div className="mb-3">
                <div className="label">Others waiting on this</div>
                <ul className="space-y-2 text-sm">
                  {raw.requiredBy.map((d) => (
                    <li key={d.id}><Link href={`/${slug}/objectives/${d.objective.id}`} className="link">{d.objective.title}</Link>{d.note && <p className="text-xs text-stone-500">{d.note}</p>}</li>
                  ))}
                </ul>
              </div>
            )}
            {editable && (
              <details>
                <summary className="cursor-pointer text-sm text-brand-700">+ Add a dependency</summary>
                <form action={addDependency} className="mt-2 space-y-2">
                  <input type="hidden" name="slug" value={slug} /><input type="hidden" name="objectiveId" value={id} />
                  <select name="dependsOnId" className="input" required defaultValue="">
                    <option value="" disabled>This objective needs…</option>
                    {opts.objectives.filter((x) => x.id !== id).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                  </select>
                  <input name="note" className="input" placeholder="Why (optional)" />
                  <Submit variant="secondary">Add dependency</Submit>
                </form>
              </details>
            )}
          </section>
          {o.grants.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 font-semibold">Funded by</h2>
              <ul className="space-y-2 text-sm">
                {o.grants.map((g) => (
                  <li key={g.id}><Link href={`/${slug}/grants/${g.id}`} className="link">{g.title}</Link><div className="text-xs text-stone-500">{g.funder.name} · {money(g.amount)} · {g.status.toLowerCase()}</div></li>
                ))}
              </ul>
            </section>
          )}
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Check-in history</h2>
            {checkins.length === 0 ? <p className="muted">No check-ins yet.</p> : (
              <ul className="space-y-2 text-sm">
                {checkins.slice(-8).reverse().map((c) => {
                  const kr = o.keyResults.find((k) => k.id === c.keyResultId);
                  return <li key={c.id}><span className="font-medium">{num(c.value, kr?.unit)}</span> <span className="text-stone-500">on {kr?.title}</span><div className="text-xs text-stone-400">{name(c.userId)} · {date(c.createdAt)} · confidence {c.confidence}/5</div></li>;
                })}
              </ul>
            )}
          </section>
          <Comments slug={slug} orgId={org.id} entityType="objective" entityId={id} back={back} canComment={can(role, "comment")} />
        </div>
      </div>
    </>
  );
}
