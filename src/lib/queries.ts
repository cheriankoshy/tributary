import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { health, objectiveProgress, type Health } from "./progress";

export const objectiveInclude = {
  keyResults: { orderBy: { createdAt: "asc" } },
  team: true,
  pillar: true,
  children: { include: { keyResults: true, children: { include: { keyResults: true } } } },
} satisfies Prisma.ObjectiveInclude;

export type ObjectiveRow = Prisma.ObjectiveGetPayload<{ include: typeof objectiveInclude }> & {
  progress: number;
  health: Health;
};

export function withProgress<T extends Prisma.ObjectiveGetPayload<{ include: typeof objectiveInclude }>>(o: T): T & { progress: number; health: Health } {
  const progress = objectiveProgress(o);
  return { ...o, progress, health: health(progress, o.startDate, o.dueDate) };
}

export async function listObjectives(orgId: string, where: Prisma.ObjectiveWhereInput = {}) {
  const rows = await db.objective.findMany({
    where: { orgId, ...where },
    include: objectiveInclude,
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
  });
  return rows.map(withProgress);
}

export async function members(orgId: string) {
  const ms = await db.membership.findMany({ where: { orgId }, include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: "asc" } });
  return ms.map((m) => ({ ...m.user, role: m.role }));
}

export function healthSummary(rows: { health: Health }[]) {
  const s: Record<Health, number> = { on_track: 0, at_risk: 0, off_track: 0, done: 0, not_started: 0 };
  for (const r of rows) s[r.health]++;
  return s;
}

export async function upcomingDeliverables(orgId: string, days = 60) {
  const until = new Date(Date.now() + days * 864e5);
  return db.grantDeliverable.findMany({
    where: { completedAt: null, dueDate: { lte: until }, grant: { orgId, status: { in: ["AWARDED", "APPLIED"] } } },
    include: { grant: { include: { funder: true } } },
    orderBy: { dueDate: "asc" },
    take: 10,
  });
}

export async function upcomingApplications(orgId: string, days = 60) {
  const until = new Date(Date.now() + days * 864e5);
  return db.grant.findMany({
    where: { orgId, status: "PROSPECT", applicationDue: { gte: new Date(Date.now() - 864e5), lte: until } },
    include: { funder: true },
    orderBy: { applicationDue: "asc" },
    take: 10,
  });
}
