import Link from "next/link";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PageHeader, Empty } from "@/components/ui";
import { money } from "@/lib/format";
import { yearComparison, type Analysis } from "@/lib/donors/analyze";
import { Submit } from "@/components/submit";
import { loadSampleDataset } from "../_actions/donors";

export const metadata = { title: "Development" };

export default async function Development({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { org, role } = await getOrgContext(slug);
  const plans = await db.devPlan.findMany({ where: { orgId: org.id }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true, status: true, updatedAt: true, generatedBy: true, job: true, approvedAt: true } });
  const datasets = await db.donorDataset.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, status: true, createdAt: true, giftCount: true, analysis: true } });
  return (
    <>
      <PageHeader
        title="Development"
        sub="Understand your individual giving with a Fundraising Effectiveness Project analysis of your donor file, then turn it into a development plan."
        actions={can(role, "edit") && (
          <>
            {datasets.length > 0 && !datasets.some((d) => d.name.startsWith("Sample donor file")) && (
              <form action={loadSampleDataset}><input type="hidden" name="slug" value={slug} /><button type="submit" className="btn-secondary">Try sample data</button></form>
            )}
            {datasets.some((d) => d.status === "ready") && <Link href={`/${slug}/development/scorecard`} className="btn-secondary">Scorecard</Link>}
            <Link href={`/${slug}/development/donors/new`} className="btn-primary">Analyze a donor file</Link>
          </>
        )}
      />
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Donor file analyses</h2>
      {datasets.length === 0 ? (
        <Empty title="No donor files analyzed yet">
          Upload a CSV or Excel export of your gifts (donor ID, amount and date) to see retention, growth in giving, lifetime value and forecasts.
          {can(role, "edit") && (
            <form action={loadSampleDataset} className="mt-4">
              <input type="hidden" name="slug" value={slug} />
              <Submit>Explore with sample data first</Submit>
            </form>
          )}
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {datasets.map((d) => {
            const a = d.analysis as unknown as Analysis | null;
            const latest = a ? yearComparison(a) : undefined;
            const ys = a?.yearStats.at(-1);
            return (
              <Link key={d.id} href={`/${slug}/development/donors/${d.id}`} className="card p-5 hover:border-brand-300">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{d.name}</div>
                    <div className="text-xs text-stone-500">{a ? `${a.firstYear}–${a.lastYear} · ${d.giftCount.toLocaleString()} gifts` : d.status === "error" ? "Analysis failed" : "Upload not finished"} · {d.createdAt.toLocaleDateString("en-US", { dateStyle: "medium" })}</div>
                  </div>
                </div>
                {ys && (
                  <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                    <div><div className="text-xs uppercase text-stone-500">Donors {ys.year}</div><div className="font-semibold">{ys.donors.toLocaleString()}</div></div>
                    <div><div className="text-xs uppercase text-stone-500">Dollars</div><div className="font-semibold">{money(ys.dollars)}</div></div>
                    <div><div className="text-xs uppercase text-stone-500">Retention</div><div className="font-semibold">{latest ? `${Math.round(latest.retention.overall * 100)}%` : "—"}</div></div>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-stone-500">Development plan</h2>
      {plans.length > 0 && (
        <div className="mb-4 grid gap-4 md:grid-cols-2">
          {plans.map((p) => (
            <Link key={p.id} href={`/${slug}/development/plans/${p.id}`} className="card p-5 hover:border-brand-300">
              <div className="font-semibold">{p.name}</div>
              <div className="text-xs text-stone-500">{p.job ? "AI is working on it" : p.approvedAt ? "Approved, OKRs built" : p.status === "ready" ? (p.generatedBy === "ai" ? "Drafted with AI" : "Drafted from the playbook") : p.status === "followups" ? "Waiting for your answers" : "Draft in progress"} · updated {p.updatedAt.toLocaleDateString("en-US", { dateStyle: "medium" })}</div>
            </Link>
          ))}
        </div>
      )}
      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="max-w-2xl">
          <div className="font-semibold">{plans.length ? "Start another development plan" : "Build your development plan"}</div>
          <p className="muted mt-1">Answer a guided interview or upload last year&apos;s plan. Tributary drafts a plan across individual giving, major gifts, foundations, corporate support, events and planned giving, with targets and KPIs from your donor file analysis.{org.plan === "FREE" && " Included in Growth and Impact."}</p>
        </div>
        {can(role, "edit") && <Link href={`/${slug}/development/plans/new`} className="btn-primary">{org.plan === "FREE" ? "Learn more" : "Start a plan"}</Link>}
      </div>
    </>
  );
}
