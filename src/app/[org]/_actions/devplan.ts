"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Organization } from "@prisma/client";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr, optNum } from "@/lib/forms";
import { after } from "next/server";
import { aiEnabled } from "@/lib/ai";
import { InterviewSchema, PlanSchema, STREAMS, PRIORITIES, type Interview, type Plan } from "@/lib/devplan/types";
import { startJob, runJob, generate, readPrior, revise, buildOkrs } from "@/lib/devplan/jobs";

const paid = (org: Organization) => org.plan !== "FREE";

function readInterview(fd: FormData, orgId: string): Interview {
  const mix: Record<string, number> = {};
  for (const s of STREAMS) {
    const v = optNum(fd, `mix_${s.key}`);
    if (v !== null && v > 0) mix[s.key] = v;
  }
  const bool = (k: string) => (fd.get(k) === "yes" ? true : fd.get(k) === "no" ? false : undefined);
  const num = (k: string) => optNum(fd, k) ?? undefined;
  void orgId;
  return InterviewSchema.parse({
    orgName: optStr(fd, "orgName", 200) ?? undefined,
    mission: optStr(fd, "mission", 2000) ?? undefined,
    budgetBand: str(fd, "budgetBand") || "lt250k",
    annualBudget: num("annualBudget"),
    mix,
    devStaffFte: num("devStaffFte"),
    boardSize: num("boardSize") !== undefined ? Math.round(num("boardSize")!) : undefined,
    boardGivingPct: num("boardGivingPct") !== undefined ? Math.min(100, num("boardGivingPct")!) : undefined,
    orgAgeYears: num("orgAgeYears") !== undefined ? Math.round(num("orgAgeYears")!) : undefined,
    hasMonthlyProgram: bool("hasMonthlyProgram"),
    hasPlannedGiving: bool("hasPlannedGiving"),
    revenueGoal: num("revenueGoal"),
    horizon: fd.get("horizon") === "3" ? 3 : 1,
    priorities: fd.getAll("priorities").map(String).filter((p) => (PRIORITIES as readonly string[]).includes(p)),
    challenges: optStr(fd, "challenges", 4000) ?? undefined,
    worked: optStr(fd, "worked", 4000) ?? undefined,
    didnt: optStr(fd, "didnt", 4000) ?? undefined,
    donorDatasetId: optStr(fd, "donorDatasetId", 40) ?? undefined,
    excludedStreams: fd.getAll("excludedStreams").map(String).filter((k) => STREAMS.some((s) => s.key === k)),
    constraints: optStr(fd, "constraints", 4000) ?? undefined,
  });
}

export async function startPlan(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "edit");
  if (!paid(org)) redirect(`/${slug}/development/plans/new`);
  const iv = readInterview(fd, org.id);
  const analysisOk = iv.donorDatasetId ? await db.donorDataset.findFirst({ where: { id: iv.donorDatasetId, orgId: org.id } }) : null;
  let priorPlanText = optStr(fd, "priorPlanText", 60000);
  const file = fd.get("priorPlanFile");
  let pdfBase64: string | undefined;
  if (file instanceof File && file.size > 0) {
    if (file.size > 3.5 * 1024 * 1024) redirect(`/${slug}/development/plans/new?error=file`);
    if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") pdfBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    else if (/\.(txt|md|markdown|csv)$/i.test(file.name) || file.type.startsWith("text/")) priorPlanText = [(await file.text()).slice(0, 60000), priorPlanText].filter(Boolean).join("\n\n");
    else redirect(`/${slug}/development/plans/new?error=type`);
  }
  const plan = await db.devPlan.create({
    data: { orgId: org.id, name: "Development plan (drafting)", interview: iv, donorDatasetId: analysisOk?.id ?? null, priorPlanText, createdById: user.id },
  });
  await logActivity(org.id, user.id, `${user.name} started a development plan`, `/${slug}/development/plans/${plan.id}`);

  // AI work runs in the background so a slow model call never ties up the browser request
  const readFirst = Boolean((priorPlanText || pdfBase64) && aiEnabled());
  await startJob(plan.id, readFirst ? "reading" : "drafting");
  after(() =>
    runJob(plan.id, () => (readFirst ? readPrior(org, plan.id, { text: priorPlanText ?? undefined, pdfBase64 }) : generate(org, plan.id))),
  );
  redirect(`/${slug}/development/plans/${plan.id}`);
}

async function queueGenerate(org: Organization, planId: string) {
  await startJob(planId, "drafting");
  after(() => runJob(planId, () => generate(org, planId)));
}

export async function answerFollowups(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const { org } = await requireCap(slug, "edit");
  const p = await db.devPlan.findFirst({ where: { id, orgId: org.id } });
  if (!p) redirect(`/${slug}/development`);
  const qs = (p.followups as { q: string; a: string }[] | null) ?? [];
  const answered = qs.map((x, i) => ({ q: x.q, a: str(fd, `a_${i}`, 2000) }));
  await db.devPlan.update({ where: { id: p.id }, data: { followups: answered, status: "draft" } });
  await queueGenerate(org, p.id);
  redirect(`/${slug}/development/plans/${p.id}`);
}

export async function updateInterview(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const { org } = await requireCap(slug, "edit");
  const p = await db.devPlan.findFirst({ where: { id, orgId: org.id } });
  if (!p) redirect(`/${slug}/development`);
  const iv = readInterview(fd, org.id);
  const ds = iv.donorDatasetId ? await db.donorDataset.findFirst({ where: { id: iv.donorDatasetId, orgId: org.id } }) : null;
  const priorPlanText = optStr(fd, "priorPlanText", 60000);
  await db.devPlan.update({ where: { id: p.id }, data: { interview: iv, donorDatasetId: ds?.id ?? null, ...(priorPlanText !== null ? { priorPlanText } : {}) } });
  await queueGenerate(org, p.id);
  redirect(`/${slug}/development/plans/${p.id}`);
}

async function loadPlan(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const ctx = await requireCap(slug, "edit");
  const p = await db.devPlan.findFirst({ where: { id, orgId: ctx.org.id } });
  if (!p?.content) redirect(`/${slug}/development`);
  return { slug, ctx, p, plan: PlanSchema.parse(p.content) };
}

async function save(slug: string, id: string, plan: Plan, anchor = "") {
  await db.devPlan.update({ where: { id }, data: { content: PlanSchema.parse(plan), name: plan.title.slice(0, 200) } });
  revalidatePath(`/${slug}/development/plans/${id}`);
  redirect(`/${slug}/development/plans/${id}${anchor}`);
}

export async function editPlanOverview(fd: FormData) {
  const { slug, p, plan } = await loadPlan(fd);
  plan.title = str(fd, "title", 200) || plan.title;
  plan.summary = str(fd, "summary", 6000) || plan.summary;
  const target = optNum(fd, "target");
  if (target !== null && target >= 0) plan.goal.target = target;
  plan.goal.rationale = str(fd, "rationale", 2000) || plan.goal.rationale;
  await save(slug, p.id, plan);
}

export async function editStrategy(fd: FormData) {
  const { slug, p, plan } = await loadPlan(fd);
  const si = Number(str(fd, "stream")),
    ti = Number(str(fd, "strategy"));
  const stream = plan.streams[si];
  if (!stream) redirect(`/${slug}/development/plans/${p.id}`);
  if (fd.get("delete") === "1") {
    stream.strategies.splice(ti, 1);
  } else {
    const kpis = [0, 1, 2]
      .map((k) => ({ name: str(fd, `kpi_name_${k}`, 200), baseline: str(fd, `kpi_base_${k}`, 100), target: str(fd, `kpi_target_${k}`, 100) }))
      .filter((k) => k.name);
    const s = { title: str(fd, "title", 300) || "New strategy", detail: str(fd, "detail", 4000), owner: str(fd, "owner", 200), timing: str(fd, "timing", 200), kpis };
    if (ti >= 0 && stream.strategies[ti]) stream.strategies[ti] = s;
    else stream.strategies.push(s);
  }
  const target = optNum(fd, "streamTarget");
  if (target !== null && target >= 0) stream.target = target;
  await save(slug, p.id, plan, `#stream-${si}`);
}

export async function revisePlanWithAi(fd: FormData) {
  const { slug, ctx, p } = await loadPlan(fd);
  const instruction = str(fd, "instruction", 2000);
  if (!instruction) redirect(`/${slug}/development/plans/${p.id}`);
  if (!aiEnabled()) redirect(`/${slug}/development/plans/${p.id}`);
  await startJob(p.id, "revising");
  after(() => runJob(p.id, () => revise(ctx.org, p.id, instruction)));
  redirect(`/${slug}/development/plans/${p.id}`);
}

export async function regeneratePlan(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const { org } = await requireCap(slug, "edit");
  const p = await db.devPlan.findFirst({ where: { id, orgId: org.id } });
  if (!p) redirect(`/${slug}/development`);
  await queueGenerate(org, p.id);
  redirect(`/${slug}/development/plans/${p.id}`);
}

/** Approves the plan and builds OKRs from it, connected to the chosen strategic plan. */
export async function approvePlan(fd: FormData) {
  const { slug, ctx, p } = await loadPlan(fd);
  let strategyId = optStr(fd, "strategyId", 40);
  if (strategyId === "new") {
    const now = new Date();
    const end = new Date(now);
    end.setFullYear(end.getFullYear() + 1);
    const s = await db.strategy.create({ data: { orgId: ctx.org.id, name: "Organizational plan", startDate: now, endDate: end, pillars: { create: [{ name: "Sustainable funding", position: 0 }] } } });
    strategyId = s.id;
  } else if (strategyId) {
    strategyId = (await db.strategy.findFirst({ where: { id: strategyId, orgId: ctx.org.id } }))?.id ?? null;
  }
  await startJob(p.id, "building");
  await logActivity(ctx.org.id, ctx.user.id, `${ctx.user.name} approved the development plan`, `/${slug}/development/plans/${p.id}`);
  after(() => runJob(p.id, () => buildOkrs(ctx.org, p.id, { strategyId, userId: ctx.user.id })));
  redirect(`/${slug}/development/plans/${p.id}#okrs`);
}

export async function dismissAiError(fd: FormData) {
  const { slug, p } = await loadPlan(fd);
  await db.devPlan.update({ where: { id: p.id }, data: { aiError: null } });
  redirect(`/${slug}/development/plans/${p.id}`);
}

export async function deletePlan(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const { org } = await requireCap(slug, "edit");
  await db.devPlan.deleteMany({ where: { id, orgId: org.id } });
  revalidatePath(`/${slug}/development`);
  redirect(`/${slug}/development`);
}
