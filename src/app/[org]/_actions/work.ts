"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireCap } from "@/lib/tenancy";
import { str, optStr } from "@/lib/forms";
import { parseDate } from "@/lib/format";

export async function createTask(fd: FormData) {
  const slug = str(fd, "slug");
  const governance = str(fd, "governance") === "1";
  // Board members may add governance tasks; everything else needs edit rights.
  const { org } = await requireCap(slug, governance ? "comment" : "edit");
  const ids = Object.fromEntries(["assigneeId", "teamId", "objectiveId", "programId"].map((k) => [k, optStr(fd, k, 40)]));
  const [assignee, team, objective, program] = await Promise.all([
    ids.assigneeId ? db.membership.findFirst({ where: { orgId: org.id, userId: ids.assigneeId } }) : null,
    ids.teamId ? db.team.findFirst({ where: { orgId: org.id, id: ids.teamId } }) : null,
    ids.objectiveId ? db.objective.findFirst({ where: { orgId: org.id, id: ids.objectiveId } }) : null,
    ids.programId ? db.program.findFirst({ where: { orgId: org.id, id: ids.programId } }) : null,
  ]);
  const title = str(fd, "title", 300);
  if (!title) return;
  await db.task.create({
    data: {
      orgId: org.id,
      title,
      dueDate: parseDate(fd.get("dueDate")),
      assigneeId: assignee?.userId ?? null,
      teamId: team?.id ?? null,
      objectiveId: objective?.id ?? null,
      programId: program?.id ?? null,
      governance,
    },
  });
  revalidatePath(str(fd, "back") || `/${slug}/work`);
}

export async function setTaskStatus(fd: FormData) {
  const slug = str(fd, "slug");
  const { org, role } = await requireCap(slug, "comment");
  const status = str(fd, "status");
  if (!["TODO", "IN_PROGRESS", "DONE"].includes(status)) return;
  const id = str(fd, "id");
  // Board/viewer roles may only update governance tasks.
  const where = role === "BOARD" ? { id, orgId: org.id, governance: true } : { id, orgId: org.id };
  await db.task.updateMany({ where, data: { status: status as "TODO" | "IN_PROGRESS" | "DONE" } });
  revalidatePath(`/${slug}`, "layout");
}

export async function deleteTask(fd: FormData) {
  const slug = str(fd, "slug");
  const { org } = await requireCap(slug, "edit");
  await db.task.deleteMany({ where: { id: str(fd, "id"), orgId: org.id } });
  revalidatePath(`/${slug}`, "layout");
}
