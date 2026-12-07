import Link from "next/link";
import { redirect } from "next/navigation";
import { getOrgContext, can } from "@/lib/tenancy";

export default async function SettingsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { role } = await getOrgContext(slug);
  if (!can(role, "admin")) redirect(`/${slug}?denied=1`);
  const tabs = [
    { href: `/${slug}/settings`, label: "Organization & teams" },
    { href: `/${slug}/settings/members`, label: "People & roles" },
    { href: `/${slug}/settings/billing`, label: "Plan & billing" },
  ];
  return (
    <>
      <h1 className="page-title mb-4">Settings</h1>
      <nav className="mb-6 flex gap-1 border-b border-stone-200">
        {tabs.map((t) => <Link key={t.href} href={t.href} className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-stone-600 hover:border-brand-500 hover:text-stone-900">{t.label}</Link>)}
      </nav>
      {children}
    </>
  );
}
