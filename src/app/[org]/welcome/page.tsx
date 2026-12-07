import { getOrgContext } from "@/lib/tenancy";
import { OKR_TEMPLATES } from "@/lib/templates";
import { Field } from "@/components/ui";
import { Submit } from "@/components/submit";
import { completeOnboarding } from "../_actions/onboarding";
import Link from "next/link";

export const metadata = { title: "Set up your workspace" };

export default async function Welcome({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { org, role } = await getOrgContext(slug);
  if (role !== "OWNER" && role !== "ADMIN") return <p className="muted">Ask an admin to finish setting up {org.name}.</p>;
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="page-title">Welcome to Tributary, {org.name}</h1>
      <p className="muted mt-1">Answer a few questions and we&apos;ll build your strategy workspace. You can change everything later.</p>
      <form action={completeOnboarding} className="mt-8 space-y-8">
        <input type="hidden" name="slug" value={slug} />
        <section className="card space-y-4 p-6">
          <h2 className="font-semibold">1. Your mission</h2>
          <Field label="Mission statement"><textarea name="mission" className="input" rows={3} defaultValue={org.mission ?? ""} placeholder="We help every child in our county read at grade level by third grade." /></Field>
        </section>
        <section className="card space-y-4 p-6">
          <h2 className="font-semibold">2. Strategic priorities</h2>
          <p className="muted">The 3–5 big areas your plan focuses on. One per line.</p>
          <textarea name="pillars" className="input" rows={4} defaultValue={"Expand access to our programs\nProve and improve our impact\nBuild sustainable funding\nStrengthen our organization"} />
          <Field label="Plan length">
            <select name="years" className="input w-40" defaultValue="3"><option value="1">1 year</option><option value="2">2 years</option><option value="3">3 years</option><option value="5">5 years</option></select>
          </Field>
        </section>
        <section className="card space-y-3 p-6">
          <h2 className="font-semibold">3. Starting objectives</h2>
          <p className="muted">Pick templates to start with. Each comes with suggested key results you can edit.</p>
          {OKR_TEMPLATES.map((t, i) => (
            <label key={t.id} className="flex cursor-pointer gap-3 rounded-lg border border-stone-200 p-3 hover:border-brand-300 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
              <input type="checkbox" name="templates" value={t.id} defaultChecked={i < 3} className="mt-1 accent-brand-600" />
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t.category}</div>
                <div className="font-medium">{t.title}</div>
                <div className="text-xs text-stone-500">{t.keyResults.map((k) => k.title).join(" · ")}</div>
              </div>
            </label>
          ))}
        </section>
        <section className="card space-y-4 p-6">
          <h2 className="font-semibold">4. Your flagship program</h2>
          <Field label="Program name (optional)"><input name="program" className="input" placeholder="After-School Reading Club" /></Field>
        </section>
        <div className="flex items-center gap-3">
          <Submit className="px-6 py-3">Build my workspace</Submit>
          <Link href={`/${slug}`} className="btn-ghost">Skip for now</Link>
        </div>
      </form>
    </div>
  );
}
