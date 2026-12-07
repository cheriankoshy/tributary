import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { listObjectives } from "@/lib/queries";
import { formOptions } from "@/lib/options";
import { PageHeader, Drawer, Field, Ring, ProgressBar } from "@/components/ui";
import { Submit } from "@/components/submit";
import { ObjectiveCard, ObjectiveFields } from "@/components/objective";
import { Comments } from "@/components/comments";
import { addPillar, updateStrategy, deletePillar, deleteStrategy } from "../../_actions/strategy";
import { createObjective } from "../../_actions/objectives";
import { date, toDateInput } from "@/lib/format";

export default async function StrategyMap({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org: slug, id } = await params;
  const { org, role } = await getOrgContext(slug);
  const strategy = await db.strategy.findFirst({ where: { id, orgId: org.id }, include: { pillars: { orderBy: { position: "asc" }, include: { programs: true } } } });
  if (!strategy) notFound();
  const objectives = await listObjectives(org.id, { strategyId: id, parentId: null });
  const opts = await formOptions(org.id);
  const editable = can(role, "edit");
  const overall = objectives.length ? objectives.reduce((s, o) => s + o.progress, 0) / objectives.length : 0;
  const elapsed = Math.max(0, Math.min(1, (Date.now() - strategy.startDate.getTime()) / (strategy.endDate.getTime() - strategy.startDate.getTime())));
  const unassigned = objectives.filter((o) => !o.pillarId);
  const back = `/${slug}/strategy/${id}`;

  return (
    <>
      <div className="mb-2 text-sm"><Link href={`/${slug}/strategy`} className="link">All plans</Link></div>
      <PageHeader
        title={strategy.name}
        sub={strategy.vision ?? undefined}
        actions={editable && (
          <>
            <Drawer label="Edit plan" primary={false}>
              <form action={updateStrategy} className="space-y-3">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                <Field label="Name"><input name="name" className="input" defaultValue={strategy.name} /></Field>
                <Field label="Vision"><textarea name="vision" className="input" rows={3} defaultValue={strategy.vision ?? ""} /></Field>
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Starts"><input type="date" name="startDate" className="input" defaultValue={toDateInput(strategy.startDate)} /></Field>
                  <Field label="Ends"><input type="date" name="endDate" className="input" defaultValue={toDateInput(strategy.endDate)} /></Field>
                  <Field label="Status">
                    <select name="status" className="input" defaultValue={strategy.status}>
                      <option value="DRAFT">Draft</option><option value="ACTIVE">Active</option><option value="ARCHIVED">Archived</option>
                    </select>
                  </Field>
                </div>
                <Submit>Save</Submit>
              </form>
              {can(role, "admin") && (
                <form action={deleteStrategy} className="mt-4 border-t border-stone-200 pt-4">
                  <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                  <Submit variant="danger">Delete plan (objectives are kept)</Submit>
                </form>
              )}
            </Drawer>
            <Drawer label="Add priority" primary={false}>
              <form action={addPillar} className="space-y-3">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="strategyId" value={id} />
                <Field label="Priority"><input name="name" className="input" required /></Field>
                <Field label="Description"><textarea name="description" className="input" rows={2} /></Field>
                <Field label="Color"><input type="color" name="color" defaultValue="#2b978c" className="h-9 w-16 rounded" /></Field>
                <Submit>Add priority</Submit>
              </form>
            </Drawer>
            <Drawer label="Add objective">
              <form action={createObjective}>
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="strategyId" value={id} /><input type="hidden" name="back" value={back} />
                <ObjectiveFields {...opts} pillars={opts.pillars.filter((p) => strategy.pillars.some((sp) => sp.id === p.id))} withTemplates values={{ strategyId: id, dueDate: strategy.endDate }} />
                <div className="mt-4"><Submit>Add objective</Submit></div>
              </form>
            </Drawer>
          </>
        )}
      />

      <div className="card mb-6 flex flex-wrap items-center gap-6 p-5">
        <Ring value={overall} size={72} />
        <div className="min-w-48 flex-1">
          <div className="text-sm font-medium">Plan progress</div>
          <div className="muted">{date(strategy.startDate)} – {date(strategy.endDate)} · {Math.round(elapsed * 100)}% of the plan period has passed</div>
          <div className="mt-2 max-w-md"><ProgressBar value={elapsed} className="h-1.5 opacity-50" /></div>
        </div>
        <div className="text-sm text-stone-600">{objectives.length} top-level objectives</div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {strategy.pillars.map((p) => {
          const os = objectives.filter((o) => o.pillarId === p.id);
          const prog = os.length ? os.reduce((s, o) => s + o.progress, 0) / os.length : 0;
          return (
            <section key={p.id} className="flex flex-col gap-3">
              <div className="rounded-xl p-4 text-white" style={{ backgroundColor: p.color }}>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{p.name}</h2>
                  <span className="text-sm font-semibold opacity-90">{Math.round(prog * 100)}%</span>
                </div>
                {p.description && <p className="mt-1 text-sm opacity-90">{p.description}</p>}
                {p.programs.length > 0 && <p className="mt-2 text-xs opacity-90">Programs: {p.programs.map((pr) => pr.name).join(", ")}</p>}
              </div>
              {os.map((o) => <ObjectiveCard key={o.id} o={o} slug={slug} />)}
              {os.length === 0 && <p className="px-1 text-sm text-stone-400">No objectives under this priority yet.</p>}
              {editable && (
                <form action={deletePillar} className="px-1">
                  <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={p.id} />
                  <button className="text-xs text-stone-400 hover:text-red-600">Remove priority</button>
                </form>
              )}
            </section>
          );
        })}
      </div>

      {unassigned.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 font-semibold">Not linked to a priority</h2>
          <div className="grid gap-3 md:grid-cols-2">{unassigned.map((o) => <ObjectiveCard key={o.id} o={o} slug={slug} />)}</div>
        </section>
      )}

      <div className="mt-8">
        <Comments slug={slug} orgId={org.id} entityType="strategy" entityId={id} back={back} canComment={can(role, "comment")} title="Plan discussion & annotations" />
      </div>
    </>
  );
}
