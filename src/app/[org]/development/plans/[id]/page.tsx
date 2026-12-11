import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import clsx from "clsx";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/print";
import { Submit } from "@/components/submit";
import { money } from "@/lib/format";
import { aiEnabled, creditStatus, CREDIT_COST } from "@/lib/ai";
import { PlanSchema } from "@/lib/devplan/types";
import { editPlanOverview, editStrategy, revisePlanWithAi, regeneratePlan, deletePlan, approvePlan, dismissAiError } from "../../../_actions/devplan";
import { JobWatcher } from "@/components/job-watcher";
import { jobState } from "@/lib/devplan/jobs";

export const metadata = { title: "Development plan" };
export const maxDuration = 300;

const ALIGN: Record<string, string> = { supports: "Supports", gap: "Gap", conflict: "Conflict", dependency: "Dependency" };

const ROLE: Record<string, { label: string; cls: string }> = {
  grow: { label: "Grow", cls: "bg-brand-100 text-brand-800" },
  start: { label: "Start", cls: "bg-indigo-100 text-indigo-800" },
  sustain: { label: "Sustain", cls: "bg-stone-100 text-stone-700" },
  reduce: { label: "Reduce reliance", cls: "bg-amber-100 text-amber-800" },
};

function StrategyForm({ slug, id, si, ti, s }: { slug: string; id: string; si: number; ti: number; s?: { title: string; detail: string; owner: string; timing: string; kpis: { name: string; baseline: string; target: string }[] } }) {
  return (
    <form action={editStrategy} className="space-y-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="stream" value={si} />
      <input type="hidden" name="strategy" value={ti} />
      <label className="block"><span className="label">Strategy</span><input name="title" className="input" defaultValue={s?.title} required /></label>
      <label className="block"><span className="label">What we'll do</span><textarea name="detail" rows={3} className="input" defaultValue={s?.detail} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">Owner</span><input name="owner" className="input" defaultValue={s?.owner} /></label>
        <label className="block"><span className="label">Timing</span><input name="timing" className="input" defaultValue={s?.timing} /></label>
      </div>
      <div className="space-y-2">
        <span className="label">KPIs (name, baseline, target)</span>
        {[0, 1, 2].map((k) => (
          <div key={k} className="grid grid-cols-[2fr_1fr_1fr] gap-2">
            <input name={`kpi_name_${k}`} className="input" defaultValue={s?.kpis[k]?.name} placeholder="KPI" aria-label="KPI name" />
            <input name={`kpi_base_${k}`} className="input" defaultValue={s?.kpis[k]?.baseline} placeholder="Baseline" aria-label="Baseline" />
            <input name={`kpi_target_${k}`} className="input" defaultValue={s?.kpis[k]?.target} placeholder="Target" aria-label="Target" />
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Submit>{s ? "Save strategy" : "Add strategy"}</Submit>
        {s && <button type="submit" name="delete" value="1" className="btn-ghost text-red-700">Remove</button>}
      </div>
    </form>
  );
}

export default async function PlanPage({ params, searchParams }: { params: Promise<{ org: string; id: string }>; searchParams: Promise<{ ai?: string }> }) {
  const { org: slug, id } = await params;
  const { ai: aiMsg } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  const p = await db.devPlan.findFirst({ where: { id, orgId: org.id } });
  if (!p) notFound();
  const editable = can(role, "edit");
  const job = jobState(p);
  const running = job && !job.stale;
  const errorNote = p.aiError ?? (job?.stale ? "The AI took too long and stopped. Try again." : null);
  const watcher = running ? <JobWatcher label={job.label} startedAt={p.jobStartedAt?.toISOString() ?? null} /> : null;
  const parsed = p.content ? PlanSchema.safeParse(p.content) : null;
  if (!parsed?.success) {
    if (!running && p.status === "followups" && editable) redirect(`/${slug}/development/plans/${p.id}/followups`);
    return (
      <>
        <PageHeader title="Development plan" />
        {watcher}
        {!running && <div className="card mt-4 p-6">
          {errorNote && <p className="mb-3 text-sm text-amber-800">{errorNote}</p>}
          <p>This plan hasn&apos;t been drafted yet.</p>
          {editable && (
            <div className="mt-4 flex gap-2">
              {p.followups ? <Link href={`/${slug}/development/plans/${p.id}/followups`} className="btn-primary">Answer follow-up questions</Link> : null}
              <form action={regeneratePlan}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={p.id} /><Submit pendingLabel="Starting…">Draft it now</Submit></form>
            </div>
          )}
        </div>}
      </>
    );
  }
  const plan = parsed.data;
  const credits = await creditStatus(org.id, org.plan);
  const ai = aiEnabled();
  const streamTotal = plan.streams.reduce((s, x) => s + x.target, 0);
  const change = plan.goal.baseline ? (plan.goal.target - plan.goal.baseline) / plan.goal.baseline : 0;
  const [strategies, okrs] = await Promise.all([
    db.strategy.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, status: true } }),
    db.objective.findMany({
      where: { orgId: org.id, devPlanId: p.id },
      orderBy: { createdAt: "asc" },
      include: {
        keyResults: { select: { id: true } },
        parent: { select: { id: true, title: true, devPlanId: true } },
        tasks: { select: { id: true } },
        blockers: { where: { resolved: false }, select: { id: true, title: true } },
        dependsOn: { include: { dependsOn: { select: { id: true, title: true, devPlanId: true } } } },
      },
    }),
  ]);
  const alignment = (p.alignment as { kind: string; text: string }[] | null) ?? [];
  const linkedStrategy = strategies.find((x) => x.id === p.strategyId);
  const dataset = p.donorDatasetId ? await db.donorDataset.findFirst({ where: { id: p.donorDatasetId, orgId: org.id }, select: { id: true, name: true } }) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={plan.title}
        sub={<>{p.generatedBy === "ai" ? "Drafted with AI" : "Drafted from your answers and the sector playbook"}{dataset && <> using <Link className="link" href={`/${slug}/development/donors/${dataset.id}`}>{dataset.name}</Link></>}. Last updated {p.updatedAt.toLocaleDateString("en-US", { dateStyle: "medium" })}.</>}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {editable && <Link href={`/${slug}/development/plans/${p.id}/interview`} className="btn-secondary">Edit answers</Link>}
            <PrintButton />
          </div>
        }
      />
      {watcher}
      {(aiMsg || errorNote) && !running && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="whitespace-pre-line">{aiMsg ?? errorNote}</span>
          {editable && p.aiError && <form action={dismissAiError}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={p.id} /><button className="text-xs underline">Dismiss</button></form>}
        </div>
      )}

      <section className="card p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div><div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Last year</div><div className="text-2xl font-semibold">{money(plan.goal.baseline)}</div></div>
          <div><div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Goal</div><div className="text-2xl font-semibold text-brand-700">{money(plan.goal.target)}</div><div className="text-xs text-stone-500">{change >= 0 ? "+" : ""}{Math.round(change * 100)}% · streams add up to {money(streamTotal)}</div></div>
          <div className="text-sm text-stone-600">{plan.goal.rationale}</div>
        </div>
        <p className="mt-5 whitespace-pre-line leading-relaxed">{plan.summary}</p>
        {editable && (
          <details className="mt-4 print:hidden">
            <summary className="cursor-pointer text-sm font-medium text-brand-700">Edit title, summary and goal</summary>
            <form action={editPlanOverview} className="mt-3 space-y-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="id" value={p.id} />
              <label className="block"><span className="label">Title</span><input name="title" className="input" defaultValue={plan.title} /></label>
              <label className="block"><span className="label">Summary</span><textarea name="summary" rows={5} className="input" defaultValue={plan.summary} /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block"><span className="label">Revenue goal</span><input name="target" inputMode="decimal" className="input" defaultValue={plan.goal.target} /></label>
                <label className="block"><span className="label">Why this goal</span><input name="rationale" className="input" defaultValue={plan.goal.rationale} /></label>
              </div>
              <Submit>Save</Submit>
            </form>
          </details>
        )}
      </section>

      <section className="card p-5">
        <h2 className="text-lg font-semibold">Priorities</h2>
        <ol className="mt-3 space-y-3">
          {plan.priorities.map((x, i) => (
            <li key={i} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-semibold text-white">{i + 1}</span><div><div className="font-medium">{x.title}</div><div className="text-sm text-stone-600">{x.why}</div></div></li>
          ))}
        </ol>
      </section>

      <section className="card p-5">
        <h2 className="text-lg font-semibold">Individual giving insights</h2>
        <p className="mt-1 text-sm font-medium text-stone-700">{plan.individualGiving.headline}</p>
        {plan.individualGiving.insights.length > 0 && <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-stone-700">{plan.individualGiving.insights.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      </section>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Strategies by revenue stream</h2>
        <div className="space-y-4">
          {plan.streams.map((st, si) => (
            <section key={si} id={`stream-${si}`} className="card break-inside-avoid p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2"><h3 className="font-semibold">{st.name}</h3><span className={clsx("badge", ROLE[st.role]?.cls)}>{ROLE[st.role]?.label ?? st.role}</span></div>
                <div className="text-sm tabular-nums text-stone-600">{money(st.baseline)} → <span className="font-semibold text-stone-900">{money(st.target)}</span></div>
              </div>
              <div className="mt-4 space-y-4">
                {st.strategies.map((s, ti) => (
                  <div key={ti} className="rounded-lg border border-stone-200 p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2"><div className="font-medium">{s.title}</div><div className="text-xs text-stone-500">{s.owner}{s.timing && ` · ${s.timing}`}</div></div>
                    <p className="mt-1 text-sm text-stone-700">{s.detail}</p>
                    {s.kpis.length > 0 && (
                      <table className="mt-3 w-full text-sm">
                        <thead><tr className="text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-1 pr-3">KPI</th><th className="py-1 pr-3">Baseline</th><th className="py-1">Target</th></tr></thead>
                        <tbody>{s.kpis.map((k, i) => <tr key={i} className="border-t border-stone-100"><td className="py-1 pr-3">{k.name}</td><td className="py-1 pr-3 tabular-nums">{k.baseline}</td><td className="py-1 tabular-nums font-medium">{k.target}</td></tr>)}</tbody>
                      </table>
                    )}
                    {editable && (
                      <details className="mt-3 print:hidden">
                        <summary className="cursor-pointer text-sm text-brand-700">Edit</summary>
                        <div className="mt-3"><StrategyForm slug={slug} id={p.id} si={si} ti={ti} s={s} /></div>
                      </details>
                    )}
                  </div>
                ))}
                {editable && (
                  <details className="print:hidden">
                    <summary className="cursor-pointer text-sm font-medium text-brand-700">+ Add a strategy</summary>
                    <div className="mt-3"><StrategyForm slug={slug} id={p.id} si={si} ti={-1} /></div>
                  </details>
                )}
              </div>
            </section>
          ))}
        </div>
      </div>

      <section className="card break-inside-avoid p-5">
        <h2 className="text-lg font-semibold">Calendar</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {plan.calendar.map((c, i) => (
            <div key={i} className="rounded-lg bg-stone-50 p-3"><div className="font-medium">{c.period}</div><ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-stone-700">{c.actions.map((a, j) => <li key={j}>{a}</li>)}</ul></div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="card p-5"><h2 className="text-lg font-semibold">Staffing</h2><ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-stone-700">{plan.staffing.map((x, i) => <li key={i}>{x}</li>)}</ul></section>
        <section className="card p-5"><h2 className="text-lg font-semibold">Risks</h2><ul className="mt-3 space-y-2 text-sm">{plan.risks.map((r, i) => <li key={i}><span className="font-medium">{r.risk}.</span> <span className="text-stone-700">{r.mitigation}</span></li>)}</ul></section>
      </div>

      <section className="card p-5"><h2 className="text-lg font-semibold">First 90 days</h2><ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-stone-700">{plan.nextSteps.map((x, i) => <li key={i}>{x}</li>)}</ol></section>

      <section id="okrs" className="card p-5 print:break-inside-avoid">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">OKRs from this plan</h2>
            <p className="muted mt-1">
              {p.approvedAt
                ? <>Approved {p.approvedAt.toLocaleDateString("en-US", { dateStyle: "medium" })}{linkedStrategy && <> and connected to <Link className="link" href={`/${slug}/strategy/${linkedStrategy.id}`}>{linkedStrategy.name}</Link></>}.</>
                : "When the plan is ready, approve it to turn each revenue stream into objectives with key results, tasks, dependencies and blockers, connected to the rest of your organization's plan."}
            </p>
          </div>
        </div>
        {okrs.length > 0 && (
          <ul className="mt-4 divide-y divide-stone-100">
            {okrs.map((o) => (
              <li key={o.id} className={clsx("py-3", o.parent?.devPlanId === p.id && "pl-5")}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/${slug}/objectives/${o.id}`} className="font-medium link">{o.title}</Link>
                  <span className="text-xs text-stone-500">{o.keyResults.length} key results · {o.tasks.length} tasks{o.blockers.length > 0 && <span className="ml-1 text-amber-700">· {o.blockers.length} open blocker{o.blockers.length > 1 ? "s" : ""}</span>}</span>
                </div>
                {o.parent && o.parent.devPlanId !== p.id && <div className="mt-0.5 text-xs text-stone-500">Supports <Link className="link" href={`/${slug}/objectives/${o.parent.id}`}>{o.parent.title}</Link></div>}
                {o.dependsOn.length > 0 && (
                  <div className="mt-1 text-xs text-stone-600">Depends on {o.dependsOn.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link className="link" href={`/${slug}/objectives/${d.dependsOn.id}`}>{d.dependsOn.title}</Link>{d.dependsOn.devPlanId !== p.id && <span className="text-stone-400"> (another plan)</span>}</span>)}</div>
                )}
              </li>
            ))}
          </ul>
        )}
        {alignment.length > 0 && (
          <div className="mt-4 rounded-lg bg-stone-50 p-4">
            <h3 className="text-sm font-semibold">How this plan fits the rest of your organization&apos;s plan</h3>
            <ul className="mt-2 space-y-1.5 text-sm">
              {alignment.map((a, i) => (
                <li key={i} className="flex gap-2">
                  <span className={clsx("badge shrink-0", a.kind === "supports" ? "bg-brand-100 text-brand-800" : a.kind === "conflict" ? "bg-red-100 text-red-800" : a.kind === "gap" ? "bg-amber-100 text-amber-800" : "bg-indigo-100 text-indigo-800")}>{ALIGN[a.kind] ?? a.kind}</span>
                  <span className="text-stone-700">{a.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {editable && !running && (
          <form action={approvePlan} className="mt-4 flex flex-wrap items-end gap-3 border-t border-stone-100 pt-4 print:hidden">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="id" value={p.id} />
            <label className="block">
              <span className="label">Connect to</span>
              <select name="strategyId" className="input" defaultValue={p.strategyId ?? strategies.find((x) => x.status === "ACTIVE")?.id ?? (strategies[0]?.id ?? "new")}>
                {strategies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                <option value="new">Create a new organizational plan</option>
                <option value="">Don&apos;t connect to a strategic plan</option>
              </select>
            </label>
            <Submit pendingLabel="Starting…">{p.approvedAt ? "Rebuild OKRs" : "Approve plan and build OKRs"}</Submit>
            <span className="text-xs text-stone-500">{p.approvedAt ? "Replaces the objectives this plan created, including their check-ins." : ai ? `Uses ${CREDIT_COST.buildOkrs} AI credits.` : ""}</span>
          </form>
        )}
      </section>

      {editable && (
        <section className="card p-5 print:hidden">
          <h2 className="text-lg font-semibold">Revise with AI</h2>
          {ai ? (
            <form action={revisePlanWithAi} className="mt-3 space-y-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="id" value={p.id} />
              <textarea name="instruction" rows={3} className="input" placeholder="For example: we're hiring a major gifts officer in Q2, adjust the major gifts strategies and staffing" required />
              <div className="flex items-center gap-3"><Submit pendingLabel="Starting…">{running ? "Working…" : "Revise plan"}</Submit><span className="text-xs text-stone-500">Uses {CREDIT_COST.revise} AI credits · {credits.remaining} of {credits.limit} left this month</span></div>
            </form>
          ) : (
            <p className="muted mt-2">AI revisions turn on once an AI API key (Anthropic or OpenAI) is added to this workspace. You can edit any strategy by hand above.</p>
          )}
          <div className="mt-5 flex flex-wrap gap-3 border-t border-stone-100 pt-4">
            <form action={regeneratePlan}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={p.id} /><Submit variant="secondary" pendingLabel="Starting…">Regenerate from my answers</Submit></form>
            <form action={deletePlan}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={p.id} /><button type="submit" className="btn-ghost text-red-700">Delete plan</button></form>
          </div>
        </section>
      )}
    </div>
  );
}
