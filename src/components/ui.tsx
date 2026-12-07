import clsx from "clsx";
import Link from "next/link";
import type { Health } from "@/lib/progress";
import { HEALTH_LABEL } from "@/lib/progress";

export function ProgressBar({ value, health, className }: { value: number; health?: Health; className?: string }) {
  const color =
    health === "off_track" ? "bg-red-500" : health === "at_risk" ? "bg-amber-500" : health === "done" ? "bg-brand-700" : "bg-brand-500";
  return (
    <div className={clsx("h-2 w-full overflow-hidden rounded-full bg-stone-200", className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={clsx("h-full rounded-full transition-all", color)} style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </div>
  );
}

export function HealthBadge({ health }: { health: Health }) {
  const cls = {
    on_track: "bg-brand-100 text-brand-800",
    at_risk: "bg-amber-100 text-amber-800",
    off_track: "bg-red-100 text-red-800",
    done: "bg-brand-700 text-white",
    not_started: "bg-stone-100 text-stone-600",
  }[health];
  return <span className={clsx("badge", cls)}>{HEALTH_LABEL[health]}</span>;
}

export function Stat({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string }) {
  const body = (
    <div className="card p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-stone-900">{value}</div>
      {sub && <div className="mt-1 text-xs text-stone-500">{sub}</div>}
    </div>
  );
  return href ? <Link href={href} className="block transition hover:-translate-y-0.5">{body}</Link> : body;
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-stone-300 bg-white/60 p-8 text-center">
      <div className="font-medium text-stone-700">{title}</div>
      {children && <div className="mt-2 text-sm text-stone-500">{children}</div>}
    </div>
  );
}

export function PageHeader({ title, sub, actions }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="muted mt-1 max-w-2xl">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A collapsible inline form panel that works without client JS. */
export function Drawer({ label, children, primary = true, open }: { label: string; children: React.ReactNode; primary?: boolean; open?: boolean }) {
  return (
    <details className="group relative" open={open}>
      <summary className={clsx("list-none cursor-pointer [&::-webkit-details-marker]:hidden", primary ? "btn-primary" : "btn-secondary")}>{label}</summary>
      <div className="card absolute right-0 z-20 mt-2 w-[min(92vw,30rem)] p-5 shadow-lg">{children}</div>
    </details>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-stone-400">{hint}</span>}
    </label>
  );
}

export function Sparkline({ values, width = 160, height = 40 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <div className="text-xs text-stone-400">Not enough data yet</div>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - 4 - ((v - min) / span) * (height - 8)}`);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible" aria-hidden>
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="text-brand-500" />
      <circle cx={pts[pts.length - 1].split(",")[0]} cy={pts[pts.length - 1].split(",")[1]} r={3} className="fill-brand-600" />
    </svg>
  );
}

export function Ring({ value, size = 56, label }: { value: number; size?: number; label?: string }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={6} className="fill-none stroke-stone-200" />
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={6} strokeLinecap="round" className="fill-none stroke-brand-500" strokeDasharray={c} strokeDashoffset={c * (1 - v)} />
      </svg>
      <span className="absolute text-xs font-semibold text-stone-700">{label ?? `${Math.round(v * 100)}%`}</span>
    </div>
  );
}

/** Horizontal stacked bar for categorical breakdowns (e.g. grant pipeline). */
export function StackBar({ parts }: { parts: { label: string; value: number; className: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-stone-100">
        {parts.map((p) => (
          <div key={p.label} className={p.className} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${p.value}`} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
        {parts.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5">
            <span className={clsx("inline-block h-2 w-2 rounded-full", p.className)} />
            {p.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function LimitNotice({ what, limit, slug }: { what: string; limit: number; slug: string }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      Your plan includes up to {limit} {what}.{" "}
      <Link className="font-medium underline" href={`/${slug}/settings/billing`}>
        Upgrade to add more
      </Link>
      .
    </div>
  );
}
