import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext } from "@/lib/tenancy";
import { PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import type { Interview } from "@/lib/devplan/types";
import { updateInterview } from "../../../../_actions/devplan";
import { InterviewFields } from "../../fields";

export const metadata = { title: "Edit interview answers" };
export const maxDuration = 300;

export default async function EditInterview({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org: slug, id } = await params;
  const { org } = await getOrgContext(slug);
  const p = await db.devPlan.findFirst({ where: { id, orgId: org.id } });
  if (!p) notFound();
  const datasets = await db.donorDataset.findMany({ where: { orgId: org.id, status: "ready" }, orderBy: { createdAt: "desc" }, select: { id: true, name: true } });
  const iv = { ...(p.interview as unknown as Interview), donorDatasetId: p.donorDatasetId ?? "" };
  return (
    <>
      <PageHeader title="Edit your answers" sub="Saving regenerates the plan. Hand edits to the current plan will be replaced." />
      <form action={updateInterview} className="space-y-6">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="id" value={p.id} />
        <InterviewFields iv={iv} datasets={datasets} orgName={org.name} mission={org.mission} priorPlanText={p.priorPlanText} showUpload={false} />
        <Submit pendingLabel="Regenerating your plan…">Save and regenerate</Submit>
      </form>
    </>
  );
}
