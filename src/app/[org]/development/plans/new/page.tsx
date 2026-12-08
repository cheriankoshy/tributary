import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { aiEnabled } from "@/lib/ai";
import { startPlan } from "../../../_actions/devplan";
import { InterviewFields } from "../fields";

export const metadata = { title: "New development plan" };
export const maxDuration = 300;

export default async function NewPlan({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ error?: string }> }) {
  const { org: slug } = await params;
  const { error } = await searchParams;
  const { org, role } = await getOrgContext(slug);
  if (!can(role, "edit")) redirect(`/${slug}/development`);
  if (org.plan === "FREE") {
    return (
      <>
        <PageHeader title="Build your development plan" />
        <div className="card max-w-2xl p-6">
          <p>Answer a short guided interview, or upload last year&apos;s plan, and Tributary drafts a development plan across individual giving, major gifts, foundations, corporate support, events and planned giving, with targets and KPIs grounded in your donor file analysis.</p>
          <p className="mt-3 text-sm text-stone-600">Development plans are included in the Growth and Impact plans.</p>
          <Link href={`/${slug}/settings/billing`} className="btn-primary mt-4 inline-flex">See plans</Link>
        </div>
      </>
    );
  }
  const datasets = await db.donorDataset.findMany({ where: { orgId: org.id, status: "ready" }, orderBy: { createdAt: "desc" }, select: { id: true, name: true } });
  return (
    <>
      <PageHeader title="Build your development plan" sub="Answer what you can; every question is optional except budget size. You can edit everything afterward, and change your answers to regenerate." />
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error === "file" ? "That file is larger than 3.5 MB." : "Upload a PDF or text file, or paste the plan's text instead."}</div>}
      {datasets.length === 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Tip: <Link href={`/${slug}/development/donors/new`} className="link font-medium">analyze your donor file</Link> first so the individual giving section uses your real retention, lifetime value and forecasts.
        </div>
      )}
      <form action={startPlan} className="space-y-6">
        <input type="hidden" name="slug" value={slug} />
        <InterviewFields datasets={datasets} orgName={org.name} mission={org.mission} />
        <div className="flex items-center gap-3">
          <Submit pendingLabel="Drafting your plan… this can take a minute">Draft my development plan</Submit>
          <span className="text-xs text-stone-500">{aiEnabled() ? "Claude writes the plan from your answers and data." : "Your plan is built from your answers, your donor data and a sector playbook."}</span>
        </div>
      </form>
    </>
  );
}
