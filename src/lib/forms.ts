export function str(fd: FormData, k: string, max = 500): string {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function optStr(fd: FormData, k: string, max = 5000): string | null {
  const v = str(fd, k, max);
  return v === "" ? null : v;
}

export function optNum(fd: FormData, k: string): number | null {
  const v = str(fd, k, 50).replace(/[,$\s]/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function reqNum(fd: FormData, k: string, fallback = 0): number {
  return optNum(fd, k) ?? fallback;
}
