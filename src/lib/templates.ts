/** Mission-driven OKR templates nonprofits can start from. */
export interface OkrTemplate {
  id: string;
  category: string;
  title: string;
  description: string;
  keyResults: { title: string; unit: string; start: number; target: number }[];
}

export const OKR_TEMPLATES: OkrTemplate[] = [
  {
    id: "reach",
    category: "Programs",
    title: "Expand the reach of our core program",
    description: "Serve more people without lowering quality.",
    keyResults: [
      { title: "Participants served", unit: "people", start: 0, target: 500 },
      { title: "New service locations opened", unit: "sites", start: 0, target: 2 },
      { title: "Participant satisfaction", unit: "%", start: 0, target: 90 },
    ],
  },
  {
    id: "outcomes",
    category: "Impact",
    title: "Improve measurable outcomes for participants",
    description: "Move from counting activities to proving change.",
    keyResults: [
      { title: "Participants reaching the primary outcome", unit: "%", start: 40, target: 65 },
      { title: "Programs with a documented logic model", unit: "programs", start: 0, target: 3 },
      { title: "Follow-up surveys completed at 6 months", unit: "%", start: 0, target: 70 },
    ],
  },
  {
    id: "funding",
    category: "Fundraising",
    title: "Build a diversified, sustainable funding base",
    description: "Reduce dependence on any single funder.",
    keyResults: [
      { title: "Share of revenue from largest funder", unit: "%", start: 45, target: 25 },
      { title: "Recurring monthly donors", unit: "donors", start: 0, target: 150 },
      { title: "Unrestricted revenue raised", unit: "$", start: 0, target: 250000 },
    ],
  },
  {
    id: "board",
    category: "Governance",
    title: "Strengthen board engagement and governance",
    description: "An informed board that actively advances the mission.",
    keyResults: [
      { title: "Board meeting attendance", unit: "%", start: 60, target: 90 },
      { title: "Board members making a personal gift", unit: "%", start: 50, target: 100 },
      { title: "Committee charters adopted", unit: "charters", start: 0, target: 4 },
    ],
  },
  {
    id: "volunteers",
    category: "Volunteers",
    title: "Grow skilled, retained volunteer engagement",
    description: "Match volunteers to the work that matters most.",
    keyResults: [
      { title: "Active volunteers", unit: "volunteers", start: 0, target: 120 },
      { title: "Volunteer hours contributed", unit: "hours", start: 0, target: 5000 },
      { title: "12-month volunteer retention", unit: "%", start: 35, target: 60 },
    ],
  },
  {
    id: "capacity",
    category: "Operations",
    title: "Build organizational capacity and a great place to work",
    description: "Invest in the people and systems behind the mission.",
    keyResults: [
      { title: "Staff engagement score", unit: "%", start: 60, target: 80 },
      { title: "Months of operating reserves", unit: "months", start: 2, target: 6 },
      { title: "Core processes documented", unit: "processes", start: 0, target: 10 },
    ],
  },
];
