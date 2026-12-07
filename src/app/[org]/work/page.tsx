import Link from "next/link";
import { db } from "@/lib/db";
import { getOrgContext, can } from "@/lib/tenancy";
import { members } from "@/lib/queries";
import { formOptions } from "@/lib/options";
import { PageHeader, Drawer, Field } from "@/components/ui";
import { Submit } from "@/components/submit";
import { TaskItem } from "@/components/tasks";
import { createTask } from "../_actions/work";

export const metadata = { title: "Team work" };

const COLS = [
  { status: "TODO", label: "To do" },
  { status: "IN_PROGRESS", label: "In progress" },
  { status: "DONE", label: "Done" },
] as const;

export default async function Work({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ team?: string; mine?: string }> }) {
  const { org: slug } = await params;
  const { team, mine } = await searchParams;
  const { org, role, user } = await getOrgContext(slug);
  const [tasks, people, opts] = await Promise.all([
    db.task.findMany({
      where: { orgId: org.id, governance: false, ...(team ? { teamId: team } : {}), ...(mine ? { assigneeId: user.id } : {}) },
      include: { objective: { select: { id: true, title: true } }, program: { select: { id: true, name: true } }, team: true },
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    }),
    members(org.id),
    formOptions(org.id),
  ]);
  const editable = can(role, "edit");
  const chip = (active: boolean) => `badge px-3 py-1 ${active ? "bg-brand-600 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"}`;

  return (
    <>
      <PageHeader
        title="Team work"
        sub="One shared board for programs, development and operations. Every task can link to the objective or program it advances."
        actions={editable && (
          <Drawer label="New task">
            <form action={createTask} className="space-y-3">
              <input type="hidden" name="slug" value={slug} />
              <Field label="Task"><input name="title" className="input" required /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Team"><select name="teamId" className="input" defaultValue={team ?? ""}><option value="">None</option>{opts.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
                <Field label="Assignee"><select name="assigneeId" className="input" defaultValue=""><option value="">Unassigned</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
                <Field label="Objective"><select name="objectiveId" className="input" defaultValue=""><option value="">None</option>{opts.objectives.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></Field>
                <Field label="Program"><select name="programId" className="input" defaultValue=""><option value="">None</option>{opts.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
                <Field label="Due"><input type="date" name="dueDate" className="input" /></Field>
              </div>
              <Submit>Add task</Submit>
            </form>
          </Drawer>
        )}
      />
      <div className="mb-5 flex flex-wrap gap-2 text-sm">
        <Link href={`/${slug}/work`} className={chip(!team && !mine)}>Everyone</Link>
        <Link href={`/${slug}/work?mine=1`} className={chip(!!mine)}>My tasks</Link>
        {opts.teams.map((t) => <Link key={t.id} href={`/${slug}/work?team=${t.id}`} className={chip(team === t.id)}>{t.name}</Link>)}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {COLS.map((c) => {
          const items = tasks.filter((t) => t.status === c.status);
          return (
            <section key={c.status} className="rounded-xl bg-stone-100 p-3">
              <h2 className="mb-2 px-1 text-sm font-semibold text-stone-600">{c.label} <span className="text-stone-400">{items.length}</span></h2>
              <div className="space-y-2">
                {items.map((t) => (
                  <ul key={t.id} className="card px-3">
                    <TaskItem
                      t={t} slug={slug} people={people} editable={editable}
                      extra={<>
                        {t.team && <span style={{ color: t.team.color }}> · {t.team.name}</span>}
                        {t.objective && <> · <Link className="link" href={`/${slug}/objectives/${t.objective.id}`}>{t.objective.title}</Link></>}
                        {t.program && <> · <Link className="link" href={`/${slug}/programs/${t.program.id}`}>{t.program.name}</Link></>}
                      </>}
                    />
                  </ul>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
