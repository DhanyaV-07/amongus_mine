import { z } from "zod";

export const playerRoleSchema = z.enum(["crew_member", "scammer", "security_manager"]);

export const createGameSchema = z.object({
  gameName: z.string().trim().min(3, "Game name must be at least 3 characters.").max(80),
  totalDurationMinutes: z.coerce.number().int().min(5).max(300).default(60),
  roundDurationMinutes: z.coerce.number().int().min(1).max(60).default(10),
  finalRoundDurationMinutes: z.coerce.number().int().min(1).max(30).default(5),
  investigationDurationSeconds: z.coerce.number().int().min(30).max(900).default(120),
  startingBalance: z.coerce.number().int().min(0).max(100000).default(1000),
  initialScammerCount: z.coerce.number().int().min(1).max(20).default(3),
  securityManagerCount: z.coerce.number().int().min(1).max(20).default(3),
  crewTarget: z.coerce.number().int().min(100).max(100000).default(1600),
  scammerTarget: z.coerce.number().int().min(100).max(100000).default(1800),
  securityManagerTarget: z.coerce.number().int().min(100).max(100000).default(1600),
});

export const rosterEntrySchema = z.object({
  participantIdentifier: z
    .string()
    .trim()
    .min(3, "Identifier must be at least 3 characters.")
    .max(64, "Identifier is too long.")
    .regex(/^[A-Za-z0-9._-]+$/, "Identifiers can only contain letters, numbers, dots, underscores, or hyphens."),
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(80, "Display name is too long."),
  passcode: z
    .string()
    .trim()
    .min(6, "Custom passcode must be at least 6 characters.")
    .max(64, "Passcode is too long.")
    .optional(),
});

export const importParticipantsSchema = z.object({
  participants: z
    .array(rosterEntrySchema)
    .min(1, "Add at least one participant row.")
    .max(60, "Import up to 60 participants per batch."),
});

export const assignRoleManualSchema = z.object({
  mode: z.literal("manual"),
  playerId: z.string().uuid("Invalid player ID."),
  role: playerRoleSchema,
});

export const assignRolesRandomSchema = z.object({
  mode: z.literal("randomize"),
  scammerCount: z.coerce.number().int().min(1, "At least 1 Impostor is required.").max(25),
  securityManagerCount: z.coerce.number().int().min(1, "At least 1 Security Officer is required.").max(25),
});

export const roleAssignmentSchema = z.discriminatedUnion("mode", [
  assignRoleManualSchema,
  assignRolesRandomSchema,
]);

export type CreateGameInput = z.infer<typeof createGameSchema>;
export type RosterEntryInput = z.infer<typeof rosterEntrySchema>;
export type RoleAssignmentInput = z.infer<typeof roleAssignmentSchema>;