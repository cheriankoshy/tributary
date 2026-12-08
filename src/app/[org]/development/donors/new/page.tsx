import Link from "next/link";
import { getOrgContext, can } from "@/lib/tenancy";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { canStartAnalysis } from "@/lib/donors/store";
import { Uploader } from "./uploader";

export const metadata = { title: "Analyze your donor file" };

export default async function NewDonorFile({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { org, role } = await getOrgContext(slug);
  if (!can(role, "edit")) redirect(`/${slug}/development`);
  const allowed = await canStartAnalysis(org.id, org.plan);
  return (
    <>
      <PageHeader title="Analyze your donor file" sub="Upload your gift history and get a Fundraising Effectiveness Project growth-in-giving report, retention, lifetime value and forecasts unique to your organization." />
      {allowed.ok ? <Uploader slug={slug} /> : (
        <div className="card p-6">
          <p>The free plan includes one donor file analysis per year. Your next one is available on {allowed.next.toLocaleDateString("en-US", { dateStyle: "long" })}.</p>
          <Link href={`/${slug}/settings/billing`} className="btn-primary mt-4 inline-flex">See plans</Link>
        </div>
      )}
    </>
  );
}
