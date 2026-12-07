import { getOrgContext, can } from "@/lib/tenancy";
import { listObjectives, healthSummary, type ObjectiveRow } from "@/lib/queries";
import { formOptions } from "@/lib/options";
import { PageHeader, Drawer, Empty, LimitNotice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { ObjectiveCard, ObjectiveFields } from "@/components/objective";
import { createObjective } from "../_actions/objectives";
import { limitFor, formatLimit } from "@/lib/plans";
import Link from "next/link";

export const metadata = { title: "Objectives & OKRs" };

function Tree({ rows, all, slug, depth = 0 }: { rows: ObjectiveRow[]; all: ObjectiveRow[]; slug: string; depth?: number }) {
  return (
    <div className={depth ? "ml-5 mt-3 space-y-3 border-l-2 border-brand-100 pl-4" : "space-y-3"}>
      {rows.map((o) => {
        const kids = all.filter((c) => c.parentId === o.id);
        return (
          <div key={o.id}>
            <ObjectiveCard o={o} slug={slug} />
            {kids.length > 0 && depth < 6 && <Tree rows={kids} all={all} slug={slug} depth={depth + 1} />}
          </div>
        );
      })}
    </div>
  );
}

export default async function Objectives({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ team?: string; limit?: string }> }) {
  const { org: slug } = await params;
  const { team, limit } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  const all = await listObjectives(org.id);
  const opts = await formOptions(org.id);
  const filtered = team ? all.filter((o) => o.teamId === team) : all;
  const roots = team ? filtered : filtered.filter((o) => !o.parentId || !all.some((p) => p.id === o.parentId));
  const sum = healthSummary(all);
  const max = limitFor(org.plan, "objectives");

  return (
    <>
      <PageHeader
        title="Objectives & key results"
        sub="Objectives describe the change you want; key results measure it. Align team objectives under organizational ones to build your cascade."
        actions={can(role, "edit") && (
          <Drawer label="New objective">
            <form action={createObjective}>
              <input type="hidden" name="slug" value={slug} />
              <ObjectiveFields {...opts} withTemplates />
              <div className="mt-4"><Submit>Create objective</Submit></div>
            </form>
          </Drawer>
        )}
      />
      {limit && <div className="mb-4"><LimitNotice what="objectives" limit={max} slug={slug} /></div>}
      <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
        <Link href={`/${slug}/objectives`} className={`badge px-3 py-1 ${!team ? "bg-brand-600 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"}`}>All teams</Link>
        {opts.teams.map((t) => (
          <Link key={t.id} href={`/${slug}/objectives?team=${t.id}`} className={`badge px-3 py-1 ${team === t.id ? "bg-brand-600 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"}`}>{t.name}</Link>
        ))}
        <span className="ml-auto text-xs text-stone-500">
          {sum.on_track} on track · {sum.at_risk} at risk · {sum.off_track} off track · {sum.done} achieved · {all.length}/{formatLimit(max)} used
        </span>
      </div>
      {roots.length === 0 ? (
        <Empty title="No objectives yet">Start from a mission-driven template like &ldquo;Expand program reach&rdquo; or &ldquo;Diversify funding&rdquo;.</Empty>
      ) : (
        <Tree rows={roots} all={filtered} slug={slug} />
      )}
    </>
  );
}
