import "server-only";
import { db } from "@/lib/db";
import { analyze, type Gift } from "./analyze";
import { computeSignals, type Signals } from "./signals";
import type { PlanTier } from "@prisma/client";

/** Free tier: one donor-file analysis per rolling 12 months. */
export async function canStartAnalysis(orgId: string, plan: PlanTier) {
  if (plan !== "FREE") return { ok: true as const };
  const since = new Date(Date.now() - 365 * 864e5);
  const last = await db.donorDataset.findFirst({ where: { orgId, createdAt: { gte: since }, status: "ready", isSample: false }, orderBy: { createdAt: "desc" } });
  if (!last) return { ok: true as const };
  const next = new Date(last.createdAt.getTime() + 365 * 864e5);
  return { ok: false as const, next };
}

export async function loadGifts(datasetId: string): Promise<Gift[]> {
  const rows = await db.donorGift.findMany({ where: { datasetId }, select: { donorId: true, amount: true, date: true, channel: true, recurring: true, donorType: true } });
  return rows.map((r) => ({ donorId: r.donorId, amount: r.amount, date: r.date.toISOString().slice(0, 10), channel: r.channel, recurring: r.recurring, donorType: r.donorType }));
}

export function expensesOf(json: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  if (json && typeof json === "object") for (const [k, v] of Object.entries(json as Record<string, unknown>)) if (Number(v) > 0) out[Number(k)] = Number(v);
  return out;
}

export async function recompute(datasetId: string) {
  const ds = await db.donorDataset.findUniqueOrThrow({ where: { id: datasetId } });
  const gifts = await loadGifts(datasetId);
  try {
    const analysis = analyze(gifts, { fiscalYearEndMonth: ds.fiscalYearEndMonth, expenses: expensesOf(ds.expenses) });
    await db.donorDataset.update({
      where: { id: datasetId },
      data: {
        analysis: JSON.parse(JSON.stringify(analysis)),
        signals: JSON.parse(JSON.stringify(computeSignals(gifts, { fiscalYearEndMonth: ds.fiscalYearEndMonth }))),
        status: "ready",
        error: null,
        giftCount: gifts.length,
        hasChannel: gifts.some((g) => g.channel),
        hasRecurring: gifts.some((g) => g.recurring !== null && g.recurring !== undefined),
        hasDonorType: gifts.some((g) => g.donorType),
      },
    });
  } catch (e) {
    await db.donorDataset.update({ where: { id: datasetId }, data: { status: "error", error: e instanceof Error ? e.message : "Analysis failed" } });
  }
}

/** Signals are stored with the dataset; older datasets get them computed on first view. */
export async function signalsFor(ds: { id: string; fiscalYearEndMonth: number; signals: unknown }): Promise<Signals | null> {
  if (ds.signals) return ds.signals as Signals;
  const s = computeSignals(await loadGifts(ds.id), { fiscalYearEndMonth: ds.fiscalYearEndMonth });
  if (s) await db.donorDataset.update({ where: { id: ds.id }, data: { signals: JSON.parse(JSON.stringify(s)) } });
  return s;
}
