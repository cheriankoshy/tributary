import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { formOptions } from "@/lib/options";
import { members } from "@/lib/queries";
import { PageHeader, Drawer, Field, ProgressBar, Sparkline } from "@/components/ui";
import { Submit } from "@/components/submit";
import { Comments } from "@/components/comments";
import { TaskList } from "@/components/tasks";
import { ProgramFields } from "../fields";
import { addEntry, addMetric, deleteMetric, deleteProgram, linkMetricToKr, updateProgram } from "../../_actions/programs";
import { createTask } from "../../_actions/work";
import { metricValue, metricSeries } from "@/lib/metrics";
import { date, money, num, toDateInput } from "@/lib/format";

const KIND_STYLE = { OUTPUT: "bg-sky-100 text-sky-800", OUTCOME: "bg-brand-100 text-brand-800", IMPACT: "bg-violet-100 text-violet-800" };

export default async function ProgramPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org: slug, id } = await params;
  const { org, role } = await getOrgContext(slug);
  const p = await db.program.findFirst({
    where: { id, orgId: org.id },
    include: { team: true, pillar: true, metrics: { include: { entries: { orderBy: { date: "desc" } }, keyResult: { include: { objective: true } } }, orderBy: { kind: "asc" } }, grants: { include: { funder: true } } },
  });
  if (!p) notFound();
  const [opts, krs, tasks, people] = await Promise.all([
    formOptions(org.id),
    db.keyResult.findMany({ where: { objective: { orgId: org.id } }, include: { objective: { select: { title: true } } }, orderBy: { objective: { title: "asc" } } }),
    db.task.findMany({ where: { orgId: org.id, programId: id }, orderBy: [{ status: "asc" }, { dueDate: "asc" }] }),
    members(org.id),
  ]);
  const editable = can(role, "edit");
  const back = `/${slug}/programs/${id}`;
  const model = [
    ["Inputs", p.inputs], ["Activities", p.activities], ["Outputs", p.outputs], ["Outcomes", p.outcomes], ["Impact", p.impact],
  ] as const;

  return (
    <>
      <div className="mb-2 text-sm"><Link href={`/${slug}/programs`} className="link">Programs</Link></div>
      <PageHeader
        title={p.name}
        sub={p.description ?? undefined}
        actions={editable && (
          <>
            <Drawer label="Edit program" primary={false}>
              <form action={updateProgram}>
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                <ProgramFields teams={opts.teams} pillars={opts.pillars} v={p} />
                <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="active" value="1" defaultChecked={p.active} /> Active</label>
                <input type="hidden" name="active" value="0" />
                <div className="mt-4"><Submit>Save</Submit></div>
              </form>
              <form action={deleteProgram} className="mt-4 border-t border-stone-200 pt-4">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                <Submit variant="danger">Delete program</Submit>
              </form>
            </Drawer>
            <Drawer label="Add metric">
              <form action={addMetric} className="space-y-3">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="programId" value={id} />
                <Field label="Metric"><input name="name" className="input" placeholder="Students reading at grade level" required /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Type">
                    <select name="kind" className="input" defaultValue="OUTPUT"><option value="OUTPUT">Output (activity count)</option><option value="OUTCOME">Outcome (change)</option><option value="IMPACT">Impact (long-term)</option></select>
                  </Field>
                  <Field label="How entries combine">
                    <select name="cumulative" className="input" defaultValue="1"><option value="1">Add up (running total)</option><option value="0">Latest value (rate, score)</option></select>
                  </Field>
                  <Field label="Target"><input name="target" className="input" inputMode="decimal" /></Field>
                  <Field label="Unit"><input name="unit" className="input" placeholder="people, %, hours" /></Field>
                </div>
                <Submit>Add metric</Submit>
              </form>
            </Drawer>
          </>
        )}
      />

      <div className="mb-6 grid gap-3 text-sm md:grid-cols-4">
        <div className="card p-4"><div className="label">Team</div>{p.team?.name ?? "—"}</div>
        <div className="card p-4"><div className="label">Strategic priority</div>{p.pillar?.name ?? "—"}</div>
        <div className="card p-4"><div className="label">Annual budget</div>{money(p.budget)}</div>
        <div className="card p-4"><div className="label">Grant funding (awarded)</div>{money(p.grants.filter((g) => g.status === "AWARDED").reduce((s, g) => s + g.amount, 0))}</div>
      </div>

      <section className="mb-6">
        <h2 className="mb-3 font-semibold">Logic model</h2>
        <div className="grid gap-2 md:grid-cols-5">
          {model.map(([label, text], i) => (
            <div key={label} className="card relative p-4">
              <div className="label">{i + 1}. {label}</div>
              <p className="whitespace-pre-wrap text-sm text-stone-700">{text || <span className="text-stone-400">Not defined</span>}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-4 lg:col-span-2">
          <h2 className="font-semibold">Metrics</h2>
          {p.metrics.length === 0 && <p className="muted">Add output and outcome metrics to track this program&apos;s results.</p>}
          {p.metrics.map((m) => {
            const value = metricValue(m);
            return (
              <div key={m.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className={`badge ${KIND_STYLE[m.kind]}`}>{m.kind.toLowerCase()}</span>
                    <h3 className="mt-1 font-medium">{m.name}</h3>
                    <div className="text-2xl font-semibold">{num(value, m.unit)}{m.target != null && <span className="text-sm font-normal text-stone-500"> of {num(m.target, m.unit)} target</span>}</div>
                    <div className="text-xs text-stone-500">{m.cumulative ? "Running total of entries" : "Latest recorded value"}</div>
                  </div>
                  <Sparkline values={metricSeries(m)} width={180} height={48} />
                </div>
                {m.target != null && m.target > 0 && <div className="mt-3"><ProgressBar value={value / m.target} /></div>}
                {m.keyResult && (
                  <p className="mt-2 text-xs text-stone-500">Feeds key result <Link className="link" href={`/${slug}/objectives/${m.keyResult.objectiveId}`}>{m.keyResult.title}</Link> ({m.keyResult.objective.title})</p>
                )}
                {editable && (
                  <div className="mt-4 space-y-2">
                    <form action={addEntry} className="flex flex-wrap gap-2">
                      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="metricId" value={m.id} />
                      <input name="value" className="input w-28" placeholder="Value" inputMode="decimal" required aria-label="Value" />
                      <input type="date" name="date" className="input w-40" defaultValue={toDateInput(new Date())} aria-label="Date" />
                      <input name="note" className="input flex-1" placeholder="Note (optional)" aria-label="Note" />
                      <Submit variant="secondary">Record</Submit>
                    </form>
                    <form action={linkMetricToKr} className="flex flex-wrap items-center gap-2 text-sm">
                      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="metricId" value={m.id} />
                      <span className="text-xs text-stone-500">Feed a key result:</span>
                      <select name="keyResultId" className="input w-auto max-w-xs py-1 text-xs" defaultValue={m.keyResult?.id ?? ""}>
                        <option value="">Not linked</option>
                        {krs.map((k) => <option key={k.id} value={k.id}>{k.objective.title} → {k.title}</option>)}
                      </select>
                      <Submit variant="ghost">Link</Submit>
                    </form>
                  </div>
                )}
                {m.entries.length > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-xs text-stone-500">{m.entries.length} entries</summary>
                    <ul className="mt-2 divide-y divide-stone-100">
                      {m.entries.slice(0, 20).map((e) => <li key={e.id} className="flex justify-between py-1.5"><span>{date(e.date)}{e.note && <span className="text-stone-500"> · {e.note}</span>}</span><span className="font-medium">{num(e.value, m.unit)}</span></li>)}
                    </ul>
                  </details>
                )}
                {editable && (
                  <form action={deleteMetric} className="mt-2 text-right">
                    <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={m.id} />
                    <button className="text-xs text-stone-400 hover:text-red-600">Delete metric</button>
                  </form>
                )}
              </div>
            );
          })}
        </section>
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Grants supporting this program</h2>
            {p.grants.length === 0 ? <p className="muted">None linked yet.</p> : (
              <ul className="space-y-2 text-sm">{p.grants.map((g) => <li key={g.id}><Link className="link" href={`/${slug}/grants/${g.id}`}>{g.title}</Link><div className="text-xs text-stone-500">{g.funder.name} · {money(g.amount)} · {g.status.toLowerCase()}</div></li>)}</ul>
            )}
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Program tasks</h2>
            <TaskList tasks={tasks} slug={slug} people={people} editable={editable} />
            {editable && (
              <form action={createTask} className="mt-3 flex gap-2">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="programId" value={id} /><input type="hidden" name="teamId" value={p.teamId ?? ""} /><input type="hidden" name="back" value={back} />
                <input name="title" className="input" placeholder="Add a task" required />
                <Submit variant="secondary">Add</Submit>
              </form>
            )}
          </section>
          <Comments slug={slug} orgId={org.id} entityType="program" entityId={id} back={back} canComment={can(role, "comment")} />
        </div>
      </div>
    </>
  );
}
