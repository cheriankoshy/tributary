"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr } from "@/lib/forms";
import { parseDate } from "@/lib/format";
import { isWithinLimit } from "@/lib/plans";

export async function createStrategy(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const count = await db.strategy.count({ where: { orgId: org.id, status: { not: "ARCHIVED" } } });
  if (!isWithinLimit(org.plan, "strategies", count)) redirect(`/${slug}/strategy?limit=strategies`);
  const start = parseDate(fd.get("startDate")) ?? new Date();
  const end = parseDate(fd.get("endDate")) ?? new Date(start.getTime() + 3 * 365 * 864e5);
  const pillars = str(fd, "pillars", 2000).split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const colors = ["#2b978c", "#e0793a", "#6366f1", "#d946ef", "#0ea5e9", "#84cc16", "#f43f5e", "#a16207"];
  const s = await db.strategy.create({
    data: {
      orgId: org.id,
      name: str(fd, "name", 200) || "Strategic plan",
      vision: optStr(fd, "vision"),
      startDate: start,
      endDate: end,
      pillars: { create: pillars.map((name, i) => ({ name, position: i, color: colors[i % colors.length] })) },
    },
  });
  await logActivity(org.id, user.id, `${user.name} created the plan "${s.name}"`, `/${slug}/strategy/${s.id}`);
  redirect(`/${slug}/strategy/${s.id}`);
}

export async function updateStrategy(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const id = str(fd, "id");
  const status = str(fd, "status");
  await db.strategy.updateMany({
    where: { id, orgId: org.id },
    data: {
      name: str(fd, "name", 200) || undefined,
      vision: optStr(fd, "vision"),
      startDate: parseDate(fd.get("startDate")) ?? undefined,
      endDate: parseDate(fd.get("endDate")) ?? undefined,
      status: status === "DRAFT" || status === "ACTIVE" || status === "ARCHIVED" ? status : undefined,
    },
  });
  revalidatePath(`/${slug}/strategy/${id}`);
}

export async function addPillar(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const strategyId = str(fd, "strategyId");
  const strategy = await db.strategy.findFirst({ where: { id: strategyId, orgId: org.id }, include: { _count: { select: { pillars: true } } } });
  if (!strategy) return;
  await db.pillar.create({
    data: { strategyId, name: str(fd, "name", 200) || "New priority", description: optStr(fd, "description"), color: str(fd, "color", 9) || "#2b978c", position: strategy._count.pillars },
  });
  revalidatePath(`/${slug}/strategy/${strategyId}`);
}

export async function updatePillar(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const id = str(fd, "id");
  await db.pillar.updateMany({
    where: { id, strategy: { orgId: org.id } },
    data: { name: str(fd, "name", 200) || undefined, description: optStr(fd, "description"), color: str(fd, "color", 9) || undefined },
  });
  revalidatePath(`/${slug}/strategy`, "layout");
}

export async function deletePillar(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.pillar.deleteMany({ where: { id: str(fd, "id"), strategy: { orgId: org.id } } });
  revalidatePath(`/${slug}/strategy`, "layout");
}

export async function deleteStrategy(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "admin");
  await db.strategy.deleteMany({ where: { id: str(fd, "id"), orgId: org.id } });
  redirect(`/${slug}/strategy`);
}

