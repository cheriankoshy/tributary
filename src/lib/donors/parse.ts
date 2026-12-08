/** Client-safe helpers for reading donor files (CSV or Excel rows) into gifts. */

export type Cell = string | number | boolean | Date | null | undefined;

/** RFC 4180-ish CSV parser: quotes, escaped quotes, CRLF, and ; or tab delimiters. */
export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.indexOf("\n") >>> 0 || text.length);
  const delim = [",", ";", "\t"].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else q = false;
      } else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export type FieldKey = "donorId" | "amount" | "date" | "channel" | "recurring" | "donorType";
export const FIELDS: { key: FieldKey; label: string; required: boolean; hint: string; patterns: RegExp[] }[] = [
  { key: "donorId", label: "Donor ID", required: true, hint: "Any unique ID per donor (account number, constituent ID). No names needed.", patterns: [/^(donor|constituent|account|acct|contact|supporter|cons)?[\s_-]*(id|no|num|number|#)$/i, /^acct$/i, /donor/i, /constituent/i, /account/i] },
  { key: "amount", label: "Gift amount", required: true, hint: "The gift value in dollars.", patterns: [/^(gift[\s_-]*)?(amount|amt|value|total)$/i, /amount/i, /amt/i] },
  { key: "date", label: "Gift date", required: true, hint: "Any common date format.", patterns: [/^(gift[\s_-]*)?date$/i, /date/i, /received/i] },
  { key: "channel", label: "Channel or appeal", required: false, hint: "Optional. Direct mail, online, event, etc. Unlocks retention by acquisition channel.", patterns: [/channel/i, /appeal/i, /campaign/i, /source/i, /solicitation/i, /fund/i] },
  { key: "recurring", label: "Recurring gift flag", required: false, hint: "Optional. Yes/No or True/False for monthly or sustaining gifts.", patterns: [/recurr/i, /monthly/i, /sustain/i, /pledge/i] },
  { key: "donorType", label: "Donor type", required: false, hint: "Optional. Individual, organization, foundation, etc.", patterns: [/type/i, /kind/i, /category/i] },
];

export function guessMapping(headers: string[]): Partial<Record<FieldKey, number>> {
  const used = new Set<number>();
  const out: Partial<Record<FieldKey, number>> = {};
  for (const f of FIELDS) {
    for (const p of f.patterns) {
      const idx = headers.findIndex((h, i) => !used.has(i) && p.test(h.trim()));
      if (idx >= 0) {
        out[f.key] = idx;
        used.add(idx);
        break;
      }
    }
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => (y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null);

/** Normalizes many date shapes to yyyy-mm-dd. Slash dates are read as US month/day unless dayFirst. */
export function toIsoDate(v: Cell, dayFirst = false): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === "number") {
    // Excel serial date (days since 1899-12-30)
    if (v > 20000 && v < 80000) {
      const d = new Date(Math.round((v - 25569) * 864e5));
      return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    return null;
  }
  const s = String(v).trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) {
    let y = +m[3];
    if (y < 100) y += y < 50 ? 2000 : 1900;
    const a = +m[1],
      b = +m[2];
    const [mo, d] = dayFirst || a > 12 ? [b, a] : [a, b];
    return iso(y, mo, d);
  }
  if (/^\d{8}$/.test(s)) return iso(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8));
  const t = Date.parse(s);
  if (!isNaN(t)) {
    const d = new Date(t);
    return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  return null;
}

export function toAmount(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  const neg = /^\(.*\)$/.test(s);
  s = s.replace(/[()$£€,\s]/g, "");
  const n = Number(s);
  if (!Number.isFinite(n) || s === "") return null;
  return neg ? -n : n;
}

export function toBool(v: Cell): boolean | null {
  if (typeof v === "boolean") return v;
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim().toLowerCase();
  if (["y", "yes", "true", "1", "recurring", "monthly", "sustainer"].includes(s)) return true;
  if (["n", "no", "false", "0", "one-time", "one time", "single"].includes(s)) return false;
  return null;
}

export type GiftRow = [string, number, string, string | null, boolean | null, string | null];

export function toGiftRows(rows: Cell[][], map: Partial<Record<FieldKey, number>>, dayFirst = false) {
  const out: GiftRow[] = [];
  let skipped = 0;
  const skippedExamples: string[] = [];
  const text = (v: Cell) => (v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());
  for (const r of rows) {
    const id = text(r[map.donorId!]).slice(0, 100);
    const amount = toAmount(r[map.amount!]);
    const date = toIsoDate(r[map.date!], dayFirst);
    if (!id || amount === null || amount <= 0 || !date) {
      skipped++;
      if (skippedExamples.length < 3) skippedExamples.push(r.map(text).join(", ").slice(0, 120));
      continue;
    }
    const opt = (k: FieldKey) => (map[k] !== undefined ? text(r[map[k]!]).slice(0, 100) || null : null);
    out.push([id, Math.round(amount * 100) / 100, date, opt("channel"), map.recurring !== undefined ? toBool(r[map.recurring]) : null, opt("donorType")]);
  }
  return { rows: out, skipped, skippedExamples };
}
