export function money(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

export function num(n: number, unit = "") {
  const s = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(n);
  if (!unit) return s;
  if (unit === "%") return `${s}%`;
  if (unit === "$") return money(n);
  return `${s} ${unit}`;
}

export function pct(p: number) {
  return `${Math.round(p * 100)}%`;
}

export function date(d: Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(d);
}

export function daysUntil(d: Date, now = new Date()) {
  return Math.ceil((d.getTime() - now.getTime()) / 864e5);
}

export function relative(d: Date, now = new Date()) {
  const days = daysUntil(d, now);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "org";
}

/** Parses an <input type="date"> value as a UTC date. */
export function parseDate(v: FormDataEntryValue | null): Date | null {
  if (!v || typeof v !== "string") return null;
  const d = new Date(`${v}T00:00:00Z`);
  return isNaN(d.getTime()) ? null : d;
}

export function toDateInput(d: Date | null | undefined) {
  return d ? d.toISOString().slice(0, 10) : "";
}
