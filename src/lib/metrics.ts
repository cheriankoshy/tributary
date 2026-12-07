export function metricValue(m: { cumulative: boolean; entries: { value: number; date: Date }[] }) {
  if (m.entries.length === 0) return 0;
  if (m.cumulative) return m.entries.reduce((s, e) => s + e.value, 0);
  return [...m.entries].sort((a, b) => a.date.getTime() - b.date.getTime()).at(-1)!.value;
}

/** Running series for charts: cumulative totals or raw values, in date order. */
export function metricSeries(m: { cumulative: boolean; entries: { value: number; date: Date }[] }) {
  const sorted = [...m.entries].sort((a, b) => a.date.getTime() - b.date.getTime());
  let run = 0;
  return sorted.map((e) => (m.cumulative ? (run += e.value) : e.value));
}
