"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { parseCsv, guessMapping, toGiftRows, FIELDS, type Cell, type FieldKey } from "@/lib/donors/parse";
import { createDataset, appendGifts, finishDataset } from "../../../_actions/donors";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CHUNK = 4000;

export function Uploader({ slug }: { slug: string }) {
  const router = useRouter();
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Cell[][]>([]);
  const [map, setMap] = useState<Partial<Record<FieldKey, number>>>({});
  const [fyEnd, setFyEnd] = useState(12);
  const [dayFirst, setDayFirst] = useState(false);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(f: File | undefined) {
    setError(null);
    if (!f) return;
    setFileName(f.name);
    setName((n) => n || f.name.replace(/\.(csv|xlsx|txt)$/i, ""));
    try {
      let grid: Cell[][];
      if (/\.xlsx$/i.test(f.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        grid = (await readSheet(f)) as Cell[][];
      } else if (/\.xls$/i.test(f.name)) {
        setError("Older .xls files can't be read in the browser. In Excel, choose File › Save As › CSV or .xlsx, then upload that file.");
        return;
      } else {
        grid = parseCsv(await f.text());
      }
      if (grid.length < 2) {
        setError("That file looks empty. It needs a header row and at least one gift.");
        return;
      }
      const hdr = grid[0].map((h) => String(h ?? "").trim());
      setHeaders(hdr);
      setRows(grid.slice(1));
      setMap(guessMapping(hdr));
    } catch (e) {
      setError(`We couldn't read that file: ${e instanceof Error ? e.message : "unknown error"}`);
    }
  }

  const ready = map.donorId !== undefined && map.amount !== undefined && map.date !== undefined;
  const preview = ready ? toGiftRows(rows.slice(0, 2000), map, dayFirst) : null;
  const years = preview ? new Set(preview.rows.map((r) => r[2].slice(0, 4))) : new Set<string>();

  async function run() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const { rows: gifts, skipped } = toGiftRows(rows, map, dayFirst);
      if (!gifts.length) throw new Error("No usable gifts found. Check the column choices above.");
      setStatus("Creating your analysis…");
      const created = await createDataset({ slug, name: name || fileName || "Donor file", fiscalYearEndMonth: fyEnd });
      if (!created.id) throw new Error(created.error ?? "Could not start the analysis.");
      for (let i = 0; i < gifts.length; i += CHUNK) {
        setStatus(`Uploading gifts ${Math.min(i + CHUNK, gifts.length).toLocaleString()} of ${gifts.length.toLocaleString()}…`);
        const res = await appendGifts({ slug, id: created.id, rows: gifts.slice(i, i + CHUNK) });
        if (!res.ok) throw new Error(res.error ?? "Upload failed.");
      }
      setStatus(`Calculating${skipped ? ` (${skipped.toLocaleString()} rows skipped)` : ""}…`);
      const done = await finishDataset({ slug, id: created.id });
      if (!done.ok) throw new Error(done.error ?? "Analysis failed.");
      router.push(`/${slug}/development/donors/${created.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
      setStatus(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-semibold">1. Choose your file</h2>
        <p className="muted mt-1">A CSV or Excel (.xlsx) export with one row per gift. Only three columns are required: donor ID, gift amount and gift date. No names or addresses are needed.</p>
        <p className="mt-2 text-sm text-stone-600">
          <strong>Optional columns that make the report sharper:</strong> channel or appeal (to see which sources bring donors who stay), a recurring-gift flag (to separate monthly donors) and donor type (individual vs organization).
        </p>
        <p className="mt-2 text-sm text-stone-600">This is a historical analysis, so include <strong>at least two full years</strong> of gifts. Five or more years gives you trends, cohort curves and a more reliable lifetime value.</p>
        <input type="file" accept=".csv,.txt,.xlsx,.xls" className="mt-4 block text-sm" onChange={(e) => onFile(e.target.files?.[0])} disabled={busy} aria-label="Donor file" />
      </section>

      {headers.length > 0 && (
        <section className="card p-5">
          <h2 className="font-semibold">2. Match your columns</h2>
          <p className="muted mt-1">{rows.length.toLocaleString()} rows found in {fileName}. We guessed the columns; check them.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="label">{f.label}{f.required ? " *" : ""}</span>
                <select className="input" value={map[f.key] ?? ""} onChange={(e) => setMap((m) => ({ ...m, [f.key]: e.target.value === "" ? undefined : Number(e.target.value) }))} disabled={busy}>
                  <option value="">{f.required ? "Choose a column" : "Not in my file"}</option>
                  {headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
                <span className="mt-1 block text-xs text-stone-400">{f.hint}</span>
              </label>
            ))}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-stone-600">
            <input type="checkbox" checked={dayFirst} onChange={(e) => setDayFirst(e.target.checked)} disabled={busy} />
            My dates are day/month/year (for example 25/12/2024)
          </label>
          {preview && (
            <div className="mt-4 rounded-lg bg-stone-50 p-3 text-sm text-stone-600">
              Preview of the first {Math.min(2000, rows.length).toLocaleString()} rows: {preview.rows.length.toLocaleString()} usable gifts across {years.size} calendar year{years.size === 1 ? "" : "s"} ({[...years].sort().join(", ")}).
              {preview.skipped > 0 && <> {preview.skipped.toLocaleString()} rows will be skipped (missing ID, non-positive amount or unreadable date), for example: <code className="text-xs">{preview.skippedExamples[0]}</code></>}
              {years.size < 2 && <div className="mt-1 font-medium text-amber-700">You need at least two years of gifts for retention and growth-in-giving results.</div>}
            </div>
          )}
        </section>
      )}

      {headers.length > 0 && (
        <section className="card p-5">
          <h2 className="font-semibold">3. Your fiscal year</h2>
          <p className="muted mt-1">Results are grouped by fiscal year. If you are not sure, keep December (calendar year).</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="label">Fiscal year ends in</span>
              <select className="input" value={fyEnd} onChange={(e) => setFyEnd(Number(e.target.value))} disabled={busy}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}{i === 11 ? " (calendar year)" : ""}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Name this analysis</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} disabled={busy} />
            </label>
          </div>
          <p className="mt-3 text-xs text-stone-500">After the report is ready you can add fundraising expenses by year to see cost per dollar raised and ROI.</p>
          <div className="mt-5 flex items-center gap-3">
            <button type="button" className="btn-primary" onClick={run} disabled={!ready || busy}>{busy ? "Working…" : "Analyze my donor file"}</button>
            {status && <span className="text-sm text-stone-600" role="status">{status}</span>}
          </div>
        </section>
      )}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{error}</div>}
    </div>
  );
}
