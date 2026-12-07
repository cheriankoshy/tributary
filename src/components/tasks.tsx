import type { Task } from "@prisma/client";
import clsx from "clsx";
import { setTaskStatus, deleteTask } from "@/app/[org]/_actions/work";
import { date, daysUntil } from "@/lib/format";

const NEXT: Record<Task["status"], Task["status"]> = { TODO: "IN_PROGRESS", IN_PROGRESS: "DONE", DONE: "TODO" };
const ICON: Record<Task["status"], string> = { TODO: "○", IN_PROGRESS: "◐", DONE: "●" };

export function TaskItem({ t, slug, people, editable, extra }: { t: Task; slug: string; people: { id: string; name: string }[]; editable: boolean; extra?: React.ReactNode }) {
  const overdue = t.dueDate && t.status !== "DONE" && daysUntil(t.dueDate) < 0;
  return (
    <li className="flex items-start gap-2 py-2">
      {editable ? (
        <form action={setTaskStatus}>
          <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={t.id} /><input type="hidden" name="status" value={NEXT[t.status]} />
          <button className={clsx("mt-0.5 w-5 text-lg leading-none", t.status === "DONE" ? "text-brand-600" : "text-stone-400 hover:text-brand-600")} title={`Mark ${NEXT[t.status].toLowerCase().replace("_", " ")}`}>{ICON[t.status]}</button>
        </form>
      ) : <span className="mt-0.5 w-5 text-lg leading-none text-stone-400">{ICON[t.status]}</span>}
      <div className="min-w-0 flex-1">
        <div className={clsx("text-sm", t.status === "DONE" && "text-stone-400 line-through")}>{t.title}</div>
        <div className="text-xs text-stone-500">
          {people.find((p) => p.id === t.assigneeId)?.name ?? "Unassigned"}
          {t.dueDate && <span className={clsx(overdue && "font-medium text-red-600")}> · due {date(t.dueDate)}</span>}
          {extra}
        </div>
      </div>
      {editable && (
        <form action={deleteTask}>
          <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={t.id} />
          <button className="text-xs text-stone-300 hover:text-red-600" aria-label="Delete task">✕</button>
        </form>
      )}
    </li>
  );
}

export function TaskList({ tasks, slug, people, editable }: { tasks: Task[]; slug: string; people: { id: string; name: string }[]; editable: boolean }) {
  if (tasks.length === 0) return <p className="muted">No tasks yet.</p>;
  return <ul className="divide-y divide-stone-100">{tasks.map((t) => <TaskItem key={t.id} t={t} slug={slug} people={people} editable={editable} />)}</ul>;
}
