import "server-only";
import { db } from "./db";

/** Select options used by objective/program/grant forms, all scoped to one org. */
export async function formOptions(orgId: string) {
  const [strategies, pillars, objectives, teams, ms, programs, funders] = await Promise.all([
    db.strategy.findMany({ where: { orgId, status: { not: "ARCHIVED" } }, select: { id: true, name: true }, orderBy: { startDate: "desc" } }),
    db.pillar.findMany({ where: { strategy: { orgId, status: { not: "ARCHIVED" } } }, include: { strategy: { select: { name: true } } }, orderBy: { position: "asc" } }),
    db.objective.findMany({ where: { orgId }, select: { id: true, title: true }, orderBy: { title: "asc" } }),
    db.team.findMany({ where: { orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.membership.findMany({ where: { orgId }, include: { user: { select: { id: true, name: true } } } }),
    db.program.findMany({ where: { orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.funder.findMany({ where: { orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return {
    strategies,
    pillars: pillars.map((p) => ({ id: p.id, name: p.name, strategyName: p.strategy.name })),
    objectives,
    teams,
    people: ms.map((m) => ({ id: m.user.id, name: m.user.name })),
    programs,
    funders,
  };
}
