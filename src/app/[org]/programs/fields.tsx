import { Field } from "@/components/ui";

type Opt = { id: string; name: string };

export function ProgramFields({ teams, pillars, v }: { teams: Opt[]; pillars: (Opt & { strategyName: string })[]; v?: Partial<Record<"name" | "description" | "inputs" | "activities" | "outputs" | "outcomes" | "impact" | "teamId" | "pillarId", string | null>> & { budget?: number | null } }) {
  const val = v ?? {};
  return (
    <div className="space-y-3">
      <Field label="Program name"><input name="name" className="input" defaultValue={val.name ?? ""} required /></Field>
      <Field label="Description"><textarea name="description" className="input" rows={2} defaultValue={val.description ?? ""} /></Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Team"><select name="teamId" className="input" defaultValue={val.teamId ?? ""}><option value="">None</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        <Field label="Priority"><select name="pillarId" className="input" defaultValue={val.pillarId ?? ""}><option value="">None</option>{pillars.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Annual budget"><input name="budget" className="input" inputMode="decimal" defaultValue={val.budget ?? ""} /></Field>
      </div>
      <details className="rounded-lg bg-stone-50 p-3" open={!!val.name}>
        <summary className="cursor-pointer text-sm font-medium">Logic model (theory of change)</summary>
        <div className="mt-3 space-y-3">
          <Field label="Inputs" hint="Staff, funding, partners, facilities"><textarea name="inputs" className="input" rows={2} defaultValue={val.inputs ?? ""} /></Field>
          <Field label="Activities" hint="What the program does"><textarea name="activities" className="input" rows={2} defaultValue={val.activities ?? ""} /></Field>
          <Field label="Outputs" hint="Direct, countable products of activities"><textarea name="outputs" className="input" rows={2} defaultValue={val.outputs ?? ""} /></Field>
          <Field label="Outcomes" hint="Changes in knowledge, behavior or condition"><textarea name="outcomes" className="input" rows={2} defaultValue={val.outcomes ?? ""} /></Field>
          <Field label="Impact" hint="Long-term change you contribute to"><textarea name="impact" className="input" rows={2} defaultValue={val.impact ?? ""} /></Field>
        </div>
      </details>
    </div>
  );
}
