"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr, optNum } from "@/lib/forms";
import { parseDate } from "@/lib/format";
import { isWithinLimit } from "@/lib/plans";
import { metricValue } from "@/lib/metrics";

async function refs(orgId: string, fd: FormData) {
  const teamId = optStr(fd, "teamId", 40);
  const pillarId = optStr(fd, "pillarId", 40);
  const [t, p] = await Promise.all([
    teamId ? db.team.findFirst({ where: { id: teamId, orgId } }) : null,
    pillarId ? db.pillar.findFirst({ where: { id: pillarId, strategy: { orgId } } }) : null,
  ]);
  return { teamId: t?.id ?? null, pillarId: p?.id ?? null };
}

function logicModel(fd: FormData) {
  return {
    description: optStr(fd, "description"),
    budget: optNum(fd, "budget"),
    inputs: optStr(fd, "inputs"),
    activities: optStr(fd, "activities"),
    outputs: optStr(fd, "outputs"),
    outcomes: optStr(fd, "outcomes"),
    impact: optStr(fd, "impact"),
  };
}

export async function createProgram(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const count = await db.program.count({ where: { orgId: org.id } });
  if (!isWithinLimit(org.plan, "programs", count)) redirect(`/${slug}/programs?limit=programs`);
  const p = await db.program.create({ data: { orgId: org.id, name: str(fd, "name", 200) || "New program", ...logicModel(fd), ...(await refs(org.id, fd)) } });
  await logActivity(org.id, user.id, `${user.name} added program "${p.name}"`, `/${slug}/programs/${p.id}`);
  redirect(`/${slug}/programs/${p.id}`);
}

export async function updateProgram(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const id = str(fd, "id");
  await db.program.updateMany({
    where: { id, orgId: org.id },
    data: { name: str(fd, "name", 200) || undefined, active: str(fd, "active") !== "0", ...logicModel(fd), ...(await refs(org.id, fd)) },
  });
  revalidatePath(`/${slug}/programs/${id}`);
}

export async function deleteProgram(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.program.deleteMany({ where: { id: str(fd, "id"), orgId: org.id } });
  redirect(`/${slug}/programs`);
}

export async function addMetric(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const programId = str(fd, "programId");
  if (!(await db.program.findFirst({ where: { id: programId, orgId: org.id } }))) return;
  const kind = str(fd, "kind");
  await db.programMetric.create({
    data: {
      programId,
      name: str(fd, "name", 200) || "Metric",
      kind: kind === "OUTCOME" || kind === "IMPACT" ? kind : "OUTPUT",
      unit: str(fd, "unit", 20),
      target: optNum(fd, "target"),
      cumulative: str(fd, "cumulative") !== "0",
    },
  });
  revalidatePath(`/${slug}/programs/${programId}`);
}

export async function deleteMetric(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.programMetric.deleteMany({ where: { id: str(fd, "id"), program: { orgId: org.id } } });
  revalidatePath(`/${slug}/programs`, "layout");
}

/** Pushes a metric's current value into its linked key result, if any. */
async function syncKeyResult(metricId: string) {
  const m = await db.programMetric.findUnique({ where: { id: metricId }, include: { entries: true, keyResult: true } });
  if (m?.keyResult) await db.keyResult.update({ where: { id: m.keyResult.id }, data: { currentValue: metricValue(m) } });
}

export async function addEntry(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const m = await db.programMetric.findFirst({ where: { id: str(fd, "metricId"), program: { orgId: org.id } }, include: { program: true } });
  const value = optNum(fd, "value");
  if (!m || value == null) return;
  await db.metricEntry.create({ data: { metricId: m.id, value, date: parseDate(fd.get("date")) ?? new Date(), note: optStr(fd, "note", 1000) } });
  await syncKeyResult(m.id);
  await logActivity(org.id, user.id, `${user.name} recorded ${value} ${m.unit} for "${m.name}" (${m.program.name})`, `/${slug}/programs/${m.programId}`);
  revalidatePath(`/${slug}`, "layout");
}

export async function linkMetricToKr(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  const m = await db.programMetric.findFirst({ where: { id: str(fd, "metricId"), program: { orgId: org.id } } });
  if (!m) return;
  const krId = optStr(fd, "keyResultId", 40);
  await db.keyResult.updateMany({ where: { programMetricId: m.id }, data: { programMetricId: null } });
  if (krId) {
    const kr = await db.keyResult.findFirst({ where: { id: krId, objective: { orgId: org.id } } });
    if (kr) {
      await db.keyResult.update({ where: { id: kr.id }, data: { programMetricId: m.id } });
      await syncKeyResult(m.id);
    }
  }
  revalidatePath(`/${slug}`, "layout");
}
