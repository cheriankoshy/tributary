"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireCap, logActivity } from "@/lib/tenancy";
import { str, optStr } from "@/lib/forms";
import { OKR_TEMPLATES } from "@/lib/templates";
import { limitFor } from "@/lib/plans";

export async function completeOnboarding(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, user } = await requireCap(slug, "admin");
  const mission = optStr(fd, "mission", 1000);
  const years = Math.max(1, Math.min(5, Number(str(fd, "years")) || 3));
  const pillars = str(fd, "pillars", 2000).split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 6);
  const templates = fd.getAll("templates").map(String).map((id) => OKR_TEMPLATES.find((t) => t.id === id)).filter((t): t is NonNullable<typeof t> => !!t);
  const programName = optStr(fd, "program", 200);
  const colors = ["#2b978c", "#e0793a", "#6366f1", "#d946ef", "#0ea5e9", "#84cc16"];
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCFullYear(end.getUTCFullYear() + years);
  const yearEnd = new Date(start);
  yearEnd.setUTCFullYear(yearEnd.getUTCFullYear() + 1);

  await db.$transaction(async (tx) => {
    if (mission) await tx.organization.update({ where: { id: org.id }, data: { mission } });
    const hasPlan = await tx.strategy.count({ where: { orgId: org.id } });
    if (hasPlan === 0 && pillars.length) {
      const s = await tx.strategy.create({
        data: {
          orgId: org.id,
          name: `${start.getUTCFullYear()}–${end.getUTCFullYear()} Strategic Plan`,
          vision: mission,
          startDate: start,
          endDate: end,
          pillars: { create: pillars.map((name, i) => ({ name, position: i, color: colors[i % colors.length] })) },
        },
        include: { pillars: { orderBy: { position: "asc" } } },
      });
      const room = Math.max(0, limitFor(org.plan, "objectives") - (await tx.objective.count({ where: { orgId: org.id } })));
      for (const [i, t] of templates.slice(0, room).entries()) {
        await tx.objective.create({
          data: {
            orgId: org.id, strategyId: s.id, pillarId: s.pillars[i % s.pillars.length].id, ownerId: user.id,
            title: t.title, description: t.description, startDate: start, dueDate: yearEnd,
            keyResults: { create: t.keyResults.map((k) => ({ title: k.title, unit: k.unit, startValue: k.start, currentValue: k.start, targetValue: k.target })) },
          },
        });
      }
    }
    if (programName && (await tx.program.count({ where: { orgId: org.id } })) < limitFor(org.plan, "programs")) {
      await tx.program.create({
        data: {
          orgId: org.id, name: programName,
          metrics: { create: [{ name: "People served", kind: "OUTPUT", unit: "people", cumulative: true }, { name: "Participants achieving the primary outcome", kind: "OUTCOME", unit: "%", cumulative: false, target: 70 }] },
        },
      });
    }
  });
  await logActivity(org.id, user.id, `${user.name} finished setting up ${org.name}`);
  redirect(`/${slug}`);
}
