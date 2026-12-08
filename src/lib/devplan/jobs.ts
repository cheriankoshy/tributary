import "server-only";
import type { Organization } from "@prisma/client";
import { db } from "../db";
import { aiEnabled, AiUnavailable } from "../ai";
import type { Analysis } from "../donors/analyze";
import { findings as computeFindings } from "../donors/findings";
import { PlanSchema, type Interview, type Plan } from "./types";
import { applyConstraints, generatePlan } from "./playbook";
import { draftPlan, readPriorPlan, revisePlan, proposeOkrs, type OkrProposal, type OrgContext } from "./ai";
import { fallbackOkrs } from "./okrs";

/** Background AI work runs after the response is sent; a job older than this is treated as failed. */
export const JOB_TIMEOUT_MS = 6 * 60 * 1000;

export const JOB_LABEL: Record<string, string> = {
  reading: "Reading your previous plan",
  drafting: "Drafting your development plan",
  revising: "Revising the plan",
  building: "Building OKRs and connecting them to your organization's plan",
};

export function jobState(p: { job: string | null; jobStartedAt: Date | null }) {
  if (!p.job) return null;
  const stale = !p.jobStartedAt || Date.now() - p.jobStartedAt.getTime() > JOB_TIMEOUT_MS;
  return { job: p.job, label: JOB_LABEL[p.job] ?? "Working", stale };
}

export async function startJob(planId: string, job: keyof typeof JOB_LABEL) {
  await db.devPlan.update({ where: { id: planId }, data: { job, jobStartedAt: new Date(), aiError: null } });
}

function friendly(e: unknown) {
  if (e instanceof AiUnavailable) return e.message;
  const msg = e instanceof Error ? e.message : String(e);
  if (/rate|overloaded|529|429/i.test(msg)) return "The AI service is busy right now. Try again in a minute.";
  return "The AI couldn't finish this time. Try again, and if it keeps happening let us know.";
}

/** Runs a job and always clears it, recording a readable error on failure. */
export async function runJob(planId: string, fn: () => Promise<void>) {
  try {
    await fn();
    await db.devPlan.update({ where: { id: planId }, data: { job: null, jobStartedAt: null } });
  } catch (e) {
    console.error(`Development plan job failed (${planId})`, e);
    await db.devPlan.update({ where: { id: planId }, data: { job: null, jobStartedAt: null, aiError: friendly(e) } }).catch(() => {});
  }
}

export async function loadAnalysis(orgId: string, datasetId?: string | null) {
  if (!datasetId) return null;
  const ds = await db.donorDataset.findFirst({ where: { id: datasetId, orgId, status: "ready" } });
  return (ds?.analysis as unknown as Analysis) ?? null;
}

export function interviewOf(p: { interview: unknown; priorPlanText: string | null; followups: unknown }): Interview {
  return { ...(p.interview as Interview), excludedStreams: (p.interview as Interview).excludedStreams ?? [], priorPlanText: p.priorPlanText ?? undefined, followups: (p.followups as { q: string; a: string }[] | null) ?? undefined };
}

/** Builds the plan: AI-written when available, otherwise (or on failure) the rule-based playbook. */
export async function generate(org: Organization, planId: string) {
  const p = await db.devPlan.findUniqueOrThrow({ where: { id: planId } });
  const iv = interviewOf(p);
  const analysis = await loadAnalysis(org.id, p.donorDatasetId);
  const fs = analysis ? computeFindings(analysis) : [];
  const baseline = generatePlan(iv, analysis, fs);
  let content: Plan = baseline;
  let generatedBy = "playbook";
  let aiError: string | null = null;
  if (aiEnabled()) {
    try {
      content = applyConstraints(await draftPlan({ orgId: org.id, plan: org.plan }, iv, analysis, fs, baseline), iv.excludedStreams ?? []);
      generatedBy = "ai";
    } catch (e) {
      if (!(e instanceof AiUnavailable)) console.error("AI plan draft failed", e);
      aiError = `${friendly(e)} This draft comes from the built-in playbook instead.`;
    }
  }
  await db.devPlan.update({ where: { id: p.id }, data: { content, generatedBy, aiError, status: "ready", name: content.title.slice(0, 200) } });
}

export async function readPrior(org: Organization, planId: string, input: { text?: string; pdfBase64?: string }) {
  const p = await db.devPlan.findUniqueOrThrow({ where: { id: planId } });
  const iv = interviewOf(p);
  try {
    const read = await readPriorPlan({ orgId: org.id, plan: org.plan }, input, iv);
    const summaryText = [`Summary: ${read.summary}`, `Goals: ${read.goals.join("; ")}`, `Strategies: ${read.strategies.join("; ")}`, `Results: ${read.results.join("; ")}`].join("\n");
    const followups = read.followupQuestions.slice(0, 5).map((q) => ({ q, a: "" }));
    await db.devPlan.update({
      where: { id: p.id },
      data: { priorPlanText: [input.text, input.pdfBase64 ? `[From uploaded PDF]\n${summaryText}` : null].filter(Boolean).join("\n\n") || summaryText, followups, status: followups.length ? "followups" : p.status },
    });
    if (followups.length) return;
  } catch (e) {
    if (!(e instanceof AiUnavailable)) console.error("Prior plan read failed", e);
  }
  await generate(org, planId);
}

export async function revise(org: Organization, planId: string, instruction: string) {
  const p = await db.devPlan.findUniqueOrThrow({ where: { id: planId } });
  const iv = interviewOf(p);
  const analysis = await loadAnalysis(org.id, p.donorDatasetId);
  const current = PlanSchema.parse(p.content);
  const next = applyConstraints(await revisePlan({ orgId: org.id, plan: org.plan }, current, instruction, analysis, iv), iv.excludedStreams ?? []);
  await db.devPlan.update({ where: { id: p.id }, data: { content: next, generatedBy: "ai", name: next.title.slice(0, 200) } });
}

// ---------- OKRs ----------

export async function orgContext(orgId: string, strategyId: string | null): Promise<OrgContext> {
  const [strategy, objectives, teams] = await Promise.all([
    strategyId ? db.strategy.findFirst({ where: { id: strategyId, orgId }, include: { pillars: { orderBy: { position: "asc" } } } }) : null,
    db.objective.findMany({ where: { orgId }, include: { pillar: true, team: true, keyResults: { select: { title: true } } }, orderBy: { createdAt: "asc" }, take: 120 }),
    db.team.findMany({ where: { orgId }, select: { name: true } }),
  ]);
  return {
    strategy: strategy && { name: strategy.name, vision: strategy.vision, pillars: strategy.pillars.map((p) => ({ id: p.id, name: p.name, description: p.description })) },
    objectives: objectives.map((o) => ({ id: o.id, title: o.title, description: o.description, pillar: o.pillar?.name ?? null, team: o.team?.name ?? null, keyResults: o.keyResults.map((k) => k.title), fromDevPlan: Boolean(o.devPlanId) })),
    teams: teams.map((t) => t.name),
  };
}

/** Turns an approved plan into objectives, key results, tasks, dependencies and blockers. */
export async function buildOkrs(org: Organization, planId: string, opts: { strategyId: string | null; userId: string }) {
  const p = await db.devPlan.findUniqueOrThrow({ where: { id: planId } });
  const plan = PlanSchema.parse(p.content);
  const iv = interviewOf(p);
  const ctx = await orgContext(org.id, opts.strategyId);
  let proposal = fallbackOkrs(plan);
  let aiNote: string | null = null;
  if (aiEnabled()) {
    try {
      proposal = await proposeOkrs({ orgId: org.id, plan: org.plan }, plan, iv, ctx);
    } catch (e) {
      if (!(e instanceof AiUnavailable)) console.error("AI OKR proposal failed", e);
      aiNote = `${friendly(e)} OKRs were built straight from the plan instead, without cross-plan alignment.`;
    }
  }
  await commitOkrs(org.id, planId, proposal, { strategyId: opts.strategyId, horizon: iv.horizon ?? 1, plan, ctx, userId: opts.userId });
  await db.devPlan.update({ where: { id: planId }, data: { approvedAt: new Date(), strategyId: opts.strategyId, alignment: proposal.alignment, aiError: aiNote } });
}

export async function commitOkrs(
  orgId: string,
  planId: string,
  proposal: OkrProposal,
  o: { strategyId: string | null; horizon: number; plan: Plan; ctx: OrgContext; userId: string },
) {
  const pillarIds = new Set(o.ctx.strategy?.pillars.map((x) => x.id) ?? []);
  const existingIds = new Set(o.ctx.objectives.filter((x) => !x.fromDevPlan).map((x) => x.id));
  const teams = await db.team.findMany({ where: { orgId } });
  const teamId = (name: string | null) => (name ? teams.find((t) => t.name.toLowerCase() === name.toLowerCase())?.id ?? null : null);
  const start = new Date();
  const due = new Date(start);
  due.setFullYear(due.getFullYear() + (o.horizon === 3 ? 3 : 1));
  const byQuarter = (q: number | null) => {
    if (!q || q < 1 || q > 4) return null;
    const d = new Date(start);
    d.setMonth(d.getMonth() + q * 3);
    return d;
  };
  const num = (n: number) => (Number.isFinite(n) ? n : 0);

  await db.$transaction(
    async (tx) => {
      // Rebuilding replaces what this plan created before
      await tx.objective.deleteMany({ where: { orgId, devPlanId: planId } });
      const goal = await tx.objective.create({
        data: {
          orgId,
          devPlanId: planId,
          strategyId: o.strategyId,
          parentId: proposal.goalObjective.alignToObjectiveId && existingIds.has(proposal.goalObjective.alignToObjectiveId) ? proposal.goalObjective.alignToObjectiveId : null,
          ownerId: o.userId,
          title: proposal.goalObjective.title.slice(0, 300),
          description: proposal.goalObjective.description.slice(0, 5000),
          startDate: start,
          dueDate: due,
          keyResults: { create: [{ title: "Contributed revenue", unit: "$", startValue: o.plan.goal.baseline, currentValue: o.plan.goal.baseline, targetValue: o.plan.goal.target }] },
        },
      });
      if (!proposal.objectives.some((x) => x.blockers.length) && o.plan.risks.length)
        await tx.blocker.createMany({ data: o.plan.risks.slice(0, 4).map((r) => ({ orgId, objectiveId: goal.id, title: r.risk.slice(0, 300), detail: r.mitigation.slice(0, 2000) })) });
      const refToId = new Map<string, string>();
      for (const ob of proposal.objectives) {
        const created = await tx.objective.create({
          data: {
            orgId,
            devPlanId: planId,
            strategyId: o.strategyId,
            pillarId: ob.pillarId && pillarIds.has(ob.pillarId) ? ob.pillarId : null,
            parentId: goal.id,
            teamId: teamId(ob.teamName),
            title: ob.title.slice(0, 300),
            description: ob.description.slice(0, 5000),
            startDate: start,
            dueDate: due,
            keyResults: { create: ob.keyResults.slice(0, 5).map((k) => ({ title: k.title.slice(0, 300), unit: k.unit.slice(0, 20), startValue: num(k.start), currentValue: num(k.start), targetValue: num(k.target) })) },
          },
        });
        refToId.set(ob.ref, created.id);
        if (ob.initiatives.length)
          await tx.task.createMany({ data: ob.initiatives.slice(0, 8).map((t) => ({ orgId, objectiveId: created.id, teamId: teamId(ob.teamName), title: t.title.slice(0, 300), dueDate: byQuarter(t.quarter) })) });
        if (ob.blockers.length) await tx.blocker.createMany({ data: ob.blockers.slice(0, 5).map((b) => ({ orgId, objectiveId: created.id, title: b.title.slice(0, 300), detail: b.detail.slice(0, 2000) })) });
      }
      const seen = new Set<string>();
      for (const ob of proposal.objectives) {
        const from = refToId.get(ob.ref)!;
        for (const d of ob.dependsOn) {
          const to = refToId.get(d.id) ?? (existingIds.has(d.id) ? d.id : null);
          if (!to || to === from || seen.has(`${from}:${to}`)) continue;
          seen.add(`${from}:${to}`);
          await tx.objectiveDependency.create({ data: { orgId, objectiveId: from, dependsOnId: to, note: d.why.slice(0, 1000) } });
        }
      }
    },
    { timeout: 30000 },
  );
}
