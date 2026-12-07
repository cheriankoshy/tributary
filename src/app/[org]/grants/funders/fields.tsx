import { Field } from "@/components/ui";

export function FunderFields({ v }: { v?: { name: string; type: string; contactName: string | null; email: string | null; notes: string | null } }) {
  return (
    <>
      <Field label="Name"><input name="name" className="input" defaultValue={v?.name} required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select name="type" className="input" defaultValue={v?.type ?? "FOUNDATION"}>
            <option value="FOUNDATION">Foundation</option><option value="GOVERNMENT">Government</option><option value="CORPORATE">Corporate</option><option value="INDIVIDUAL">Individual / major donor</option><option value="OTHER">Other</option>
          </select>
        </Field>
        <Field label="Contact name"><input name="contactName" className="input" defaultValue={v?.contactName ?? ""} /></Field>
      </div>
      <Field label="Contact email"><input name="email" type="email" className="input" defaultValue={v?.email ?? ""} /></Field>
      <Field label="Relationship notes"><textarea name="notes" className="input" rows={3} defaultValue={v?.notes ?? ""} /></Field>
    </>
  );
}
