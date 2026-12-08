import { STREAM_LABEL, type Plan, type StreamKey } from "./types";
import type { OkrProposal } from "./okr-schema";

/** Pulls a number and unit out of a KPI string like "35%", "$12,500" or "150 donors". */
export function parseKpiValue(s: string): { value: number; unit: string } | null {
  const m = s.replace(/,/g, "").match(/(\$)?\s*(-?\d+(?:\.\d+)?)\s*(k|m)?\s*(%|[a-z][a-z ]{0,20})?/i);
  if (!m) return null;
  let value = Number(m[2]);
  if (m[3]?.toLowerCase() === "k") value *= 1000;
  if (m[3]?.toLowerCase() === "m") value *= 1_000_000;
  const unit = m[1] ? "$" : m[4]?.trim() === "%" ? "%" : (m[4]?.trim().split(" ")[0] ?? "");
  return { value, unit };
}

/** A sensible OKR set built straight from the plan, used when AI is off or fails. */
export function fallbackOkrs(plan: Plan): OkrProposal {
  const quarterOf = (t: string) => {
    const m = t.match(/Q([1-4])/i);
    return m ? Number(m[1]) : /month 1|first 90|immediately/i.test(t) ? 1 : null;
  };
  const refOf = (k: string) => `D-${k}`;
  const keys = new Set(plan.streams.map((s) => s.key));
  return {
    goalObjective: { title: `Raise $${Math.round(plan.goal.target).toLocaleString()} in contributed revenue`, description: plan.goal.rationale, alignToObjectiveId: null },
    objectives: plan.streams.map((st) => {
      const krs: OkrProposal["objectives"][number]["keyResults"] = [{ title: `${st.name} revenue`, unit: "$", start: st.baseline, target: st.target }];
      for (const s of st.strategies)
        for (const k of s.kpis) {
          if (krs.length >= 4) break;
          const t = parseKpiValue(k.target);
          if (!t || !Number.isFinite(t.value)) continue;
          const b = parseKpiValue(k.baseline);
          krs.push({ title: k.name, unit: t.unit || b?.unit || "", start: b?.value ?? 0, target: t.value });
        }
      const deps: { id: string; why: string }[] = [];
      if ((st.key === "majorGifts" || st.key === "plannedGiving") && keys.has("individual"))
        deps.push({ id: refOf("individual"), why: "Major and legacy prospects come from loyal annual donors, so retention work feeds this pipeline." });
      return {
        ref: refOf(st.key),
        streamKey: st.key,
        title: `${st.role === "start" ? "Launch" : st.role === "reduce" ? "Rebalance" : st.role === "sustain" ? "Sustain" : "Grow"} ${STREAM_LABEL[st.key as StreamKey]?.toLowerCase() ?? st.name.toLowerCase()}`,
        description: st.strategies.map((s) => s.title).join("; "),
        teamName: null,
        pillarId: null,
        keyResults: krs,
        initiatives: st.strategies.map((s) => ({ title: s.title, quarter: quarterOf(s.timing) })),
        dependsOn: deps,
        blockers: [],
      };
    }),
    alignment: [],
  };
}

