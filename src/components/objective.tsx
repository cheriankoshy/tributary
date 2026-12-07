import Link from "next/link";
import type { ObjectiveRow } from "@/lib/queries";
import { HealthBadge, ProgressBar } from "./ui";
import { date, pct } from "@/lib/format";
import { Field } from "./ui";
import { toDateInput } from "@/lib/format";
import { OKR_TEMPLATES } from "@/lib/templates";

export function ObjectiveCard({ o, slug, compact }: { o: ObjectiveRow; slug: string; compact?: boolean }) {
  return (
    <Link href={`/${slug}/objectives/${o.id}`} className="card block p-4 transition hover:border-brand-300 hover:shadow">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium text-stone-900">{o.title}</div>
          {!compact && (
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500">
              {o.team && <span style={{ color: o.team.color }}>● {o.team.name}</span>}
              <span>{o.keyResults.length} key results</span>
              {o.children.length > 0 && <span>{o.children.length} aligned</span>}
              {o.dueDate && <span>Due {date(o.dueDate)}</span>}
            </div>
          )}
        </div>
        <HealthBadge health={o.health} />
      </div>
      <div className="mt-3 flex items-center gap-3">
        <ProgressBar value={o.progress} health={o.health} />
        <span className="w-10 text-right text-xs font-semibold text-stone-600">{pct(o.progress)}</span>
      </div>
    </Link>
  );
}

type Opt = { id: string; name: string };

export function ObjectiveFields({
  strategies, pillars, objectives, teams, people, values, withTemplates,
}: {
  strategies: Opt[]; pillars: (Opt & { strategyName: string })[]; objectives: { id: string; title: string }[]; teams: Opt[]; people: Opt[];
  values?: Partial<{ title: string; description: string | null; strategyId: string | null; pillarId: string | null; parentId: string | null; teamId: string | null; ownerId: string | null; startDate: Date; dueDate: Date | null }>;
  withTemplates?: boolean;
}) {
  const v = values ?? {};
  return (
    <div className="space-y-3">
      {withTemplates && (
        <Field label="Start from a template (optional)" hint="Templates add suggested key results you can edit.">
          <select name="template" className="input" defaultValue="">
            <option value="">Blank objective</option>
            {OKR_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.category}: {t.title}</option>)}
          </select>
        </Field>
      )}
      <Field label="Objective"><input name="title" className="input" defaultValue={v.title} placeholder={withTemplates ? "Leave blank to use the template's title" : ""} required={!withTemplates} /></Field>
      <Field label="Why it matters"><textarea name="description" className="input" rows={2} defaultValue={v.description ?? ""} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Strategic priority">
          <select name="pillarId" className="input" defaultValue={v.pillarId ?? ""}>
            <option value="">None</option>
            {pillars.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.strategyName})</option>)}
          </select>
        </Field>
        <Field label="Plan">
          <select name="strategyId" className="input" defaultValue={v.strategyId ?? ""}>
            <option value="">From priority</option>
            {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Aligns to (parent)">
          <select name="parentId" className="input" defaultValue={v.parentId ?? ""}>
            <option value="">Top level</option>
            {objectives.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
          </select>
        </Field>
        <Field label="Team">
          <select name="teamId" className="input" defaultValue={v.teamId ?? ""}>
            <option value="">Whole organization</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Owner">
          <select name="ownerId" className="input" defaultValue={v.ownerId ?? ""}>
            <option value="">Unassigned</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <div />
        <Field label="Start"><input type="date" name="startDate" className="input" defaultValue={toDateInput(v.startDate ?? new Date())} /></Field>
        <Field label="Due"><input type="date" name="dueDate" className="input" defaultValue={toDateInput(v.dueDate)} /></Field>
      </div>
    </div>
  );
}
