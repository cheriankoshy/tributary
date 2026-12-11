"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import type { PlanTier, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr } from "@/lib/forms";
import { PLANS } from "@/lib/plans";
import { billingMode } from "@/lib/billing";

const ROLES: Role[] = ["OWNER", "ADMIN", "MEMBER", "BOARD", "VIEWER"];

export async function updateOrg(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "admin");
  await db.organization.update({ where: { id: org.id }, data: { name: str(fd, "name", 120) || org.name, mission: optStr(fd, "mission", 1000) } });
  revalidatePath(`/${slug}`, "layout");
}

export async function addTeam(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "admin");
  const name = str(fd, "name", 80);
  if (!name) return;
  await db.team.upsert({ where: { orgId_name: { orgId: org.id, name } }, update: {}, create: { orgId: org.id, name, color: str(fd, "color", 9) || "#2b978c" } });
  revalidatePath(`/${slug}/settings`);
}

export async function deleteTeam(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "admin");
  await db.team.deleteMany({ where: { id: str(fd, "id"), orgId: org.id } });
  revalidatePath(`/${slug}/settings`);
}

export async function invite(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user, role: myRole } = await requireCap(slug, "admin");
  const email = str(fd, "email", 200).toLowerCase();
  let role = str(fd, "role") as Role;
  if (!ROLES.includes(role) || (role === "OWNER" && myRole !== "OWNER")) role = "MEMBER";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(`/${slug}/settings/members?error=email`);
  const [memberCount, pendingCount] = await Promise.all([
    db.membership.count({ where: { orgId: org.id } }),
    db.invitation.count({ where: { orgId: org.id, acceptedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  if (memberCount + pendingCount >= PLANS[org.plan].limits.members) redirect(`/${slug}/settings/members?limit=members`);
  await db.invitation.create({ data: { orgId: org.id, email, role, token: randomBytes(24).toString("base64url"), expiresAt: new Date(Date.now() + 14 * 864e5) } });
  await logActivity(org.id, user.id, `${user.name} invited ${email} as ${role.toLowerCase()}`);
  revalidatePath(`/${slug}/settings/members`);
}

export async function revokeInvite(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "admin");
  await db.invitation.deleteMany({ where: { id: str(fd, "id"), orgId: org.id } });
  revalidatePath(`/${slug}/settings/members`);
}

export async function changeRole(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user, role: myRole } = await requireCap(slug, "admin");
  const userId = str(fd, "userId");
  const role = str(fd, "role") as Role;
  if (!ROLES.includes(role)) return;
  const target = await db.membership.findFirst({ where: { orgId: org.id, userId } });
  if (!target) return;
  // Only owners can grant or remove the owner role, and an org must keep at least one owner.
  if ((role === "OWNER" || target.role === "OWNER") && myRole !== "OWNER") redirect(`/${slug}/settings/members?error=owner`);
  if (target.role === "OWNER" && role !== "OWNER" && (await db.membership.count({ where: { orgId: org.id, role: "OWNER" } })) <= 1) redirect(`/${slug}/settings/members?error=lastowner`);
  await db.membership.update({ where: { id: target.id }, data: { role } });
  await logActivity(org.id, user.id, `${user.name} changed a member's role to ${role.toLowerCase()}`);
  revalidatePath(`/${slug}/settings/members`);
}

export async function removeMember(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, role: myRole } = await requireCap(slug, "admin");
  const target = await db.membership.findFirst({ where: { orgId: org.id, userId: str(fd, "userId") } });
  if (!target) return;
  if (target.role === "OWNER" && myRole !== "OWNER") redirect(`/${slug}/settings/members?error=owner`);
  if (target.role === "OWNER" && (await db.membership.count({ where: { orgId: org.id, role: "OWNER" } })) <= 1) redirect(`/${slug}/settings/members?error=lastowner`);
  await db.membership.delete({ where: { id: target.id } });
  revalidatePath(`/${slug}/settings/members`);
}

export async function changePlan(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "billing");
  const tier = str(fd, "tier") as PlanTier;
  if (!(tier in PLANS)) return;
  if (billingMode() !== "manual") redirect(`/${slug}/settings/billing?error=billing`);
  await db.organization.update({ where: { id: org.id }, data: { plan: tier } });
  await logActivity(org.id, user.id, `${user.name} switched to the ${PLANS[tier].name} plan`);
  revalidatePath(`/${slug}`, "layout");
}

export async function testAi(fd: FormData) {
  const slug = str(fd, "slug");
  await requireCap(slug, "admin");
  const { pingAi } = await import("@/lib/ai");
  const r = await pingAi();
  const q = r.ok ? `aitest=${encodeURIComponent(`OK: ${r.label} answered in ${(r.ms / 1000).toFixed(1)} seconds.`)}` : `aitest=${encodeURIComponent(r.message)}&aidetail=${encodeURIComponent(r.detail.slice(0, 400))}`;
  redirect(`/${slug}/settings?${q}`);
}
