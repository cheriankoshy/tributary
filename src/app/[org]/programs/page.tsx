import Link from "next/link";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { formOptions } from "@/lib/options";
import { PageHeader, Drawer, Empty, LimitNotice, ProgressBar, Sparkline } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createProgram } from "../_actions/programs";
import { ProgramFields } from "./fields";
import { metricValue, metricSeries } from "@/lib/metrics";
import { money, num, pct } from "@/lib/format";
import { limitFor } from "@/lib/plans";

export const metadata = { title: "Programs & impact" };

export default async function Programs({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ limit?: string }> }) {
  const { org: slug } = await params;
  const { limit } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  const [programs, opts] = await Promise.all([
    db.program.findMany({
      where: { orgId: org.id },
      include: { team: true, pillar: true, metrics: { include: { entries: true } }, grants: { where: { status: "AWARDED" } } },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    formOptions(org.id),
  ]);
  return (
    <>
      <PageHeader
        title="Programs & impact"
        sub="Track each program's outputs, outcomes and impact, and connect them to your strategic objectives."
        actions={can(role, "edit") && (
          <Drawer label="New program">
            <form action={createProgram}>
              <input type="hidden" name="slug" value={slug} />
              <ProgramFields teams={opts.teams} pillars={opts.pillars} />
              <div className="mt-4"><Submit>Create program</Submit></div>
            </form>
          </Drawer>
        )}
      />
      {limit && <div className="mb-4"><LimitNotice what="programs" limit={limitFor(org.plan, "programs")} slug={slug} /></div>}
      {programs.length === 0 ? <Empty title="No programs yet">Add your first program and define what success looks like.</Empty> : (
        <div className="grid gap-4 md:grid-cols-2">
          {programs.map((p) => {
            const headline = p.metrics.find((m) => m.kind === "OUTCOME") ?? p.metrics[0];
            const funded = p.grants.reduce((s, g) => s + g.amount, 0);
            return (
              <Link key={p.id} href={`/${slug}/programs/${p.id}`} className={`card p-5 hover:border-brand-300 ${p.active ? "" : "opacity-60"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">{p.name}</h2>
                    <div className="mt-0.5 text-xs text-stone-500">
                      {p.team?.name ?? "No team"}{p.pillar && ` · ${p.pillar.name}`}{!p.active && " · inactive"}
                    </div>
                  </div>
                  <div className="text-right text-xs text-stone-500">
                    <div>Budget {money(p.budget)}</div>
                    {funded > 0 && <div className="text-brand-700">{money(funded)} grant-funded</div>}
                  </div>
                </div>
                {headline ? (
                  <div className="mt-4 flex items-end justify-between gap-4">
                    <div className="flex-1">
                      <div className="text-xs uppercase tracking-wide text-stone-500">{headline.kind.toLowerCase()} · {headline.name}</div>
                      <div className="text-xl font-semibold">{num(metricValue(headline), headline.unit)}{headline.target != null && <span className="text-sm font-normal text-stone-500"> / {num(headline.target, headline.unit)}</span>}</div>
                      {headline.target != null && headline.target > 0 && (
                        <div className="mt-1 flex items-center gap-2"><ProgressBar value={metricValue(headline) / headline.target} /><span className="text-xs text-stone-500">{pct(Math.min(1, metricValue(headline) / headline.target))}</span></div>
                      )}
                    </div>
                    <Sparkline values={metricSeries(headline)} width={100} height={36} />
                  </div>
                ) : <p className="muted mt-4">No metrics yet.</p>}
                <div className="mt-3 text-xs text-stone-400">{p.metrics.length} metrics tracked</div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
