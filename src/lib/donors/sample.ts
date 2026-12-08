import type { Gift } from "./analyze";

/** Deterministic, realistic-looking sample donor file for demos and tests. */
export function sampleGifts(opts: { startYear?: number; years?: number; seed?: number } = {}): Gift[] {
  const startYear = opts.startYear ?? 2020;
  const years = opts.years ?? 6;
  let s = opts.seed ?? 42;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const channels = ["Direct mail", "Online", "Event", "Peer-to-peer"];
  const out: Gift[] = [];
  let id = 1000;
  type D = { id: string; base: number; active: boolean; tenure: number; monthly: boolean; channel: string; type: string };
  const pool: D[] = [];
  for (let y = 0; y < years; y++) {
    const year = startYear + y;
    // acquisition shrinks slightly each year (sector pattern)
    const acquired = Math.round(900 * (1 - y * 0.04));
    for (let i = 0; i < acquired; i++) {
      const r = rnd();
      const base = r < 0.55 ? 25 + rnd() * 70 : r < 0.85 ? 100 + rnd() * 150 : r < 0.97 ? 250 + rnd() * 700 : r < 0.995 ? 1000 + rnd() * 3500 : 5000 + rnd() * 20000;
      const ch = channels[Math.floor(rnd() * channels.length)];
      pool.push({ id: `D${id++}`, base, active: true, tenure: 0, monthly: rnd() < 0.06, channel: ch, type: rnd() < 0.93 ? "Individual" : "Organization" });
    }
    for (const d of pool) {
      if (!d.active) {
        if (rnd() < 0.04) d.active = true; // recapture
        else continue;
      }
      const gifts = d.monthly ? 12 : rnd() < 0.2 ? 2 : 1;
      const drift = 0.8 + rnd() * 0.5;
      d.base = d.base * (d.tenure ? drift : 1);
      for (let k = 0; k < gifts; k++) {
        const month = d.monthly ? k + 1 : rnd() < 0.35 ? 12 : 1 + Math.floor(rnd() * 12);
        const day = 1 + Math.floor(rnd() * 27);
        const amount = Math.max(5, Math.round((d.monthly ? d.base / 6 : d.base / gifts) * 100) / 100);
        out.push({ donorId: d.id, amount, date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, channel: d.channel, recurring: d.monthly, donorType: d.type });
      }
      d.tenure++;
      // retention: first-year ~22%, repeat ~62%, monthly ~85%, larger donors stickier
      const p = d.monthly ? 0.85 : d.tenure === 1 ? 0.2 + Math.min(0.15, d.base / 20000) : 0.6 + Math.min(0.2, d.base / 10000);
      d.active = rnd() < p;
    }
  }
  return out;
}
