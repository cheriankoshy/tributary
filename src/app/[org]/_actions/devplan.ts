"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Organization } from "@prisma/client";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr, optNum } from "@/lib/forms";
import { aiEnabled, AiUnavailable } from "@/lib/ai";
import { InterviewSchema, PlanSchema, STREAMS, PRIORITIES, type Interview, type Plan } from "@/lib/devplan/types";
import { generatePlan } from "@/lib/devplan/playbook";
import { readPriorPlan, draftPlan, revisePlan } from "@/lib/devplan/ai";
import type { Analysis } from "@/lib/donors/analyze";
import { findings as computeFindings } from "@/lib/donors/findings";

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
  });
}

async function loadAnalysis(orgId: string, datasetId?: string | null) {
  if (!datasetId) return null;
  const ds = await db.donorDataset.findFirst({ where: { id: datasetId, orgId, status: "ready" } });
  return (ds?.analysis as unknown as Analysis) ?? null;
}

/** Builds the plan: AI-written when available, otherwise (or on failure) the rule-based playbook. */
async function generate(org: Organization, planId: string) {
  const p = await db.devPlan.findUniqueOrThrow({ where: { id: planId } });
  const iv = { ...(p.interview as unknown as Interview), priorPlanText: p.priorPlanText ?? undefined, followups: (p.followups as { q: string; a: string }[] | null) ?? undefined };
  const analysis = await loadAnalysis(org.id, p.donorDatasetId);
  const fs = analysis ? computeFindings(analysis) : [];
  const baseline = generatePlan(iv, analysis, fs);
  let content: Plan = baseline;
  let generatedBy = "playbook";
  if (aiEnabled()) {
    try {
      content = await draftPlan({ orgId: org.id, plan: org.plan }, iv, analysis, fs, baseline);
      generatedBy = "ai";
    } catch (e) {
      if (!(e instanceof AiUnavailable)) console.error("AI plan draft failed", e);
    }
  }
  await db.devPlan.update({ where: { id: p.id }, data: { content, generatedBy, status: "ready", name: content.title.slice(0, 200) } });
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

  // With a previous plan and AI available, read it and ask follow-up questions first
  let askFollowups = false;
  if ((priorPlanText || pdfBase64) && aiEnabled()) {
    try {
      const read = await readPriorPlan({ orgId: org.id, plan: org.plan }, { text: priorPlanText ?? undefined, pdfBase64 }, iv);
      const summaryText = [`Summary: ${read.summary}`, `Goals: ${read.goals.join("; ")}`, `Strategies: ${read.strategies.join("; ")}`, `Results: ${read.results.join("; ")}`].join("\n");
      await db.devPlan.update({
        where: { id: plan.id },
        data: { priorPlanText: [priorPlanText, pdfBase64 ? `[From uploaded PDF]\n${summaryText}` : null].filter(Boolean).join("\n\n") || summaryText, followups: read.followupQuestions.slice(0, 5).map((q) => ({ q, a: "" })) },
      });
      askFollowups = read.followupQuestions.length > 0;
    } catch (e) {
      if (!(e instanceof AiUnavailable)) console.error("Prior plan read failed", e);
    }
  }
  if (askFollowups) redirect(`/${slug}/development/plans/${plan.id}/followups`);
  await generate(org, plan.id);
  redirect(`/${slug}/development/plans/${plan.id}`);
}

export async function answerFollowups(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const { org } = await requireCap(slug, "edit");
  const p = await db.devPlan.findFirst({ where: { id, orgId: org.id } });
  if (!p) redirect(`/${slug}/development`);
  const qs = (p.followups as { q: string; a: string }[] | null) ?? [];
  const answered = qs.map((x, i) => ({ q: x.q, a: str(fd, `a_${i}`, 2000) }));
  await db.devPlan.update({ where: { id: p.id }, data: { followups: answered } });
  await generate(org, p.id);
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
  await generate(org, p.id);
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
  const { slug, ctx, p, plan } = await loadPlan(fd);
  const instruction = str(fd, "instruction", 2000);
  if (!instruction) redirect(`/${slug}/development/plans/${p.id}`);
  try {
    const analysis = await loadAnalysis(ctx.org.id, p.donorDatasetId);
    const next = await revisePlan({ orgId: ctx.org.id, plan: ctx.org.plan }, plan, instruction, analysis);
    await db.devPlan.update({ where: { id: p.id }, data: { content: next, generatedBy: "ai", name: next.title.slice(0, 200) } });
  } catch (e) {
    const msg = e instanceof AiUnavailable ? e.message : "The AI couldn't revise the plan just now. Try again in a minute.";
    redirect(`/${slug}/development/plans/${p.id}?ai=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/${slug}/development/plans/${p.id}`);
  redirect(`/${slug}/development/plans/${p.id}`);
}

export async function regeneratePlan(fd: FormData) {
  const slug = str(fd, "slug");
  const id = str(fd, "id", 40);
  const { org } = await requireCap(slug, "edit");
  const p = await db.devPlan.findFirst({ where: { id, orgId: org.id } });
  if (!p) redirect(`/${slug}/development`);
  await generate(org, p.id);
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
