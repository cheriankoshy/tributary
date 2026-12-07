import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Wordmark } from "@/components/logo";
import { NewOrgForm } from "./new-org";

export const metadata = { title: "Your organizations" };

export default async function Home() {
  const user = await requireUser();
  const memberships = await db.membership.findMany({ where: { userId: user.id }, include: { org: true }, orderBy: { createdAt: "asc" } });
  if (memberships.length === 1) redirect(`/${memberships[0].org.slug}`);
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <Wordmark />
      <h1 className="mt-8 text-xl font-semibold">Your organizations</h1>
      <div className="mt-4 space-y-2">
        {memberships.map((m) => (
          <Link key={m.id} href={`/${m.org.slug}`} className="card flex items-center justify-between p-4 hover:border-brand-300">
            <span className="font-medium">{m.org.name}</span>
            <span className="text-xs text-stone-500">{m.role.toLowerCase()}</span>
          </Link>
        ))}
      </div>
      <div className="card mt-8 p-5">
        <h2 className="mb-3 font-medium">Create another organization</h2>
        <NewOrgForm />
      </div>
    </div>
  );
}
