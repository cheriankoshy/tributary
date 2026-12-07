import Link from "next/link";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PageHeader, Drawer, Empty } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createFunder } from "../../_actions/grants";
import { FunderFields } from "./fields";
import { money } from "@/lib/format";

export const metadata = { title: "Funders" };

export default async function Funders({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { org, role } = await getOrgContext(slug);
  const funders = await db.funder.findMany({ where: { orgId: org.id }, include: { grants: true }, orderBy: { name: "asc" } });
  return (
    <>
      <div className="mb-2 text-sm"><Link href={`/${slug}/grants`} className="link">Grants</Link></div>
      <PageHeader
        title="Funders"
        sub="Every foundation, agency, company and major donor you work with, with their full giving history."
        actions={can(role, "edit") && (
          <Drawer label="New funder">
            <form action={createFunder} className="space-y-3">
              <input type="hidden" name="slug" value={slug} />
              <FunderFields />
              <Submit>Add funder</Submit>
            </form>
          </Drawer>
        )}
      />
      {funders.length === 0 ? <Empty title="No funders yet" /> : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {funders.map((f) => {
            const awarded = f.grants.filter((g) => g.status === "AWARDED" || g.status === "CLOSED").reduce((s, g) => s + g.amount, 0);
            return (
              <Link key={f.id} href={`/${slug}/grants/funders/${f.id}`} className="card p-4 hover:border-brand-300">
                <div className="font-medium">{f.name}</div>
                <div className="text-xs text-stone-500">{f.type.toLowerCase()}{f.contactName && ` · ${f.contactName}`}</div>
                <div className="mt-3 text-sm"><span className="font-semibold">{money(awarded)}</span> <span className="text-stone-500">awarded · {f.grants.length} grants</span></div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
