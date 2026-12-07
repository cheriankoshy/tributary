import Link from "next/link";
import { getOrgContext } from "@/lib/tenancy";
import { Logo } from "@/components/logo";
import { PLANS } from "@/lib/plans";
import { logout } from "../(auth)/actions";
import { NavLinks } from "./nav";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const { org, user, role } = await getOrgContext(slug);
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-stone-200 bg-white md:flex">
        <Link href={`/${slug}`} className="flex items-center gap-2 px-4 py-4">
          <Logo />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{org.name}</div>
            <div className="text-xs text-stone-500">{PLANS[org.plan].name} plan</div>
          </div>
        </Link>
        <NavLinks slug={slug} role={role} />
        <div className="mt-auto border-t border-stone-200 p-3 text-sm">
          <div className="truncate px-2 font-medium">{user.name}</div>
          <div className="truncate px-2 text-xs text-stone-500">{role.toLowerCase()}</div>
          <div className="mt-2 flex gap-1">
            <Link href="/home" className="btn-ghost px-2 py-1 text-xs">Switch org</Link>
            <form action={logout}><button className="btn-ghost px-2 py-1 text-xs">Log out</button></form>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="border-b border-stone-200 bg-white px-4 py-3 md:hidden">
          <details>
            <summary className="flex cursor-pointer list-none items-center gap-2"><Logo /><span className="font-semibold">{org.name}</span><span className="ml-auto text-sm text-stone-500">Menu</span></summary>
            <NavLinks slug={slug} role={role} />
          </details>
        </div>
        <main className="mx-auto max-w-6xl px-4 py-8 md:px-8">{children}</main>
      </div>
    </div>
  );
}
