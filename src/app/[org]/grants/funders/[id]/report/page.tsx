import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext } from "@/lib/tenancy";
import { listObjectives } from "@/lib/queries";
import { metricValue } from "@/lib/metrics";
import { krProgress } from "@/lib/progress";
import { date, money, num, pct } from "@/lib/format";
import { ProgressBar, HealthBadge } from "@/components/ui";
import { PrintButton } from "@/components/print";
import { Logo } from "@/components/logo";

export const metadata = { title: "Funder impact report" };

export default async function FunderReport({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org: slug, id } = await params;
  const { org } = await getOrgContext(slug);
  const f = await db.funder.findFirst({
    where: { id, orgId: org.id },
    include: {
      grants: {
        where: { status: { in: ["AWARDED", "CLOSED"] } },
        include: { program: { include: { metrics: { include: { entries: true } } } }, deliverables: { orderBy: { dueDate: "asc" } } },
        orderBy: { startDate: "desc" },
      },
    },
  });
  if (!f) notFound();
  const objectiveIds = f.grants.map((g) => g.objectiveId).filter((x): x is string => !!x);
  const objectives = objectiveIds.length ? await listObjectives(org.id, { id: { in: objectiveIds } }) : [];
  const total = f.grants.reduce((s, g) => s + g.amount, 0);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <Link href={`/${slug}/grants/funders/${id}`} className="link text-sm">Back to {f.name}</Link>
        <PrintButton />
      </div>
      <article className="card space-y-8 p-10 print:border-0 print:shadow-none">
        <header className="border-b border-stone-200 pb-6">
          <div className="flex items-center gap-2 text-sm text-stone-500"><Logo className="h-5 w-5" /> {org.name}</div>
          <h1 className="mt-3 text-3xl font-semibold">Impact report for {f.name}</h1>
          <p className="mt-1 text-stone-500">Prepared {date(new Date())} · {f.grants.length} grants totaling {money(total)}</p>
          {org.mission && <p className="mt-4 italic text-stone-700">&ldquo;{org.mission}&rdquo;</p>}
        </header>

        {f.grants.length === 0 && <p className="muted">There are no awarded grants from this funder yet.</p>}

        {f.grants.map((g) => (
          <section key={g.id} className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold">{g.title}</h2>
              <p className="text-sm text-stone-500">{money(g.amount)} · {date(g.startDate)} – {date(g.endDate)}{g.program && ` · ${g.program.name}`}</p>
            </div>
            {g.program?.outcomes && <p className="text-sm text-stone-700"><span className="font-medium">Intended outcomes: </span>{g.program.outcomes}</p>}
            {g.program && g.program.metrics.length > 0 && (
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="py-1">Result</th><th className="py-1">Type</th><th className="py-1 text-right">Achieved</th><th className="py-1 text-right">Target</th></tr></thead>
                <tbody className="divide-y divide-stone-100">
                  {g.program.metrics.map((m) => (
                    <tr key={m.id}><td className="py-2">{m.name}</td><td className="py-2 text-stone-500">{m.kind.toLowerCase()}</td><td className="py-2 text-right font-medium">{num(metricValue(m), m.unit)}</td><td className="py-2 text-right text-stone-500">{m.target != null ? num(m.target, m.unit) : "—"}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            {g.deliverables.length > 0 && (
              <p className="text-sm text-stone-600">Deliverables: {g.deliverables.filter((d) => d.completedAt).length} of {g.deliverables.length} complete.</p>
            )}
          </section>
        ))}

        {objectives.length > 0 && (
          <section>
            <h2 className="mb-3 text-xl font-semibold">Strategic goals this funding advances</h2>
            <div className="space-y-4">
              {objectives.map((o) => (
                <div key={o.id}>
                  <div className="flex items-center justify-between"><span className="font-medium">{o.title}</span><HealthBadge health={o.health} /></div>
                  <div className="mt-1 flex items-center gap-2"><ProgressBar value={o.progress} health={o.health} /><span className="text-xs">{pct(o.progress)}</span></div>
                  <ul className="mt-2 space-y-1 text-sm text-stone-600">
                    {o.keyResults.map((k) => <li key={k.id}>• {k.title}: {num(k.currentValue, k.unit)} of {num(k.targetValue, k.unit)} ({pct(krProgress(k))})</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}
        <footer className="border-t border-stone-200 pt-4 text-xs text-stone-400">Thank you for your partnership. Generated with Tributary.</footer>
      </article>
    </div>
  );
}
