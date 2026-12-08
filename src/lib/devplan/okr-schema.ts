import { z } from "zod";

export const OkrProposalSchema = z.object({
  goalObjective: z.object({
    title: z.string(),
    description: z.string(),
    alignToObjectiveId: z.string().nullable(),
  }),
  objectives: z.array(
    z.object({
      ref: z.string(),
      streamKey: z.string(),
      title: z.string(),
      description: z.string(),
      teamName: z.string().nullable(),
      pillarId: z.string().nullable(),
      keyResults: z.array(z.object({ title: z.string(), unit: z.string(), start: z.number(), target: z.number() })),
      initiatives: z.array(z.object({ title: z.string(), quarter: z.number().int().nullable() })),
      dependsOn: z.array(z.object({ id: z.string(), why: z.string() })),
      blockers: z.array(z.object({ title: z.string(), detail: z.string() })),
    }),
  ),
  alignment: z.array(z.object({ kind: z.enum(["supports", "gap", "conflict", "dependency"]), text: z.string() })),
});
export type OkrProposal = z.infer<typeof OkrProposalSchema>;

