/**
 * Sector benchmarks used for comparison in donor reports.
 * Overall retention, donor and dollar change come from the FEP Q4 2025 report
 * (15,102 organizations). The new/repeat retention figures are long-run FEP
 * averages and should be refreshed from the latest FEP release.
 */
export const BENCHMARKS = {
  source: "Fundraising Effectiveness Project (FEP), Q4 2025 report",
  overallRetention: 0.433,
  newDonorRetention: 0.19,
  repeatDonorRetention: 0.69,
  dollarRetention: 0.42,
  donorChange: -0.036,
  dollarChange: 0.05,
  // FEP Q3 2025: donors giving $5,000+ were about 3% of donors and 77.5% of dollars
  majorDonorShareOfDollars: 0.775,
} as const;
