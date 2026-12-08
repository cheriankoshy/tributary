import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { analyze } from "../src/lib/donors/analyze";
import { sampleGifts } from "../src/lib/donors/sample";
import { findings } from "../src/lib/donors/findings";
import { generatePlan } from "../src/lib/devplan/playbook";

const db = new PrismaClient();
const day = 864e5;
const now = Date.now();
const d = (offsetDays: number) => new Date(Math.floor((now + offsetDays * day) / day) * day);

async function main() {
  const existing = await db.organization.findUnique({ where: { slug: "riverbend-literacy" } });
  if (existing) await db.organization.delete({ where: { id: existing.id } });
  await db.user.deleteMany({ where: { email: { in: ["demo@tributary.app", "board@tributary.app", "maya@tributary.app"] } } });

  const pw = await bcrypt.hash("demo1234", 12);
  const [ed, board, maya] = await Promise.all([
    db.user.create({ data: { email: "demo@tributary.app", name: "Jordan Ellis", passwordHash: pw } }),
    db.user.create({ data: { email: "board@tributary.app", name: "Priya Raman", passwordHash: pw } }),
    db.user.create({ data: { email: "maya@tributary.app", name: "Maya Ortiz", passwordHash: pw } }),
  ]);

  const org = await db.organization.create({
    data: {
      name: "Riverbend Youth Literacy",
      slug: "riverbend-literacy",
      plan: "GROWTH",
      mission: "Every child in Riverbend County reads confidently by the end of third grade.",
      memberships: { create: [{ userId: ed.id, role: "OWNER" }, { userId: board.id, role: "BOARD" }, { userId: maya.id, role: "MEMBER" }] },
      teams: { create: [{ name: "Programs", color: "#2b978c" }, { name: "Development", color: "#e0793a" }, { name: "Operations", color: "#6366f1" }] },
    },
    include: { teams: true },
  });
  const team = (n: string) => org.teams.find((t) => t.name === n)!.id;

  const strategy = await db.strategy.create({
    data: {
      orgId: org.id, name: "2026–2028 Strategic Plan", startDate: d(-200), endDate: d(900),
      vision: "A county where reading opens every door.",
      pillars: { create: [
        { name: "Reach every struggling reader", description: "Grow from 3 to 6 school partners", color: "#2b978c", position: 0 },
        { name: "Prove what works", description: "Measure reading gains, not just hours", color: "#6366f1", position: 1 },
        { name: "Sustainable funding", description: "Diversify beyond our two anchor funders", color: "#e0793a", position: 2 },
      ] },
    },
    include: { pillars: { orderBy: { position: "asc" } } },
  });
  const [reach, prove, fund] = strategy.pillars;

  const club = await db.program.create({
    data: {
      orgId: org.id, teamId: team("Programs"), pillarId: reach.id, name: "After-School Reading Club", budget: 180000,
      description: "Twice-weekly small-group tutoring for K–3 students reading below grade level.",
      inputs: "4 staff, 60 trained volunteer tutors, school classroom space, leveled book library",
      activities: "Small-group tutoring 2x/week, family reading nights, quarterly assessments",
      outputs: "Students enrolled, tutoring sessions delivered, books distributed",
      outcomes: "Students gain 1+ reading level per semester; families read together at home",
      impact: "Third-grade reading proficiency rises county-wide",
      metrics: { create: [
        { name: "Students enrolled", kind: "OUTPUT", unit: "students", target: 400, cumulative: true },
        { name: "Students gaining 1+ reading level", kind: "OUTCOME", unit: "%", target: 75, cumulative: false },
        { name: "Tutoring hours delivered", kind: "OUTPUT", unit: "hours", target: 6000, cumulative: true },
      ] },
    },
    include: { metrics: true },
  });
  const summer = await db.program.create({
    data: {
      orgId: org.id, teamId: team("Programs"), pillarId: reach.id, name: "Summer Book Bus", budget: 45000,
      description: "A mobile library visiting neighborhoods without a branch library all summer.",
      outputs: "Stops made, books given away", outcomes: "Reduced summer reading loss",
      metrics: { create: [
        { name: "Books distributed", kind: "OUTPUT", unit: "books", target: 8000, cumulative: true },
        { name: "Children avoiding summer slide", kind: "OUTCOME", unit: "%", target: 80, cumulative: false },
      ] },
    },
    include: { metrics: true },
  });
  const m = (p: typeof club, n: string) => p.metrics.find((x) => x.name === n)!;
  const entries: { metricId: string; value: number; date: Date }[] = [];
  [42, 55, 61, 48, 70].forEach((v, i) => entries.push({ metricId: m(club, "Students enrolled").id, value: v, date: d(-150 + i * 30) }));
  [52, 58, 63, 66, 69].forEach((v, i) => entries.push({ metricId: m(club, "Students gaining 1+ reading level").id, value: v, date: d(-150 + i * 30) }));
  [520, 610, 700, 640, 760].forEach((v, i) => entries.push({ metricId: m(club, "Tutoring hours delivered").id, value: v, date: d(-150 + i * 30) }));
  [1200, 1800, 2100].forEach((v, i) => entries.push({ metricId: m(summer, "Books distributed").id, value: v, date: d(-160 + i * 20) }));
  [71, 76].forEach((v, i) => entries.push({ metricId: m(summer, "Children avoiding summer slide").id, value: v, date: d(-140 + i * 30) }));
  await db.metricEntry.createMany({ data: entries });

  const mk = async (o: { title: string; pillarId: string; teamId?: string; ownerId: string; parentId?: string; description?: string; start: number; due: number; krs: [string, string, number, number, number, string?][] }) => {
    const obj = await db.objective.create({
      data: {
        orgId: org.id, strategyId: strategy.id, pillarId: o.pillarId, teamId: o.teamId, ownerId: o.ownerId, parentId: o.parentId,
        title: o.title, description: o.description, startDate: d(o.start), dueDate: d(o.due),
        keyResults: { create: o.krs.map(([title, unit, s, t, c, metricId]) => ({ title, unit, startValue: s, targetValue: t, currentValue: c, programMetricId: metricId })) },
      },
      include: { keyResults: true },
    });
    for (const kr of obj.keyResults) {
      const steps = [0.3, 0.6, 1].map((f) => kr.startValue + (kr.currentValue - kr.startValue) * f);
      await db.checkIn.createMany({ data: steps.map((v, i) => ({ keyResultId: kr.id, userId: o.ownerId, value: Math.round(v * 10) / 10, confidence: 3 + (i % 2), createdAt: d(o.start + 30 + i * 40), note: i === 2 ? "Updated after monthly data review" : null })) });
    }
    return obj;
  };

  const o1 = await mk({ title: "Double the number of struggling readers we serve", pillarId: reach.id, ownerId: ed.id, start: -200, due: 165,
    description: "Expand Reading Club to six elementary schools.",
    krs: [["Students enrolled in Reading Club", "students", 0, 400, 276, m(club, "Students enrolled").id], ["School partners", "schools", 3, 6, 5], ["Volunteer tutors trained", "tutors", 20, 100, 64]] });
  await mk({ title: "Launch Reading Club at three new schools", pillarId: reach.id, teamId: team("Programs"), ownerId: maya.id, parentId: o1.id, start: -120, due: 60,
    krs: [["MOUs signed", "schools", 0, 3, 2], ["Site coordinators hired", "staff", 0, 3, 2]] });
  await mk({ title: "Show measurable reading gains for every student", pillarId: prove.id, teamId: team("Programs"), ownerId: maya.id, start: -200, due: 165,
    krs: [["Students gaining 1+ reading level", "%", 50, 75, 69, m(club, "Students gaining 1+ reading level").id], ["Students with fall & spring assessments", "%", 30, 95, 58], ["Programs with a logic model", "programs", 0, 2, 2]] });
  const o4 = await mk({ title: "Build a diversified, sustainable funding base", pillarId: fund.id, teamId: team("Development"), ownerId: ed.id, start: -200, due: 165,
    krs: [["Share of revenue from largest funder", "%", 48, 30, 41], ["Monthly donors", "donors", 40, 200, 88], ["Unrestricted revenue raised", "$", 0, 300000, 96000]] });
  await mk({ title: "Launch a monthly giving program", pillarId: fund.id, teamId: team("Development"), ownerId: maya.id, parentId: o4.id, start: -90, due: 90,
    krs: [["Monthly giving page conversion", "%", 0, 3, 1.1], ["Donors upgraded to monthly", "donors", 0, 60, 14]] });

  const [found, county, bank, family] = await Promise.all([
    db.funder.create({ data: { orgId: org.id, name: "Hartwell Family Foundation", type: "FOUNDATION", contactName: "Elena Brooks", email: "ebrooks@hartwell.example", notes: "Prefers outcome data over stories. Site visit every spring." } }),
    db.funder.create({ data: { orgId: org.id, name: "Riverbend County Office of Education", type: "GOVERNMENT", contactName: "Marcus Lee" } }),
    db.funder.create({ data: { orgId: org.id, name: "First Valley Bank", type: "CORPORATE", contactName: "Dana Whit" } }),
    db.funder.create({ data: { orgId: org.id, name: "The Okafor Family", type: "INDIVIDUAL" } }),
  ]);
  await db.grant.create({ data: { orgId: org.id, funderId: found.id, programId: club.id, objectiveId: o1.id, title: "Reading Club Expansion Grant", amount: 150000, status: "AWARDED", startDate: d(-180), endDate: d(185), requirements: "Interim narrative and financial report at 6 months; final report with reading-level outcomes.",
    deliverables: { create: [{ title: "Interim narrative report", dueDate: d(-5), completedAt: d(-8) }, { title: "Interim financial report", dueDate: d(12) }, { title: "Final outcomes report", dueDate: d(200) }] } } });
  await db.grant.create({ data: { orgId: org.id, funderId: county.id, programId: club.id, title: "Early Literacy Partnership Contract", amount: 85000, status: "AWARDED", startDate: d(-100), endDate: d(265),
    deliverables: { create: [{ title: "Quarterly attendance data", dueDate: d(-3) }, { title: "Quarterly attendance data (Q3)", dueDate: d(88) }] } } });
  await db.grant.create({ data: { orgId: org.id, funderId: bank.id, programId: summer.id, title: "Community Reinvestment: Summer Book Bus", amount: 25000, status: "APPLIED", applicationDue: d(-20), startDate: d(40), endDate: d(400) } });
  await db.grant.create({ data: { orgId: org.id, funderId: found.id, objectiveId: o4.id, title: "Capacity Building: Development Director", amount: 90000, status: "PROSPECT", applicationDue: d(21) } });
  await db.grant.create({ data: { orgId: org.id, funderId: family.id, title: "Annual leadership gift", amount: 20000, status: "AWARDED", startDate: d(-60), endDate: d(305) } });
  await db.grant.create({ data: { orgId: org.id, funderId: bank.id, title: "Financial literacy pilot", amount: 15000, status: "DECLINED", applicationDue: d(-120) } });

  await db.task.createMany({ data: [
    { orgId: org.id, title: "Finalize MOU with Lincoln Elementary", status: "IN_PROGRESS", assigneeId: maya.id, teamId: team("Programs"), objectiveId: o1.id, dueDate: d(10) },
    { orgId: org.id, title: "Recruit 20 tutors from Riverbend College", status: "TODO", assigneeId: maya.id, teamId: team("Programs"), objectiveId: o1.id, dueDate: d(30) },
    { orgId: org.id, title: "Draft Hartwell capacity proposal", status: "TODO", assigneeId: ed.id, teamId: team("Development"), objectiveId: o4.id, dueDate: d(14) },
    { orgId: org.id, title: "Set up monthly giving landing page", status: "DONE", assigneeId: maya.id, teamId: team("Development"), dueDate: d(-10) },
    { orgId: org.id, title: "Order spring assessment kits", status: "TODO", teamId: team("Operations"), programId: club.id, dueDate: d(20) },
    { orgId: org.id, title: "Annual audit engagement letter", status: "IN_PROGRESS", governance: true, assigneeId: board.id, dueDate: d(25) },
    { orgId: org.id, title: "Executive director annual review", status: "TODO", governance: true, assigneeId: board.id, dueDate: d(60) },
    { orgId: org.id, title: "Approve FY27 budget", status: "TODO", governance: true, dueDate: d(45) },
  ] });
  await db.comment.createMany({ data: [
    { orgId: org.id, userId: board.id, entityType: "objective", entityId: o4.id, body: "Great progress on monthly donors. Can we see a breakdown by acquisition channel at the next meeting?" },
    { orgId: org.id, userId: ed.id, entityType: "objective", entityId: o4.id, body: "Yes, Maya is pulling that together for the March board packet." },
    { orgId: org.id, userId: board.id, entityType: "strategy", entityId: strategy.id, body: "Should 'Prove what works' include a third-party evaluation in year 3?" },
  ] });
  await db.activity.createMany({ data: [
    { orgId: org.id, userId: maya.id, summary: "Maya Ortiz recorded 70 students for \"Students enrolled\" (After-School Reading Club)", createdAt: d(-1) },
    { orgId: org.id, userId: ed.id, summary: "Jordan Ellis completed \"Interim narrative report\" for Reading Club Expansion Grant", createdAt: d(-8) },
    { orgId: org.id, userId: board.id, summary: "Priya Raman commented on the strategic plan", createdAt: d(-3) },
  ] });
  // Donor file analysis (sample individual-giving data)
  const gifts = sampleGifts({ startYear: new Date().getUTCFullYear() - 6 });
  const expenses = { [new Date().getUTCFullYear() - 1]: 95000, [new Date().getUTCFullYear() - 2]: 88000 };
  const ds = await db.donorDataset.create({ data: { orgId: org.id, name: "Individual giving, all gifts", fiscalYearEndMonth: 12, createdById: maya.id, expenses } });
  for (let i = 0; i < gifts.length; i += 5000) {
    await db.donorGift.createMany({ data: gifts.slice(i, i + 5000).map((g) => ({ datasetId: ds.id, donorId: g.donorId, amount: g.amount, date: new Date(`${g.date}T00:00:00Z`), channel: g.channel, recurring: g.recurring, donorType: g.donorType })) });
  }
  const analysis = analyze(gifts, { fiscalYearEndMonth: 12, expenses });
  await db.donorDataset.update({ where: { id: ds.id }, data: { status: "ready", giftCount: gifts.length, hasChannel: true, hasRecurring: true, hasDonorType: true, analysis: JSON.parse(JSON.stringify(analysis)) } });

  const interview = { orgName: "Riverbend Youth Literacy", budgetBand: "1m10m" as const, mix: { majorGifts: 310000, foundations: 520000, corporate: 85000, government: 240000, events: 160000, plannedGiving: 25000 }, devStaffFte: 3, boardSize: 14, boardGivingPct: 79, orgAgeYears: 18, hasMonthlyProgram: true, hasPlannedGiving: false, horizon: 1 as const, priorities: ["Keep more of the donors we have", "Build a major gifts program", "Start a planned giving program"], worked: "Our spring reading challenge brought in many first-time online donors.", didnt: "The gala grew more expensive and brought few new donors.", challenges: "Heavy reliance on two foundations; small development team." };
  const plan = generatePlan(interview, analysis, findings(analysis));
  await db.devPlan.create({ data: { orgId: org.id, name: plan.title, status: "ready", interview, donorDatasetId: ds.id, content: plan, generatedBy: "playbook", createdById: ed.id } });

  console.log("Seeded demo org: /riverbend-literacy  (demo@tributary.app / demo1234; board@tributary.app / demo1234)");
}

main().finally(() => db.$disconnect());
