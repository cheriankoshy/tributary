import { db } from "@/lib/db";
import { getOrgContext } from "@/lib/tenancy";
import { Field } from "@/components/ui";
import { Submit } from "@/components/submit";
import { updateOrg, addTeam, deleteTeam } from "../_actions/settings";

export const metadata = { title: "Settings" };

export default async function Settings({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { org } = await getOrgContext(slug);
  const teams = await db.team.findMany({ where: { orgId: org.id }, orderBy: { name: "asc" } });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="card p-6">
        <h2 className="mb-4 font-semibold">Organization</h2>
        <form action={updateOrg} className="space-y-3">
          <input type="hidden" name="slug" value={slug} />
          <Field label="Name"><input name="name" className="input" defaultValue={org.name} required /></Field>
          <Field label="Mission"><textarea name="mission" className="input" rows={4} defaultValue={org.mission ?? ""} /></Field>
          <Field label="Workspace URL"><input className="input bg-stone-50" value={`/${org.slug}`} readOnly /></Field>
          <Submit>Save</Submit>
        </form>
      </section>
      <section className="card p-6">
        <h2 className="mb-1 font-semibold">Teams & departments</h2>
        <p className="muted mb-4">Used to group objectives, programs and tasks across departments.</p>
        <ul className="mb-4 divide-y divide-stone-100">
          {teams.map((t) => (
            <li key={t.id} className="flex items-center justify-between py-2 text-sm">
              <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: t.color }} />{t.name}</span>
              <form action={deleteTeam}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={t.id} /><button className="text-xs text-stone-400 hover:text-red-600">Remove</button></form>
            </li>
          ))}
        </ul>
        <form action={addTeam} className="flex gap-2">
          <input type="hidden" name="slug" value={slug} />
          <input name="name" className="input" placeholder="e.g. Marketing" required />
          <input type="color" name="color" defaultValue="#2b978c" className="h-9 w-12 rounded" aria-label="Team color" />
          <Submit variant="secondary">Add</Submit>
        </form>
      </section>
    </div>
  );
}
