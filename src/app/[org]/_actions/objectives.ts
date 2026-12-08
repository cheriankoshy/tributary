"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr, optNum, reqNum } from "@/lib/forms";
import { parseDate } from "@/lib/format";
import { isWithinLimit } from "@/lib/plans";
import { OKR_TEMPLATES } from "@/lib/templates";

/** Verifies optional foreign keys belong to the org; returns null for anything foreign. */
async function scopedRefs(orgId: string, fd: FormData) {
  const [strategyId, pillarId, parentId, teamId, ownerId] = ["strategyId", "pillarId", "parentId", "teamId", "ownerId"].map((k) => optStr(fd, k, 40));
  const [s, p, par, t, own] = await Promise.all([
    strategyId ? db.strategy.findFirst({ where: { id: strategyId, orgId } }) : null,
    pillarId ? db.pillar.findFirst({ where: { id: pillarId, strategy: { orgId } } }) : null,
    parentId ? db.objective.findFirst({ where: { id: parentId, orgId } }) : null,
    teamId ? db.team.findFirst({ where: { id: teamId, orgId } }) : null,
    ownerId ? db.membership.findFirst({ where: { userId: ownerId, orgId } }) : null,
  ]);
  return {
    strategyId: s?.id ?? p?.strategyId ?? null,
    pillarId: p?.id ?? null,
    parentId: par?.id ?? null,
    teamId: t?.id ?? null,
    ownerId: own?.userId ?? null,
  };
}

export async function createObjective(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const count = await db.objective.count({ where: { orgId: org.id } });
  if (!isWithinLimit(org.plan, "objectives", count)) redirect(`/${slug}/objectives?limit=objectives`);

  const template = OKR_TEMPLATES.find((t) => t.id === str(fd, "template"));
  const refs = await scopedRefs(org.id, fd);
  const o = await db.objective.create({
    data: {
      orgId: org.id,
      ...refs,
      title: str(fd, "title", 300) || template?.title || "Untitled objective",
      description: optStr(fd, "description") ?? template?.description ?? null,
      startDate: parseDate(fd.get("startDate")) ?? new Date(),
      dueDate: parseDate(fd.get("dueDate")),
      keyResults: template
        ? { create: template.keyResults.map((k) => ({ title: k.title, unit: k.unit, startValue: k.start, currentValue: k.start, targetValue: k.target })) }
        : undefined,
    },
  });
  await logActivity(org.id, user.id, `${user.name} added objective "${o.title}"`, `/${slug}/objectives/${o.id}`);
  const back = str(fd, "back");
  redirect(back.startsWith(`/${slug}`) ? back : `/${slug}/objectives/${o.id}`);
}

export async function updateObjective(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const id = str(fd, "id");
  const refs = await scopedRefs(org.id, fd);
  if (refs.parentId === id) refs.parentId = null;
  // Prevent alignment cycles: walk up from the proposed parent.
  let cursor = refs.parentId;
  for (let i = 0; cursor && i < 50; i++) {
    if (cursor === id) { refs.parentId = null; break; }
    cursor = (await db.objective.findUnique({ where: { id: cursor }, select: { parentId: true } }))?.parentId ?? null;
  }
  await db.objective.updateMany({
    where: { id, orgId: org.id },
    data: {
      ...refs,
      title: str(fd, "title", 300) || undefined,
      description: optStr(fd, "description"),
      startDate: parseDate(fd.get("startDate")) ?? undefined,
      dueDate: parseDate(fd.get("dueDate")),
    },
  });
  revalidatePath(`/${slug}/objectives/${id}`);
}

export async function deleteObjective(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.objective.deleteMany({ where: { id: str(fd, "id"), orgId: org.id } });
  redirect(`/${slug}/objectives`);
}

export async function addKeyResult(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const objectiveId = str(fd, "objectiveId");
  const o = await db.objective.findFirst({ where: { id: objectiveId, orgId: org.id } });
  if (!o) return;
  const start = reqNum(fd, "startValue");
  await db.keyResult.create({
    data: { objectiveId, title: str(fd, "title", 300) || "Key result", unit: str(fd, "unit", 20), startValue: start, currentValue: start, targetValue: reqNum(fd, "targetValue", 100) },
  });
  revalidatePath(`/${slug}/objectives/${objectiveId}`);
}

export async function updateKeyResult(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const id = str(fd, "id");
  await db.keyResult.updateMany({
    where: { id, objective: { orgId: org.id } },
    data: {
      title: str(fd, "title", 300) || undefined,
      unit: str(fd, "unit", 20),
      startValue: optNum(fd, "startValue") ?? undefined,
      targetValue: optNum(fd, "targetValue") ?? undefined,
    },
  });
  revalidatePath(`/${slug}/objectives`, "layout");
}

export async function deleteKeyResult(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.keyResult.deleteMany({ where: { id: str(fd, "id"), objective: { orgId: org.id } } });
  revalidatePath(`/${slug}/objectives`, "layout");
}

export async function checkIn(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const kr = await db.keyResult.findFirst({ where: { id: str(fd, "keyResultId"), objective: { orgId: org.id } }, include: { objective: true } });
  const value = optNum(fd, "value");
  if (!kr || value == null) return;
  const confidence = Math.max(1, Math.min(5, Math.round(reqNum(fd, "confidence", 3))));
  await db.$transaction([
    db.checkIn.create({ data: { keyResultId: kr.id, userId: user.id, value, confidence, note: optStr(fd, "note", 2000) } }),
    db.keyResult.update({ where: { id: kr.id }, data: { currentValue: value } }),
  ]);
  await logActivity(org.id, user.id, `${user.name} checked in on "${kr.title}": ${value}${kr.unit ? " " + kr.unit : ""}`, `/${slug}/objectives/${kr.objectiveId}`);
  revalidatePath(`/${slug}`, "layout");
}

export async function addComment(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "comment");
  const body = str(fd, "body", 4000);
  const entityType = str(fd, "entityType", 20);
  const entityId = str(fd, "entityId", 40);
  if (!body || !["objective", "strategy", "program", "grant"].includes(entityType)) return;
  await db.comment.create({ data: { orgId: org.id, userId: user.id, entityType, entityId, body } });
  const back = str(fd, "back");
  await logActivity(org.id, user.id, `${user.name} commented: "${body.slice(0, 80)}${body.length > 80 ? "…" : ""}"`, back || undefined);
  revalidatePath(back || `/${slug}`);
}

// ---------- Dependencies and blockers ----------

export async function addDependency(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const id = str(fd, "objectiveId", 40);
  const dep = str(fd, "dependsOnId", 40);
  const [a, b] = await Promise.all([db.objective.findFirst({ where: { id, orgId: org.id } }), db.objective.findFirst({ where: { id: dep, orgId: org.id } })]);
  if (a && b && a.id !== b.id) {
    // Refuse a direct cycle (B already depends on A)
    const reverse = await db.objectiveDependency.findFirst({ where: { objectiveId: b.id, dependsOnId: a.id } });
    if (!reverse)
      await db.objectiveDependency.upsert({
        where: { objectiveId_dependsOnId: { objectiveId: a.id, dependsOnId: b.id } },
        create: { orgId: org.id, objectiveId: a.id, dependsOnId: b.id, note: optStr(fd, "note", 1000) },
        update: { note: optStr(fd, "note", 1000) },
      });
  }
  revalidatePath(`/${slug}/objectives/${id}`);
}

export async function removeDependency(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.objectiveDependency.deleteMany({ where: { id: str(fd, "id", 40), orgId: org.id } });
  revalidatePath(`/${slug}/objectives/${str(fd, "objectiveId", 40)}`);
}

export async function addBlocker(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const id = str(fd, "objectiveId", 40);
  const o = await db.objective.findFirst({ where: { id, orgId: org.id } });
  const title = str(fd, "title", 300);
  if (o && title) {
    await db.blocker.create({ data: { orgId: org.id, objectiveId: o.id, title, detail: optStr(fd, "detail", 2000) } });
    await logActivity(org.id, user.id, `${user.name} flagged a blocker on "${o.title}"`, `/${slug}/objectives/${o.id}`);
  }
  revalidatePath(`/${slug}/objectives/${id}`);
}

export async function toggleBlocker(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const b = await db.blocker.findFirst({ where: { id: str(fd, "id", 40), orgId: org.id } });
  if (b) await db.blocker.update({ where: { id: b.id }, data: { resolved: !b.resolved, resolvedAt: b.resolved ? null : new Date() } });
  revalidatePath(`/${slug}/objectives/${b?.objectiveId ?? ""}`);
}
