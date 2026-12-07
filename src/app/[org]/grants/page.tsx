import Link from "next/link";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { formOptions } from "@/lib/options";
import { upcomingDeliverables, upcomingApplications } from "@/lib/queries";
import { PageHeader, Drawer, Empty, LimitNotice, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createGrant } from "../_actions/grants";
import { GrantFields, STATUS_LABEL, STATUS_STYLE } from "./fields";
import { date, money, relative, daysUntil } from "@/lib/format";
import { limitFor } from "@/lib/plans";

export const metadata = { title: "Grants & funders" };

export default async function Grants({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ limit?: string; status?: string; error?: string }> }) {
  const { org: slug } = await params;
  const { limit, status, error } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  const [grants, opts, deliverables, apps] = await Promise.all([
    db.grant.findMany({ where: { orgId: org.id }, include: { funder: true, program: true, deliverables: true }, orderBy: [{ status: "asc" }, { applicationDue: "asc" }] }),
    formOptions(org.id),
    upcomingDeliverables(org.id, 90),
    upcomingApplications(org.id, 90),
  ]);
  const sum = (s: string[]) => grants.filter((g) => s.includes(g.status)).reduce((a, g) => a + g.amount, 0);
  const decided = grants.filter((g) => g.status === "AWARDED" || g.status === "DECLINED" || g.status === "CLOSED");
  const winRate = decided.length ? decided.filter((g) => g.status !== "DECLINED").length / decided.length : null;
  const shown = status ? grants.filter((g) => g.status === status) : grants;

  return (
    <>
      <PageHeader
        title="Grants & funders"
        sub="Your pipeline, award deadlines and report due dates, tied to the programs and goals each grant supports."
        actions={<>
          <Link href={`/${slug}/grants/funders`} className="btn-secondary">Funders ({opts.funders.length})</Link>
          {can(role, "edit") && (
            <Drawer label="New grant">
              <form action={createGrant}>
                <input type="hidden" name="slug" value={slug} />
                <GrantFields funders={opts.funders} programs={opts.programs} objectives={opts.objectives} />
                <div className="mt-4"><Submit>Add grant</Submit></div>
              </form>
            </Drawer>
          )}
        </>}
      />
      {limit && <div className="mb-4"><LimitNotice what="grants" limit={limitFor(org.plan, "grants")} slug={slug} /></div>}
      {error === "funder" && <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">Choose a funder or type a new funder name.</div>}

      <div className="mb-6 grid gap-3 md:grid-cols-4">
        <Stat label="Awarded" value={money(sum(["AWARDED"]))} sub={`${grants.filter((g) => g.status === "AWARDED").length} active awards`} />
        <Stat label="Pending decisions" value={money(sum(["APPLIED"]))} sub={`${grants.filter((g) => g.status === "APPLIED").length} applications out`} />
        <Stat label="Pipeline" value={money(sum(["PROSPECT"]))} sub={`${grants.filter((g) => g.status === "PROSPECT").length} prospects`} />
        <Stat label="Win rate" value={winRate == null ? "—" : `${Math.round(winRate * 100)}%`} sub="of decided applications" />
      </div>

      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Reports & deliverables due (90 days)</h2>
          {deliverables.length === 0 ? <p className="muted">Nothing due. Nice.</p> : (
            <ul className="divide-y divide-stone-100 text-sm">
              {deliverables.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                  <div><Link className="link" href={`/${slug}/grants/${d.grantId}`}>{d.title}</Link><div className="text-xs text-stone-500">{d.grant.funder.name} · {d.grant.title}</div></div>
                  <span className={`whitespace-nowrap text-xs ${daysUntil(d.dueDate) < 0 ? "font-semibold text-red-600" : daysUntil(d.dueDate) <= 14 ? "font-semibold text-amber-700" : "text-stone-500"}`}>{date(d.dueDate)} · {relative(d.dueDate)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Applications due (90 days)</h2>
          {apps.length === 0 ? <p className="muted">No application deadlines coming up.</p> : (
            <ul className="divide-y divide-stone-100 text-sm">
              {apps.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-3 py-2">
                  <div><Link className="link" href={`/${slug}/grants/${g.id}`}>{g.title}</Link><div className="text-xs text-stone-500">{g.funder.name} · {money(g.amount)}</div></div>
                  <span className="whitespace-nowrap text-xs text-stone-500">{date(g.applicationDue)} · {relative(g.applicationDue!)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <Link href={`/${slug}/grants`} className={`badge px-3 py-1 ${!status ? "bg-brand-600 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"}`}>All</Link>
        {Object.entries(STATUS_LABEL).map(([k, l]) => (
          <Link key={k} href={`/${slug}/grants?status=${k}`} className={`badge px-3 py-1 ${status === k ? "bg-brand-600 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"}`}>{l}</Link>
        ))}
      </div>
      {shown.length === 0 ? <Empty title="No grants here yet">Add prospects, applications and awards to see your pipeline.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="p-3">Grant</th><th className="p-3">Funder</th><th className="p-3">Program</th><th className="p-3 text-right">Amount</th><th className="p-3">Status</th><th className="p-3">Next date</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {shown.map((g) => {
                const nextDel = g.deliverables.filter((d) => !d.completedAt).sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
                const next = g.status === "PROSPECT" ? g.applicationDue : nextDel?.dueDate ?? g.endDate;
                return (
                  <tr key={g.id} className="hover:bg-stone-50">
                    <td className="p-3"><Link className="font-medium text-stone-900 hover:underline" href={`/${slug}/grants/${g.id}`}>{g.title}</Link></td>
                    <td className="p-3"><Link className="link" href={`/${slug}/grants/funders/${g.funderId}`}>{g.funder.name}</Link></td>
                    <td className="p-3 text-stone-600">{g.program?.name ?? "General"}</td>
                    <td className="p-3 text-right font-medium">{money(g.amount)}</td>
                    <td className="p-3"><span className={`badge ${STATUS_STYLE[g.status]}`}>{STATUS_LABEL[g.status]}</span></td>
                    <td className="whitespace-nowrap p-3 text-stone-600">{date(next)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
