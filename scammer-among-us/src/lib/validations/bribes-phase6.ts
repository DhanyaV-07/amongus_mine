import { z } from "zod";

export const createBribeOfferSchema = z.object({
  managerId: z.string().uuid("Select a valid Security Officer."),
  tier: z.enum(["low", "medium", "high"]),
  relatedInvestigationId: z.string().uuid().optional().nullable(),
});

export const respondBribeSchema = z.object({
  decision: z.enum(["accepted", "rejected"]),
});

export const completeMissionSchema = z.object({
  missionId: z.string().uuid("Invalid mission ID."),
});

export type CreateBribeOfferInput = z.infer<typeof createBribeOfferSchema>;
export type RespondBribeInput = z.infer<typeof respondBribeSchema>;
export type CompleteMissionInput = z.infer<typeof completeMissionSchema>;