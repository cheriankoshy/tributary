import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { uniqueSlug } from "@/lib/orgs";
import { Submit } from "@/components/submit";

async function createOrg(fd: FormData) {
  "use server";
  const user = await requireUser();
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  if (!name) return;
  const org = await db.organization.create({
    data: { name, slug: await uniqueSlug(name), memberships: { create: { userId: user.id, role: "OWNER" } } },
  });
  redirect(`/${org.slug}/welcome`);
}

export function NewOrgForm() {
  return (
    <form action={createOrg} className="flex gap-2">
      <input className="input" name="name" placeholder="Organization name" required />
      <Submit>Create</Submit>
    </form>
  );
}
