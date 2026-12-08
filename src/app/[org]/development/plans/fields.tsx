import { STREAMS, BUDGET_BANDS, PRIORITIES, type Interview } from "@/lib/devplan/types";

const Q = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <section className="card p-5">
    <h2 className="font-semibold"><span className="mr-2 text-brand-700">{n}.</span>{title}</h2>
    <div className="mt-4 space-y-4">{children}</div>
  </section>
);

export function InterviewFields({ iv, datasets, orgName, mission, priorPlanText, showUpload = true }: { iv?: Partial<Interview>; datasets: { id: string; name: string }[]; orgName: string; mission?: string | null; priorPlanText?: string | null; showUpload?: boolean }) {
  const yn = (name: string, v?: boolean) => (
    <select name={name} className="input" defaultValue={v === undefined ? "" : v ? "yes" : "no"}>
      <option value="">Not sure</option>
      <option value="yes">Yes</option>
      <option value="no">No</option>
    </select>
  );
  return (
    <div className="space-y-6">
      <Q n={1} title="Start from what you already have">
        <label className="block">
          <span className="label">Donor file analysis to use</span>
          <select name="donorDatasetId" className="input" defaultValue={iv?.donorDatasetId ?? datasets[0]?.id ?? ""}>
            <option value="">None</option>
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <span className="mt-1 block text-xs text-stone-400">Your individual giving recommendations and targets come from this analysis.</span>
        </label>
        {showUpload && (
          <label className="block">
            <span className="label">Previous development or strategic plan (optional)</span>
            <input type="file" name="priorPlanFile" accept=".pdf,.txt,.md" className="block text-sm" />
            <span className="mt-1 block text-xs text-stone-400">PDF or text, up to 3.5 MB. We'll read it and ask a few questions about where you want to go from here. For Word files, save as PDF first.</span>
          </label>
        )}
        <label className="block">
          <span className="label">{showUpload ? "Or paste your previous plan" : "Previous plan text"}</span>
          <textarea name="priorPlanText" rows={4} className="input" defaultValue={priorPlanText ?? ""} placeholder="Paste goals, strategies and results from last year's plan" />
        </label>
      </Q>

      <Q n={2} title="Your organization">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Organization name</span><input name="orgName" className="input" defaultValue={iv?.orgName ?? orgName} /></label>
          <label className="block">
            <span className="label">Annual operating budget</span>
            <select name="budgetBand" className="input" defaultValue={iv?.budgetBand ?? "lt250k"} required>
              {BUDGET_BANDS.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
            </select>
          </label>
          <label className="block"><span className="label">Years in operation</span><input name="orgAgeYears" inputMode="numeric" className="input" defaultValue={iv?.orgAgeYears ?? ""} /></label>
          <label className="block"><span className="label">Development staff (full-time equivalents)</span><input name="devStaffFte" inputMode="decimal" className="input" defaultValue={iv?.devStaffFte ?? ""} placeholder="e.g. 1.5" /></label>
          <label className="block"><span className="label">Board members</span><input name="boardSize" inputMode="numeric" className="input" defaultValue={iv?.boardSize ?? ""} /></label>
          <label className="block"><span className="label">Board members who give personally (%)</span><input name="boardGivingPct" inputMode="numeric" className="input" defaultValue={iv?.boardGivingPct ?? ""} placeholder="0–100" /></label>
        </div>
        <label className="block"><span className="label">Mission</span><textarea name="mission" rows={2} className="input" defaultValue={iv?.mission ?? mission ?? ""} /></label>
      </Q>

      <Q n={3} title="Last year's contributed revenue by source">
        <p className="muted -mt-2">Rough dollar figures are fine. Leave blank what you don&apos;t have.{datasets.length ? " If you leave individual giving blank, we'll use your donor file." : ""}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {STREAMS.map((s) => (
            <div key={s.key}>
              <label className="block"><span className="label">{s.label}</span><input name={`mix_${s.key}`} inputMode="decimal" className="input" placeholder="$0" defaultValue={iv?.mix?.[s.key] ?? ""} /></label>
              {s.key !== "individual" && s.key !== "other" && (
                <label className="mt-1 flex items-center gap-2 text-xs text-stone-500"><input type="checkbox" name="excludedStreams" value={s.key} defaultChecked={iv?.excludedStreams?.includes(s.key)} />Not an option for us</label>
              )}
            </div>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Do you have a monthly giving program?</span>{yn("hasMonthlyProgram", iv?.hasMonthlyProgram)}</label>
          <label className="block"><span className="label">Do you promote planned giving or bequests?</span>{yn("hasPlannedGiving", iv?.hasPlannedGiving)}</label>
        </div>
      </Q>

      <Q n={4} title="Where you want to go">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Contributed revenue goal for next year</span><input name="revenueGoal" inputMode="decimal" className="input" placeholder="Leave blank and we'll suggest one" defaultValue={iv?.revenueGoal ?? ""} /></label>
          <label className="block">
            <span className="label">Plan length</span>
            <select name="horizon" className="input" defaultValue={String(iv?.horizon ?? 1)}><option value="1">One year</option><option value="3">Three years</option></select>
          </label>
        </div>
        <fieldset>
          <legend className="label">Top priorities (pick up to five)</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {PRIORITIES.map((p) => (
              <label key={p} className="flex items-start gap-2 text-sm"><input type="checkbox" name="priorities" value={p} defaultChecked={iv?.priorities?.includes(p)} className="mt-1" />{p}</label>
            ))}
          </div>
        </fieldset>
      </Q>

      <Q n={5} title="What you've learned">
        <label className="block"><span className="label">What worked well in fundraising last year?</span><textarea name="worked" rows={3} className="input" defaultValue={iv?.worked ?? ""} /></label>
        <label className="block"><span className="label">What didn&apos;t work, or what would you stop doing?</span><textarea name="didnt" rows={3} className="input" defaultValue={iv?.didnt ?? ""} /></label>
        <label className="block">
          <span className="label">Anything off the table or non-negotiable?</span>
          <textarea name="constraints" rows={2} className="input" defaultValue={iv?.constraints ?? ""} placeholder="For example: no corporate program because of our policy, no new events, can't add staff this year" />
          <span className="mt-1 block text-xs text-stone-400">The plan will never recommend anything you list here.</span>
        </label>
        <label className="block"><span className="label">Your biggest fundraising challenges right now</span><textarea name="challenges" rows={3} className="input" defaultValue={iv?.challenges ?? ""} /></label>
      </Q>
    </div>
  );
}
