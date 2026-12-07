import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { formOptions } from "@/lib/options";
import { listObjectives } from "@/lib/queries";
import { PageHeader, Drawer } from "@/components/ui";
import { ObjectiveCard } from "@/components/objective";
import { Submit } from "@/components/submit";
import { Comments } from "@/components/comments";
import { GrantFields, STATUS_LABEL, STATUS_STYLE } from "../fields";
import { addDeliverable, deleteDeliverable, deleteGrant, setGrantStatus, toggleDeliverable, updateGrant } from "../../_actions/grants";
import { date, money, relative, daysUntil, num } from "@/lib/format";
import { metricValue } from "@/lib/metrics";

export default async function GrantPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org: slug, id } = await params;
  const { org, role } = await getOrgContext(slug);
  const g = await db.grant.findFirst({
    where: { id, orgId: org.id },
    include: { funder: true, program: { include: { metrics: { include: { entries: true } } } }, deliverables: { orderBy: { dueDate: "asc" } } },
  });
  if (!g) notFound();
  const [opts, objective] = await Promise.all([
    formOptions(org.id),
    g.objectiveId ? listObjectives(org.id, { id: g.objectiveId }).then((r) => r[0]) : null,
  ]);
  const editable = can(role, "edit");
  const back = `/${slug}/grants/${id}`;
  const flow = ["PROSPECT", "APPLIED", "AWARDED"] as const;

  return (
    <>
      <div className="mb-2 text-sm"><Link href={`/${slug}/grants`} className="link">Grants</Link> / <Link href={`/${slug}/grants/funders/${g.funderId}`} className="link">{g.funder.name}</Link></div>
      <PageHeader
        title={g.title}
        sub={<><span className={`badge ${STATUS_STYLE[g.status]}`}>{STATUS_LABEL[g.status]}</span> <span className="ml-2 text-lg font-semibold text-stone-800">{money(g.amount)}</span></>}
        actions={editable && (
          <>
            {g.status !== "AWARDED" && g.status !== "DECLINED" && g.status !== "CLOSED" && (
              <form action={setGrantStatus}>
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                <input type="hidden" name="status" value={flow[flow.indexOf(g.status as (typeof flow)[number]) + 1]} />
                <Submit>Mark {STATUS_LABEL[flow[flow.indexOf(g.status as (typeof flow)[number]) + 1]].toLowerCase()}</Submit>
              </form>
            )}
            {g.status === "APPLIED" && (
              <form action={setGrantStatus}>
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="DECLINED" />
                <Submit variant="secondary">Mark declined</Submit>
              </form>
            )}
            <Drawer label="Edit" primary={false}>
              <form action={updateGrant}>
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                <GrantFields funders={opts.funders} programs={opts.programs} objectives={opts.objectives} v={g} />
                <div className="mt-4"><Submit>Save</Submit></div>
              </form>
              <form action={deleteGrant} className="mt-4 border-t border-stone-200 pt-4">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                <Submit variant="danger">Delete grant</Submit>
              </form>
            </Drawer>
          </>
        )}
      />

      <div className="mb-6 grid gap-3 text-sm md:grid-cols-4">
        <div className="card p-4"><div className="label">Application due</div>{date(g.applicationDue)}</div>
        <div className="card p-4"><div className="label">Grant period</div>{date(g.startDate)} – {date(g.endDate)}</div>
        <div className="card p-4"><div className="label">Funds program</div>{g.program ? <Link className="link" href={`/${slug}/programs/${g.program.id}`}>{g.program.name}</Link> : "General operating"}</div>
        <div className="card p-4"><div className="label">Funder contact</div>{g.funder.contactName ?? "—"}{g.funder.email && <div className="text-xs text-stone-500">{g.funder.email}</div>}</div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Deliverables & reports</h2>
            {g.deliverables.length === 0 && <p className="muted">Add each report and milestone the funder requires so nothing slips.</p>}
            <ul className="divide-y divide-stone-100">
              {g.deliverables.map((d) => {
                const late = !d.completedAt && daysUntil(d.dueDate) < 0;
                return (
                  <li key={d.id} className="flex items-center gap-3 py-2.5 text-sm">
                    {editable ? (
                      <form action={toggleDeliverable}>
                        <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={d.id} />
                        <button className={`h-5 w-5 rounded border ${d.completedAt ? "border-brand-600 bg-brand-600 text-white" : "border-stone-300"}`} aria-label="Toggle complete">{d.completedAt ? "✓" : ""}</button>
                      </form>
                    ) : <span>{d.completedAt ? "✓" : "○"}</span>}
                    <span className={`flex-1 ${d.completedAt ? "text-stone-400 line-through" : ""}`}>{d.title}</span>
                    <span className={`text-xs ${late ? "font-semibold text-red-600" : "text-stone-500"}`}>{d.completedAt ? `done ${date(d.completedAt)}` : `${date(d.dueDate)} · ${relative(d.dueDate)}`}</span>
                    {editable && (
                      <form action={deleteDeliverable}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={d.id} /><button className="text-xs text-stone-300 hover:text-red-600" aria-label="Delete">✕</button></form>
                    )}
                  </li>
                );
              })}
            </ul>
            {editable && (
              <form action={addDeliverable} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="grantId" value={id} />
                <input name="title" className="input flex-1" placeholder="Interim narrative report" required />
                <input type="date" name="dueDate" className="input w-40" required aria-label="Due date" />
                <Submit variant="secondary">Add</Submit>
              </form>
            )}
          </section>

          {g.requirements && (
            <section className="card p-5"><h2 className="mb-2 font-semibold">Funder requirements</h2><p className="whitespace-pre-wrap text-sm text-stone-700">{g.requirements}</p></section>
          )}

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Goal alignment</h2>
            {objective ? <ObjectiveCard o={objective} slug={slug} /> : <p className="muted">Link this grant to an objective so you can show the funder what it moved.</p>}
            {g.program && g.program.metrics.length > 0 && (
              <div className="mt-4">
                <div className="label">Program results to date</div>
                <ul className="mt-1 grid gap-2 sm:grid-cols-2">
                  {g.program.metrics.map((m) => <li key={m.id} className="rounded-lg bg-stone-50 p-3 text-sm"><div className="text-xs text-stone-500">{m.name}</div><div className="font-semibold">{num(metricValue(m), m.unit)}{m.target != null && <span className="font-normal text-stone-500"> / {num(m.target, m.unit)}</span>}</div></li>)}
                </ul>
              </div>
            )}
            <Link href={`/${slug}/grants/funders/${g.funderId}/report`} className="btn-secondary mt-4">Generate funder report</Link>
          </section>
        </div>
        <Comments slug={slug} orgId={org.id} entityType="grant" entityId={id} back={back} canComment={can(role, "comment")} />
      </div>
    </>
  );
}
