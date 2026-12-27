import { z } from "zod";

export const reportReasonCategorySchema = z.enum([
  "suspicious_request",
  "impersonation",
  "false_amount",
  "pressure_tactic",
  "duplicate_charge",
  "other",
]);

export const createReportSchema = z.object({
  reportedPlayerId: z.string().uuid("Select a valid player alias to report."),
  relatedTaskId: z.string().uuid().optional().nullable(),
  reasonCategory: reportReasonCategorySchema,
  reason: z
    .string()
    .trim()
    .min(10, "Describe what looked suspicious (at least 10 characters).")
    .max(600, "Keep the report summary under 600 characters."),
});

export const decideInvestigationSchema = z.object({
  decision: z.enum(["substantiated", "dismissed"]),
  decisionReason: z
    .string()
    .trim()
    .min(10, "Provide a brief evidence-based rationale (at least 10 characters).")
    .max(800, "Rationale must be under 800 characters."),
  evidenceRefs: z
    .array(z.string().trim().min(1).max(40))
    .max(30)
    .default([]),
});

export type ReportReasonCategory = z.infer<typeof reportReasonCategorySchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;
export type DecideInvestigationInput = z.infer<typeof decideInvestigationSchema>;