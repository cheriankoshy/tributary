import { Field } from "@/components/ui";
import { toDateInput } from "@/lib/format";

type Opt = { id: string; name: string };
export const STATUS_LABEL = { PROSPECT: "Prospect", APPLIED: "Applied", AWARDED: "Awarded", DECLINED: "Declined", CLOSED: "Closed" } as const;
export const STATUS_STYLE = { PROSPECT: "bg-stone-100 text-stone-700", APPLIED: "bg-sky-100 text-sky-800", AWARDED: "bg-brand-100 text-brand-800", DECLINED: "bg-red-100 text-red-800", CLOSED: "bg-stone-200 text-stone-600" } as const;

export function GrantFields({ funders, programs, objectives, v }: {
  funders: Opt[]; programs: Opt[]; objectives: { id: string; title: string }[];
  v?: Partial<{ title: string; funderId: string; programId: string | null; objectiveId: string | null; amount: number; status: string; applicationDue: Date | null; startDate: Date | null; endDate: Date | null; requirements: string | null }>;
}) {
  const val = v ?? {};
  return (
    <div className="space-y-3">
      <Field label="Grant / opportunity"><input name="title" className="input" defaultValue={val.title} required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Funder">
          <select name="funderId" className="input" defaultValue={val.funderId ?? ""}>
            <option value="">{v ? "Select…" : "New funder (type below)"}</option>
            {funders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
        {!v ? <Field label="…or new funder name"><input name="newFunder" className="input" /></Field> : <div />}
        <Field label="Amount (USD)"><input name="amount" className="input" inputMode="decimal" defaultValue={val.amount ?? ""} required /></Field>
        <Field label="Status">
          <select name="status" className="input" defaultValue={val.status ?? "PROSPECT"}>
            {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Application due"><input type="date" name="applicationDue" className="input" defaultValue={toDateInput(val.applicationDue)} /></Field>
        <div />
        <Field label="Grant period start"><input type="date" name="startDate" className="input" defaultValue={toDateInput(val.startDate)} /></Field>
        <Field label="Grant period end"><input type="date" name="endDate" className="input" defaultValue={toDateInput(val.endDate)} /></Field>
        <Field label="Funds program"><select name="programId" className="input" defaultValue={val.programId ?? ""}><option value="">None / general operating</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Advances objective"><select name="objectiveId" className="input" defaultValue={val.objectiveId ?? ""}><option value="">None</option>{objectives.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></Field>
      </div>
      <Field label="Funder requirements" hint="Reporting rules, restricted uses, required outcomes"><textarea name="requirements" className="input" rows={3} defaultValue={val.requirements ?? ""} /></Field>
    </div>
  );
}
