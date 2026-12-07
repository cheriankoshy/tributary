import type { PlanTier } from "@prisma/client";

export type LimitKey = "members" | "strategies" | "objectives" | "programs" | "grants";

export interface PlanDef {
  tier: PlanTier;
  name: string;
  price: number; // USD / month, billed annually
  blurb: string;
  limits: Record<LimitKey, number>; // Infinity = unlimited
  features: string[];
}

export const PLANS: Record<PlanTier, PlanDef> = {
  FREE: {
    tier: "FREE",
    name: "Seedling",
    price: 0,
    blurb: "For small and volunteer-led organizations getting their plan on paper.",
    limits: { members: 5, strategies: 1, objectives: 15, programs: 3, grants: 10 },
    features: [
      "1 active strategic plan",
      "Up to 15 objectives with key results",
      "3 programs with outcome tracking",
      "Grant & deadline tracker (10 grants)",
      "Board view for up to 5 seats",
    ],
  },
  GROWTH: {
    tier: "GROWTH",
    name: "Growth",
    price: 39,
    blurb: "For staffed nonprofits running several programs and funders.",
    limits: { members: 25, strategies: 5, objectives: Infinity, programs: 25, grants: Infinity },
    features: [
      "Everything in Seedling",
      "25 seats (board seats included)",
      "Unlimited objectives & grants",
      "Funder-ready impact reports",
      "Cross-team work board",
    ],
  },
  IMPACT: {
    tier: "IMPACT",
    name: "Impact",
    price: 129,
    blurb: "For multi-site and federated organizations.",
    limits: { members: Infinity, strategies: Infinity, objectives: Infinity, programs: Infinity, grants: Infinity },
    features: [
      "Everything in Growth",
      "Unlimited seats & programs",
      "Multiple concurrent plans",
      "Priority support & onboarding",
      "API & integrations (coming soon)",
    ],
  },
};

export function limitFor(tier: PlanTier, key: LimitKey) {
  return PLANS[tier].limits[key];
}

export function isWithinLimit(tier: PlanTier, key: LimitKey, currentCount: number) {
  return currentCount < limitFor(tier, key);
}

export function formatLimit(n: number) {
  return Number.isFinite(n) ? String(n) : "Unlimited";
}
