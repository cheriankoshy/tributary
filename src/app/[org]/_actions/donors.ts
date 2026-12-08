"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str } from "@/lib/forms";
import { canStartAnalysis, recompute } from "@/lib/donors/store";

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
  const gifts = sampleGifts({ startYear: new Date().getUTCFullYear() - 6 });
  const ds = await db.donorDataset.create({ data: { orgId: org.id, name: "Sample donor file (demo data)", isSample: true, createdById: user.id } });
  for (let i = 0; i < gifts.length; i += 5000) {
    await db.donorGift.createMany({ data: gifts.slice(i, i + 5000).map((g) => ({ datasetId: ds.id, donorId: g.donorId, amount: g.amount, date: new Date(`${g.date}T00:00:00Z`), channel: g.channel, recurring: g.recurring, donorType: g.donorType })) });
  }
  await recompute(ds.id);
  revalidatePath(`/${slug}/development`);
  redirect(`/${slug}/development/donors/${ds.id}`);
}
