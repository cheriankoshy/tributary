"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import type { Role } from "@prisma/client";

export function NavLinks({ slug, role }: { slug: string; role: Role }) {
  const path = usePathname();
  const items = [
    { href: `/${slug}`, label: "Dashboard", exact: true },
    { href: `/${slug}/strategy`, label: "Strategy" },
    { href: `/${slug}/objectives`, label: "Objectives & OKRs" },
    { href: `/${slug}/development`, label: "Development" },
    { href: `/${slug}/programs`, label: "Programs & impact" },
    { href: `/${slug}/grants`, label: "Grants & funders" },
    { href: `/${slug}/work`, label: "Team work" },
    { href: `/${slug}/board`, label: "Board portal" },
    ...(role === "OWNER" || role === "ADMIN" ? [{ href: `/${slug}/settings`, label: "Settings" }] : []),
  ];
  return (
    <nav className="flex flex-col gap-0.5 px-2 py-2">
      {items.map((i) => {
        const active = i.exact ? path === i.href : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={clsx("rounded-lg px-3 py-2 text-sm", active ? "bg-brand-50 font-medium text-brand-800" : "text-stone-600 hover:bg-stone-100")}>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
