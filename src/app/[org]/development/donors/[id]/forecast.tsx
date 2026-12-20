"use client";
import { useMemo, useState } from "react";
import { forecast, SCENARIOS, type ForecastInputs, type ScenarioAdjust } from "@/lib/donors/analyze";

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const COLORS = ["#78716c", "#0f766e", "#b45309", "#7c3aed", "#be123c", "#2563eb"];

export function Forecast({ base, startYear }: { base: ForecastInputs; startYear: number }) {
  const [custom, setCustom] = useState<Required<ScenarioAdjust>>({ rNewPts: 0.05, rRepeatPts: 0.03, acquisitionPct: 0, avgGiftPct: 0.05, recapturePct: 0 });
  const [metric, setMetric] = useState<"dollars" | "donors">("dollars");
  const series = useMemo(() => {
    const all = [...SCENARIOS.map((s) => ({ key: s.key, label: s.label, description: s.description, rows: forecast(base, startYear, 5, s.adj) })), { key: "custom", label: "Your scenario", description: "Set with the sliders below.", rows: forecast(base, startYear, 5, custom) }];
    return all;
  }, [base, startYear, custom]);
  const baseline = series[0].rows;
  if (!baseline.length) {
    return <p role="status">A forecast needs gifts from two consecutive fiscal years. Include {startYear - 1} and {startYear} in your file.</p>;
  }
  const values = series.flatMap((s) => s.rows.map((r) => r[metric]));
  const max = Math.max(1, ...values) * 1.05;
  const min = Math.max(0, Math.min(...values) * 0.85);
  const tick = (f: number) => min + (max - min) * f;
  const W = 640, H = 220, L = 64, R = 16, T = 12, B = 28;
  const x = (i: number) => L + ((i - 1) / 4) * (W - L - R);
  const y = (v: number) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B);

  const slider = (label: string, key: keyof ScenarioAdjust, min: number, maxV: number, step: number, fmt: (n: number) => string) => (
    <label className="block text-sm">
      <span className="flex justify-between text-stone-600"><span>{label}</span><span className="font-medium text-stone-900">{fmt(custom[key])}</span></span>
      <input type="range" min={min} max={maxV} step={step} value={custom[key]} onChange={(e) => setCustom((c) => ({ ...c, [key]: Number(e.target.value) }))} className="w-full accent-teal-700" />
    </label>
  );
  const pts = (n: number) => `${n >= 0 ? "+" : ""}${Math.round(n * 100)} pts`;
  const pc = (n: number) => `${n >= 0 ? "+" : ""}${Math.round(n * 100)}%`;

  return (
    <div>
      <div className="mb-3 flex gap-2 text-sm">
        {(["dollars", "donors"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMetric(m)} className={metric === m ? "btn-primary" : "btn-secondary"}>{m === "dollars" ? "Dollars" : "Donors"}</button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Five-year forecast by scenario">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y(tick(f))} y2={y(tick(f))} stroke="#e7e5e4" />
            <text x={L - 6} y={y(tick(f)) + 4} textAnchor="end" fontSize="10" fill="#78716c">{metric === "dollars" ? `$${Math.round(tick(f) / 1000).toLocaleString()}k` : Math.round(tick(f)).toLocaleString()}</text>
          </g>
        ))}
        {[1, 2, 3, 4, 5].map((i) => <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="#78716c">{startYear + i}</text>)}
                {series.map((s, si) => (
          <polyline key={s.key} fill="none" stroke={COLORS[si]} strokeWidth={s.key === "custom" ? 3 : 2} strokeDasharray={s.key === "baseline" ? "5 4" : undefined}
            points={s.rows.map((r, i) => `${x(i + 1)},${y(r[metric])}`).join(" ")} />
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
        {series.map((s, si) => <span key={s.key} className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-3 rounded" style={{ background: COLORS[si] }} />{s.label}</span>)}
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-stone-500"><th className="py-2 pr-3">Scenario</th>{baseline.map((r) => <th key={r.year} className="py-2 pr-3 text-right">{r.year}</th>)}<th className="py-2 text-right">5-yr gain vs trend</th></tr></thead>
          <tbody>
            {series.map((s) => {
              const total = s.rows.reduce((t, r) => t + r.dollars, 0);
              const baseTotal = baseline.reduce((t, r) => t + r.dollars, 0);
              return (
                <tr key={s.key} className="border-b border-stone-100">
                  <td className="py-2 pr-3"><div className="font-medium">{s.label}</div><div className="text-xs text-stone-500">{s.description}</div></td>
                  {s.rows.map((r) => <td key={r.year} className="py-2 pr-3 text-right tabular-nums">{metric === "dollars" ? money(r.dollars) : r.donors.toLocaleString()}</td>)}
                  <td className="py-2 text-right tabular-nums font-medium">{s.key === "baseline" ? "—" : money(total - baseTotal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-5 grid gap-4 rounded-lg bg-stone-50 p-4 sm:grid-cols-2">
        <div className="sm:col-span-2 text-sm font-medium">Build your own scenario</div>
        {slider(`First-year retention (now ${Math.round(base.rNew * 100)}%)`, "rNewPts", -0.1, 0.3, 0.01, pts)}
        {slider(`Repeat retention (now ${Math.round(base.rRepeat * 100)}%)`, "rRepeatPts", -0.1, 0.2, 0.01, pts)}
        {slider(`New donors per year (now ${base.newDonors.toLocaleString()})`, "acquisitionPct", -0.5, 1, 0.05, pc)}
        {slider(`Repeat donor average gift (now ${money(base.avgRepeatGift)})`, "avgGiftPct", -0.2, 0.5, 0.01, pc)}
        {slider(`Recaptured donors per year (now ${base.recapturedPerYear.toLocaleString()})`, "recapturePct", -0.5, 2, 0.05, pc)}
      </div>
      <p className="mt-3 text-xs text-stone-500">We project renewals, reactivations and new donors separately. When a group has no prior renewal history, the forecast uses the overall renewal rate.</p>
    </div>
  );
}
