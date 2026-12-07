export interface KRLike {
  startValue: number;
  targetValue: number;
  currentValue: number;
}

/** 0..1 progress of a key result; supports decreasing targets (e.g. reduce wait time). */
export function krProgress(kr: KRLike): number {
  const span = kr.targetValue - kr.startValue;
  if (span === 0) return kr.currentValue === kr.targetValue ? 1 : 0;
  const p = (kr.currentValue - kr.startValue) / span;
  return Math.max(0, Math.min(1, p));
}

export interface ObjectiveLike {
  keyResults: KRLike[];
  children?: ObjectiveLike[];
}

/** Objective progress = mean of its KRs; falls back to aligned children when it has none. */
export function objectiveProgress(o: ObjectiveLike): number {
  if (o.keyResults.length > 0) {
    return o.keyResults.reduce((s, kr) => s + krProgress(kr), 0) / o.keyResults.length;
  }
  if (o.children && o.children.length > 0) {
    return o.children.reduce((s, c) => s + objectiveProgress(c), 0) / o.children.length;
  }
  return 0;
}

export type Health = "on_track" | "at_risk" | "off_track" | "done" | "not_started";

/** Compares progress against time elapsed between start and due date. */
export function health(progress: number, start: Date, due: Date | null, now = new Date()): Health {
  if (progress >= 1) return "done";
  if (!due) return progress > 0 ? "on_track" : "not_started";
  const total = due.getTime() - start.getTime();
  const elapsed = Math.max(0, Math.min(1, total <= 0 ? 1 : (now.getTime() - start.getTime()) / total));
  if (elapsed < 0.05 && progress === 0) return "not_started";
  const gap = elapsed - progress;
  if (gap <= 0.15) return "on_track";
  if (gap <= 0.35) return "at_risk";
  return "off_track";
}

export const HEALTH_LABEL: Record<Health, string> = {
  on_track: "On track",
  at_risk: "At risk",
  off_track: "Off track",
  done: "Achieved",
  not_started: "Not started",
};
