import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PageHeader, Drawer } from "@/components/ui";
import { Submit } from "@/components/submit";
import { updateFunder, deleteFunder } from "../../../_actions/grants";
import { FunderFields } from "../fields";
import { STATUS_LABEL, STATUS_STYLE } from "../../fields";
import { date, money } from "@/lib/format";

export default async function FunderPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org: slug, id } = await params;
  const { org, role } = await getOrgContext(slug);
  const f = await db.funder.findFirst({ where: { id, orgId: org.id }, include: { grants: { include: { program: true }, orderBy: { createdAt: "desc" } } } });
  if (!f) notFound();
  const awarded = f.grants.filter((g) => g.status === "AWARDED" || g.status === "CLOSED").reduce((s, g) => s + g.amount, 0);
  return (
    <>
      <div className="mb-2 text-sm"><Link href={`/${slug}/grants/funders`} className="link">Funders</Link></div>
      <PageHeader
        title={f.name}
        sub={`${f.type.toLowerCase()} · ${money(awarded)} awarded across ${f.grants.length} grants`}
        actions={<>
          <Link href={`/${slug}/grants/funders/${id}/report`} className="btn-primary">Impact report</Link>
          {can(role, "edit") && (
            <Drawer label="Edit" primary={false}>
              <form action={updateFunder} className="space-y-3">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                <FunderFields v={f} />
                <Submit>Save</Submit>
              </form>
              <form action={deleteFunder} className="mt-4 border-t border-stone-200 pt-4">
                <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={id} />
                <Submit variant="danger">Delete funder and its grants</Submit>
              </form>
            </Drawer>
          )}
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-3 font-semibold">Grants</h2>
          <ul className="divide-y divide-stone-100 text-sm">
            {f.grants.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2.5">
                <div><Link className="link font-medium" href={`/${slug}/grants/${g.id}`}>{g.title}</Link><div className="text-xs text-stone-500">{g.program?.name ?? "General operating"} · {date(g.startDate)} – {date(g.endDate)}</div></div>
                <div className="text-right"><div className="font-medium">{money(g.amount)}</div><span className={`badge ${STATUS_STYLE[g.status]}`}>{STATUS_LABEL[g.status]}</span></div>
              </li>
            ))}
          </ul>
        </section>
        <section className="card p-5 text-sm">
          <h2 className="mb-3 font-semibold">Contact</h2>
          <p>{f.contactName ?? "—"}</p>
          {f.email && <a className="link" href={`mailto:${f.email}`}>{f.email}</a>}
          {f.notes && <><h3 className="mt-4 label">Notes</h3><p className="whitespace-pre-wrap text-stone-700">{f.notes}</p></>}
        </section>
      </div>
    </>
  );
}
