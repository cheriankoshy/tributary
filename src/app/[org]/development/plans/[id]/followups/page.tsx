import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext } from "@/lib/tenancy";
import { PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { answerFollowups } from "../../../../_actions/devplan";

export const metadata = { title: "Where do you want to go from here?" };
export const maxDuration = 300;

export default async function Followups({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org: slug, id } = await params;
  const { org } = await getOrgContext(slug);
  const p = await db.devPlan.findFirst({ where: { id, orgId: org.id } });
  if (!p) notFound();
  const qs = (p.followups as { q: string; a: string }[] | null) ?? [];
  return (
    <>
      <PageHeader title="Where do you want to go from here?" sub="We read your previous plan. A few answers will help the new plan build on it." />
      <form action={answerFollowups} className="card max-w-3xl space-y-5 p-5">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="id" value={p.id} />
        {qs.map((x, i) => (
          <label key={i} className="block">
            <span className="label">{x.q}</span>
            <textarea name={`a_${i}`} rows={3} className="input" defaultValue={x.a} />
          </label>
        ))}
        <Submit pendingLabel="Drafting your plan… this can take a minute">Draft my development plan</Submit>
      </form>
    </>
  );
}
