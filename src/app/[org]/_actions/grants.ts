"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FunderType, GrantStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr, optNum } from "@/lib/forms";
import { parseDate } from "@/lib/format";
import { isWithinLimit } from "@/lib/plans";

const FUNDER_TYPES: FunderType[] = ["FOUNDATION", "GOVERNMENT", "CORPORATE", "INDIVIDUAL", "OTHER"];
const STATUSES: GrantStatus[] = ["PROSPECT", "APPLIED", "AWARDED", "DECLINED", "CLOSED"];

function funderData(fd: FormData) {
  const type = str(fd, "type") as FunderType;
  return {
    name: str(fd, "name", 200) || "Unnamed funder",
    type: FUNDER_TYPES.includes(type) ? type : "FOUNDATION",
    contactName: optStr(fd, "contactName", 200),
    email: optStr(fd, "email", 200),
    notes: optStr(fd, "notes"),
  };
}

export async function createFunder(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const f = await db.funder.create({ data: { orgId: org.id, ...funderData(fd) } });
  const back = str(fd, "back");
  redirect(back.startsWith(`/${slug}`) ? back : `/${slug}/grants/funders/${f.id}`);
}

export async function updateFunder(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const id = str(fd, "id");
  await db.funder.updateMany({ where: { id, orgId: org.id }, data: funderData(fd) });
  revalidatePath(`/${slug}/grants/funders/${id}`);
}

export async function deleteFunder(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.funder.deleteMany({ where: { id: str(fd, "id"), orgId: org.id } });
  redirect(`/${slug}/grants/funders`);
}

async function grantData(orgId: string, fd: FormData) {
  const [funderId, programId, objectiveId] = ["funderId", "programId", "objectiveId"].map((k) => optStr(fd, k, 40));
  const [f, p, o] = await Promise.all([
    funderId ? db.funder.findFirst({ where: { id: funderId, orgId } }) : null,
    programId ? db.program.findFirst({ where: { id: programId, orgId } }) : null,
    objectiveId ? db.objective.findFirst({ where: { id: objectiveId, orgId } }) : null,
  ]);
  const status = str(fd, "status") as GrantStatus;
  return {
    funderId: f?.id,
    programId: p?.id ?? null,
    objectiveId: o?.id ?? null,
    title: str(fd, "title", 300) || "Untitled grant",
    amount: optNum(fd, "amount") ?? 0,
    status: STATUSES.includes(status) ? status : "PROSPECT",
    applicationDue: parseDate(fd.get("applicationDue")),
    startDate: parseDate(fd.get("startDate")),
    endDate: parseDate(fd.get("endDate")),
    requirements: optStr(fd, "requirements"),
  };
}

export async function createGrant(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const count = await db.grant.count({ where: { orgId: org.id } });
  if (!isWithinLimit(org.plan, "grants", count)) redirect(`/${slug}/grants?limit=grants`);
  const data = await grantData(org.id, fd);
  let funderId = data.funderId;
  const newFunder = str(fd, "newFunder", 200);
  if (!funderId && newFunder) funderId = (await db.funder.create({ data: { orgId: org.id, name: newFunder } })).id;
  if (!funderId) redirect(`/${slug}/grants?error=funder`);
  const g = await db.grant.create({ data: { ...data, funderId, orgId: org.id } });
  await logActivity(org.id, user.id, `${user.name} added grant "${g.title}"`, `/${slug}/grants/${g.id}`);
  redirect(`/${slug}/grants/${g.id}`);
}

export async function updateGrant(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const id = str(fd, "id");
  const before = await db.grant.findFirst({ where: { id, orgId: org.id } });
  if (!before) return;
  const data = await grantData(org.id, fd);
  await db.grant.update({ where: { id }, data: { ...data, funderId: data.funderId ?? before.funderId } });
  if (before.status !== data.status) await logActivity(org.id, user.id, `"${before.title}" moved to ${data.status.toLowerCase()}`, `/${slug}/grants/${id}`);
  revalidatePath(`/${slug}/grants/${id}`);
}

export async function setGrantStatus(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const status = str(fd, "status") as GrantStatus;
  if (!STATUSES.includes(status)) return;
  const g = await db.grant.findFirst({ where: { id: str(fd, "id"), orgId: org.id } });
  if (!g) return;
  await db.grant.update({ where: { id: g.id }, data: { status } });
  await logActivity(org.id, user.id, `"${g.title}" moved to ${status.toLowerCase()}`, `/${slug}/grants/${g.id}`);
  revalidatePath(`/${slug}/grants`, "layout");
}

export async function deleteGrant(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.grant.deleteMany({ where: { id: str(fd, "id"), orgId: org.id } });
  redirect(`/${slug}/grants`);
}

export async function addDeliverable(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const grantId = str(fd, "grantId");
  const due = parseDate(fd.get("dueDate"));
  if (!due || !(await db.grant.findFirst({ where: { id: grantId, orgId: org.id } }))) return;
  await db.grantDeliverable.create({ data: { grantId, title: str(fd, "title", 300) || "Report", dueDate: due } });
  revalidatePath(`/${slug}/grants/${grantId}`);
}

export async function toggleDeliverable(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const d = await db.grantDeliverable.findFirst({ where: { id: str(fd, "id"), grant: { orgId: org.id } }, include: { grant: true } });
  if (!d) return;
  await db.grantDeliverable.update({ where: { id: d.id }, data: { completedAt: d.completedAt ? null : new Date() } });
  if (!d.completedAt) await logActivity(org.id, user.id, `${user.name} completed "${d.title}" for ${d.grant.title}`, `/${slug}/grants/${d.grantId}`);
  revalidatePath(`/${slug}`, "layout");
}

export async function deleteDeliverable(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.grantDeliverable.deleteMany({ where: { id: str(fd, "id"), grant: { orgId: org.id } } });
  revalidatePath(`/${slug}/grants`, "layout");
}
