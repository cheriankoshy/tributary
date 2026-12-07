import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PLANS, formatLimit, type LimitKey } from "@/lib/plans";
import { billingMode } from "@/lib/billing";
import { Submit } from "@/components/submit";
import { changePlan } from "../../_actions/settings";

export const metadata = { title: "Plan & billing" };

const LABELS: Record<LimitKey, string> = { members: "Seats", strategies: "Active plans", objectives: "Objectives", programs: "Programs", grants: "Grants" };

export default async function Billing({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ error?: string }> }) {
  const { org: slug } = await params;
  const { error } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  const [members, strategies, objectives, programs, grants] = await Promise.all([
    db.membership.count({ where: { orgId: org.id } }),
    db.strategy.count({ where: { orgId: org.id, status: { not: "ARCHIVED" } } }),
    db.objective.count({ where: { orgId: org.id } }),
    db.program.count({ where: { orgId: org.id } }),
    db.grant.count({ where: { orgId: org.id } }),
  ]);
  const usage: Record<LimitKey, number> = { members, strategies, objectives, programs, grants };
  const current = PLANS[org.plan];
  const mode = billingMode();

  return (
    <div className="space-y-6">
      {error === "billing" && <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">Online payments aren&apos;t connected yet. Contact us to change plans.</div>}
      <section className="card p-6">
        <h2 className="font-semibold">Current plan: {current.name}</h2>
        <p className="muted">{current.price === 0 ? "Free forever" : `$${current.price}/month, billed annually`}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-5">
          {(Object.keys(LABELS) as LimitKey[]).map((k) => {
            const lim = current.limits[k];
            const over = Number.isFinite(lim) && usage[k] > lim;
            return (
              <div key={k} className="rounded-lg bg-stone-50 p-3">
                <div className="text-xs text-stone-500">{LABELS[k]}</div>
                <div className={`font-semibold ${over ? "text-red-600" : ""}`}>{usage[k]} / {formatLimit(lim)}</div>
                {Number.isFinite(lim) && <div className="mt-1 h-1.5 rounded-full bg-stone-200"><div className={`h-full rounded-full ${over ? "bg-red-500" : "bg-brand-500"}`} style={{ width: `${Math.min(100, (usage[k] / lim) * 100)}%` }} /></div>}
              </div>
            );
          })}
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-3">
        {Object.values(PLANS).map((p) => (
          <div key={p.tier} className={`card flex flex-col p-6 ${p.tier === org.plan ? "ring-2 ring-brand-500" : ""}`}>
            <h3 className="font-semibold">{p.name}</h3>
            <div className="mt-1 text-2xl font-semibold">{p.price === 0 ? "Free" : `$${p.price}/mo`}</div>
            <p className="mt-1 text-sm text-stone-500">{p.blurb}</p>
            <ul className="mt-4 flex-1 space-y-1.5 text-sm">{p.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
            {p.tier === org.plan ? <div className="btn-secondary mt-4 cursor-default">Current plan</div> : can(role, "billing") ? (
              <form action={changePlan} className="mt-4">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="tier" value={p.tier} />
                <Submit variant={p.price > current.price ? "primary" : "secondary"} className="w-full">{p.price > current.price ? "Upgrade" : "Switch"} to {p.name}</Submit>
              </form>
            ) : <p className="mt-4 text-xs text-stone-500">Only the owner can change plans.</p>}
          </div>
        ))}
      </div>
      <p className="text-xs text-stone-500">
        {mode === "manual"
          ? "Test mode: plan changes apply instantly without payment. Card payments will be added before launch."
          : "Online payments are not connected yet."}{" "}
        Data is never deleted when you move to a smaller plan; you just can&apos;t add more items past its limits.
      </p>
    </div>
  );
}
