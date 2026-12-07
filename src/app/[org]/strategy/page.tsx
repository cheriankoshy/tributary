import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PageHeader, Empty, Drawer, Field, LimitNotice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createStrategy } from "../_actions/strategy";
import { date, toDateInput } from "@/lib/format";
import { limitFor } from "@/lib/plans";

export const metadata = { title: "Strategy" };

export default async function StrategyList({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ limit?: string }> }) {
  const { org: slug } = await params;
  const { limit } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  const strategies = await db.strategy.findMany({ where: { orgId: org.id }, include: { pillars: true, _count: { select: { objectives: true } } }, orderBy: [{ status: "asc" }, { startDate: "desc" }] });
  if (strategies.length === 1 && !limit) {
    // Most orgs have one plan; take them straight to it.
    redirect(`/${slug}/strategy/${strategies[0].id}`);
  }
  const now = new Date();
  return (
    <>
      <PageHeader
        title="Strategic plans"
        sub="Your plan's priorities are the top of the cascade. Objectives, programs and grants all connect back to them."
        actions={can(role, "edit") && (
          <Drawer label="New plan">
            <form action={createStrategy} className="space-y-3">
              <input type="hidden" name="slug" value={slug} />
              <Field label="Plan name"><input name="name" className="input" placeholder="2026–2029 Strategic Plan" required /></Field>
              <Field label="Vision"><textarea name="vision" className="input" rows={2} placeholder="The world we're working toward" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Starts"><input type="date" name="startDate" className="input" defaultValue={toDateInput(now)} /></Field>
                <Field label="Ends"><input type="date" name="endDate" className="input" defaultValue={toDateInput(new Date(now.getTime() + 3 * 365 * 864e5))} /></Field>
              </div>
              <Field label="Strategic priorities" hint="One per line. You can add more later.">
                <textarea name="pillars" className="input" rows={4} placeholder={"Expand access to services\nDeepen community partnerships\nBuild sustainable funding"} />
              </Field>
              <Submit>Create plan</Submit>
            </form>
          </Drawer>
        )}
      />
      {limit && <div className="mb-4"><LimitNotice what="active plans" limit={limitFor(org.plan, "strategies")} slug={slug} /></div>}
      {strategies.length === 0 ? (
        <Empty title="No strategic plan yet">Create your plan and name 3–5 strategic priorities to get started.</Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {strategies.map((s) => (
            <Link key={s.id} href={`/${slug}/strategy/${s.id}`} className="card p-5 hover:border-brand-300">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{s.name}</h2>
                <span className="badge bg-stone-100 text-stone-600">{s.status.toLowerCase()}</span>
              </div>
              <p className="muted mt-1">{date(s.startDate)} – {date(s.endDate)} · {s.pillars.length} priorities · {s._count.objectives} objectives</p>
              {s.vision && <p className="mt-3 line-clamp-2 text-sm text-stone-600">{s.vision}</p>}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
