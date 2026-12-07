/**
 * Billing is not wired to a payment provider yet.
 * "manual" lets owners switch tiers directly (development, pilots, comped nonprofits).
 * "disabled" blocks self-serve plan changes (production until Stripe is connected).
 */
export function billingMode(): "manual" | "disabled" {
  if (process.env.BILLING_MODE === "manual") return "manual";
  if (process.env.BILLING_MODE === "disabled") return "disabled";
  return process.env.NODE_ENV === "production" ? "disabled" : "manual";
}
