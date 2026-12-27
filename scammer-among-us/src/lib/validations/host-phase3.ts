import { z } from "zod";

const taskDistributionBucketSchema = z
  .object({
    L1: z.coerce.number().int().min(0).max(100),
    L2: z.coerce.number().int().min(0).max(100),
    L3: z.coerce.number().int().min(0).max(100),
    L4: z.coerce.number().int().min(0).max(100),
  })
  .refine(
    (bucket) => bucket.L1 + bucket.L2 + bucket.L3 + bucket.L4 > 0,
    "Each role's task distribution weights must sum to more than 0."
  );

export const updateGameSettingsSchema = z
  .object({
    gameName: z.string().trim().min(3, "Game name must be at least 3 characters.").max(80).optional(),
    totalDurationSeconds: z.coerce.number().int().min(300).max(18000).optional(),
    roundDurationSeconds: z.coerce.number().int().min(60).max(3600).optional(),
    finalRoundDurationSeconds: z.coerce.number().int().min(60).max(1800).optional(),
    startingBalance: z.coerce.number().int().min(0).max(100000).optional(),
    investigationDurationSeconds: z.coerce.number().int().min(30).max(900).optional(),
    initialScammerCount: z.coerce.number().int().min(1).max(25).optional(),
    securityManagerCount: z.coerce.number().int().min(1).max(25).optional(),
    maxMissionCreditsPerRound: z.coerce.number().int().min(0).max(5000).optional(),
    conversionTargetRoundingStep: z.coerce.number().int().min(1).max(100).optional(),
    allowBribeDebt: z.boolean().optional(),
    earlyEndPolicy: z.enum(["close_pending_unresolved", "grace_period"]).optional(),
    bribeTiers: z
      .object({
        low: z.coerce.number().int().min(1).max(10000),
        medium: z.coerce.number().int().min(1).max(10000),
        high: z.coerce.number().int().min(1).max(10000),
      })
      .refine(
        (tiers) => tiers.low <= tiers.medium && tiers.medium <= tiers.high,
        "Bribe tiers must satisfy low <= medium <= high."
      )
      .optional(),
    targetConfiguration: z
      .object({
        crew_member: z.coerce.number().int().min(100).max(100000),
        scammer: z.coerce.number().int().min(100).max(100000),
        security_manager: z.coerce.number().int().min(100).max(100000),
      })
      .optional(),
    scoringConfiguration: z
      .object({
        l1_correct: z.coerce.number().int().min(-2000).max(5000),
        l2_correct: z.coerce.number().int().min(-2000).max(5000),
        l3_correct: z.coerce.number().int().min(-2000).max(5000),
        l4_join: z.coerce.number().int().min(-2000).max(5000),
        l4_decline: z.coerce.number().int().min(-2000).max(5000),
        incorrect_decision: z.coerce.number().int().min(-5000).max(500),
        ignored_mandatory: z.coerce.number().int().min(-5000).max(500),
        research_bonus: z.coerce.number().int().min(0).max(1000),
        report_substantiated: z.coerce.number().int().min(-2000).max(5000),
        report_dismissed: z.coerce.number().int().min(-5000).max(500),
        manager_confirm_scammer: z.coerce.number().int().min(-2000).max(5000),
        manager_dismiss_false: z.coerce.number().int().min(-2000).max(5000),
        manager_wrong_restrict: z.coerce.number().int().min(-5000).max(500),
        manager_wrong_dismiss: z.coerce.number().int().min(-5000).max(500),
        manager_expired_case: z.coerce.number().int().min(-5000).max(500),
        scammer_private_objective: z.coerce.number().int().min(0).max(5000),
        scammer_trust_task: z.coerce.number().int().min(0).max(5000),
        scammer_influence_objective: z.coerce.number().int().min(0).max(5000),
        scammer_round_mission: z.coerce.number().int().min(0).max(5000),
        scammer_survive_round: z.coerce.number().int().min(0).max(5000),
        bribe_integrity_multiplier: z.coerce.number().int().min(0).max(10),
      })
      .optional(),
    taskDistributionConfiguration: z
      .object({
        crew_member: taskDistributionBucketSchema,
        scammer: taskDistributionBucketSchema,
        security_manager: taskDistributionBucketSchema,
      })
      .optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "Provide at least one setting field to update."
  );

export const endGameEarlySchema = z.object({
  confirm: z.literal(true, {
    message: "Explicit confirmation (confirm: true) is required to end the game early.",
  }),
  reason: z
    .string()
    .trim()
    .min(3, "Provide a brief reason for ending the game early.")
    .max(300, "Reason is too long."),
});

export const auditLogsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(100),
  eventType: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_]+$/, "eventType must be snake_case.")
    .optional(),
});

export type UpdateGameSettingsInput = z.infer<typeof updateGameSettingsSchema>;
export type EndGameEarlyInput = z.infer<typeof endGameEarlySchema>;
export type AuditLogsQueryInput = z.infer<typeof auditLogsQuerySchema>;