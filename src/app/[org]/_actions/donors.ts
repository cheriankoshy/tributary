"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr } from "@/lib/forms";
import { canStartAnalysis, recompute, signalsFor } from "@/lib/donors/store";
import { fillTemplate } from "@/lib/donors/signals";

const Meta = z.object({
  slug: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(200),
  fiscalYearEndMonth: z.number().int().min(1).max(12),
});

export async function createDataset(input: z.infer<typeof Meta>): Promise<{ id?: string; error?: string }> {
  const m = Meta.parse(input);
  const { org, user } = await requireCap(m.slug, "edit");
  const allowed = await canStartAnalysis(org.id, org.plan);
  if (!allowed.ok) return { error: `The free plan includes one donor file analysis per year. Your next one is available on ${allowed.next.toLocaleDateString("en-US", { dateStyle: "long" })}, or upgrade for unlimited analyses.` };
  const ds = await db.donorDataset.create({ data: { orgId: org.id, name: m.name, fiscalYearEndMonth: m.fiscalYearEndMonth, createdById: user.id } });
  return { id: ds.id };
}

const Row = z.tuple([
  z.string().trim().min(1).max(100), // donor id
  z.number().positive().finite().max(1e10), // amount
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // date
  z.string().max(100).nullable(), // channel
  z.boolean().nullable(), // recurring
  z.string().max(100).nullable(), // donor type
]);
const Chunk = z.object({ slug: z.string(), id: z.string().max(40), rows: z.array(Row).max(5000) });

export async function appendGifts(input: z.infer<typeof Chunk>): Promise<{ ok: boolean; error?: string }> {
  const c = Chunk.parse(input);
  const { org } = await requireCap(c.slug, "edit");
  const ds = await db.donorDataset.findFirst({ where: { id: c.id, orgId: org.id, status: "uploading" } });
  if (!ds) return { ok: false, error: "Upload not found or already finished." };
  await db.donorGift.createMany({
    data: c.rows.map(([donorId, amount, date, channel, recurring, donorType]) => ({ datasetId: ds.id, donorId, amount, date: new Date(`${date}T00:00:00Z`), channel, recurring, donorType })),
  });
  return { ok: true };
}

export async function finishDataset(input: { slug: string; id: string }): Promise<{ ok: boolean; error?: string }> {
  const { org, user } = await requireCap(input.slug, "edit");
  const ds = await db.donorDataset.findFirst({ where: { id: input.id, orgId: org.id } });
  if (!ds) return { ok: false, error: "Upload not found." };
  await recompute(ds.id);
  const after = await db.donorDataset.findUniqueOrThrow({ where: { id: ds.id } });
  if (after.status !== "ready") return { ok: false, error: after.error ?? "Analysis failed." };
  await logActivity(org.id, user.id, `${user.name} analyzed donor file "${ds.name}"`, `/${input.slug}/development/donors/${ds.id}`);
  revalidatePath(`/${input.slug}/development`);
  return { ok: true };
}

export async function saveExpenses(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const { org } = await requireCap(slug, "edit");
  const ds = await db.donorDataset.findFirst({ where: { id, orgId: org.id } });
  if (!ds) redirect(`/${slug}/development`);
  const expenses: Record<string, number> = {};
  for (const [k, v] of fd.entries()) {
    const m = /^exp_(\d{4})$/.exec(k);
    const n = Number(String(v).replace(/[$,\s]/g, ""));
    if (m && Number.isFinite(n) && n > 0) expenses[m[1]] = n;
  }
  await db.donorDataset.update({ where: { id: ds.id }, data: { expenses } });
  await recompute(ds.id);
  revalidatePath(`/${slug}/development/donors/${ds.id}`);
  redirect(`/${slug}/development/donors/${ds.id}#roi`);
}

export async function deleteDataset(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const { org, user } = await requireCap(slug, "edit");
  const ds = await db.donorDataset.findFirst({ where: { id, orgId: org.id } });
  if (ds) {
    await db.donorDataset.delete({ where: { id: ds.id } });
    await logActivity(org.id, user.id, `${user.name} deleted donor file "${ds.name}"`);
  }
  revalidatePath(`/${slug}/development`);
  redirect(`/${slug}/development`);
}

export async function loadSampleDataset(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const { sampleGifts } = await import("@/lib/donors/sample");
  // Sample gifts run through today so the scorecard's signals look current
  const today = new Date().toISOString().slice(0, 10);
  const gifts = sampleGifts({ startYear: new Date().getUTCFullYear() - 6 }).filter((g) => g.date <= today);
  const ds = await db.donorDataset.create({ data: { orgId: org.id, name: "Sample donor file (demo data)", isSample: true, createdById: user.id } });
  for (let i = 0; i < gifts.length; i += 5000) {
    await db.donorGift.createMany({ data: gifts.slice(i, i + 5000).map((g) => ({ datasetId: ds.id, donorId: g.donorId, amount: g.amount, date: new Date(`${g.date}T00:00:00Z`), channel: g.channel, recurring: g.recurring, donorType: g.donorType })) });
  }
  await recompute(ds.id);
  revalidatePath(`/${slug}/development`);
  redirect(`/${slug}/development/donors/${ds.id}`);
}

/** Creates follow-up tasks for donors on a scorecard action list. */
export async function createFollowups(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  const datasetId = str(fd, "datasetId", 40);
  const key = str(fd, "listKey", 40);
  const back = `/${slug}/development/scorecard?dataset=${datasetId}#list-${key}`;
  if (org.plan === "FREE") redirect(back);
  const ds = await db.donorDataset.findFirst({ where: { id: datasetId, orgId: org.id } });
  if (!ds) redirect(`/${slug}/development`);
  const signals = await signalsFor(ds);
  const list = signals?.lists.find((l) => l.key === key);
  if (!list) redirect(back);
  const chosen = new Set(fd.getAll("donor").map(String));
  const donors = fd.get("all") === "1" ? list.donors : list.donors.filter((d) => chosen.has(d.donorId));
  const existing = await db.task.findMany({ where: { orgId: org.id, donorRef: { in: donors.map((d) => d.donorId) }, status: { not: "DONE" } }, select: { donorRef: true } });
  const skip = new Set(existing.map((t) => t.donorRef));
  const assignee = optStr(fd, "assigneeId", 40);
  const assigneeId = assignee ? (await db.membership.findFirst({ where: { orgId: org.id, userId: assignee } }))?.userId ?? null : null;
  const objective = optStr(fd, "objectiveId", 40);
  const objectiveId = objective ? (await db.objective.findFirst({ where: { id: objective, orgId: org.id } }))?.id ?? null : null;
  const due = new Date(Date.now() + list.dueInDays * 864e5);
  const rows = donors.filter((d) => !skip.has(d.donorId)).map((d) => ({ orgId: org.id, title: fillTemplate(list.taskTemplate, d, list.key).slice(0, 300), donorRef: d.donorId, actionKey: list.key, assigneeId, objectiveId, dueDate: due }));
  if (rows.length) {
    await db.task.createMany({ data: rows });
    await logActivity(org.id, user.id, `${user.name} planned ${rows.length} follow-up${rows.length > 1 ? "s" : ""}: ${list.title.toLowerCase()}`, `/${slug}/work`);
  }
  revalidatePath(`/${slug}/development/scorecard`);
  redirect(back);
}
