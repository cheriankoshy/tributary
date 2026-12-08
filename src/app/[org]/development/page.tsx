import Link from "next/link";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PageHeader, Empty } from "@/components/ui";
import { money } from "@/lib/format";
import type { Analysis } from "@/lib/donors/analyze";
import { Submit } from "@/components/submit";
import { loadSampleDataset } from "../_actions/donors";

export const metadata = { title: "Development" };

export default async function Development({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { org, role } = await getOrgContext(slug);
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
            const latest = a?.gig.at(-1);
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
      <div className="card p-5">
        <div className="font-semibold">Guided development plan</div>
        <p className="muted mt-1">Coming next: answer a guided interview or upload last year&apos;s plan, and Tributary will draft a development plan across individual giving, major gifts, foundations, corporate support, events and planned giving, using the results of your donor file analysis.</p>
      </div>
    </>
  );
}
