import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { requireUser } from "./auth";

export type Capability = "view" | "comment" | "edit" | "admin" | "billing";

const CAPS: Record<Role, Capability[]> = {
  OWNER: ["view", "comment", "edit", "admin", "billing"],
  ADMIN: ["view", "comment", "edit", "admin"],
  MEMBER: ["view", "comment", "edit"],
  BOARD: ["view", "comment"],
  VIEWER: ["view"],
};

export function can(role: Role, cap: Capability) {
  return CAPS[role].includes(cap);
}

/** Resolves the org from its slug and checks the current user belongs to it. */
export const getOrgContext = cache(async (slug: string) => {
  const user = await requireUser();
  const membership = await db.membership.findFirst({
    where: { userId: user.id, org: { slug } },
    include: { org: true },
  });
  if (!membership) notFound();
  return { user, org: membership.org, role: membership.role };
});

/** For server actions: like getOrgContext but also enforces a capability. */
export async function requireCap(slug: string, cap: Capability) {
  const ctx = await getOrgContext(slug);
  if (!can(ctx.role, cap)) redirect(`/${slug}?denied=1`);
  return ctx;
}

export async function logActivity(orgId: string, userId: string | null, summary: string, href?: string) {
  await db.activity.create({ data: { orgId, userId, summary, href } });
}
