import { z } from "zod";

export const evidenceTypeSchema = z.enum([
  "group_discussion",
  "expense_record",
  "official_notice",
  "account_activity",
  "profile_directory",
  "task_history",
  "event_board",
]);

export const evidenceAccessScopeSchema = z.enum([
  "task_linked",
  "investigation_only",
  "game_wide",
]);

export const taskCategorySchema = z.enum(["L1", "L2", "L3", "L4"]);

export const taskActionSchema = z.enum([
  "accept",
  "reject",
  "request_clarification",
  "keep_pending",
  "join",
  "decline",
]);

export const taskStatusSchema = z.enum(["draft", "active", "closed", "invalidated"]);

export const createEvidenceSchema = z.object({
  evidenceType: evidenceTypeSchema,
  refCode: z
    .string()
    .trim()
    .min(2, "Reference code must be at least 2 characters.")
    .max(40, "Reference code is too long.")
    .regex(/^[A-Za-z0-9._-]+$/, "Reference code may use letters, numbers, dots, underscores, or hyphens."),
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(140),
  content: z.record(z.string(), z.unknown()),
  accessScope: evidenceAccessScopeSchema.default("task_linked"),
});

export const updateEvidenceSchema = z
  .object({
    evidenceType: evidenceTypeSchema.optional(),
    refCode: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[A-Za-z0-9._-]+$/)
      .optional(),
    title: z.string().trim().min(3).max(140).optional(),
    content: z.record(z.string(), z.unknown()).optional(),
    accessScope: evidenceAccessScopeSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, "Provide at least one field to update.");

export const taskScoringOverrideSchema = z.object({
  correct: z.coerce.number().int().min(-2000).max(5000).optional(),
  incorrect: z.coerce.number().int().min(-5000).max(500).optional(),
  decline: z.coerce.number().int().min(-2000).max(2000).optional(),
  ignored: z.coerce.number().int().min(-5000).max(500).optional(),
});

export const createTaskSchema = z
  .object({
    templateCode: z
      .string()
      .trim()
      .min(2)
      .max(24)
      .regex(/^[A-Za-z0-9._-]+$/)
      .optional()
      .nullable(),
    title: z.string().trim().min(3, "Task title must be at least 3 characters.").max(140),
    description: z.string().trim().min(10, "Provide a clear participant-facing description.").max(2000),
    senderId: z.string().uuid().optional().nullable(),
    senderDisplay: z.string().trim().min(2, "Sender display label is required.").max(100),
    availableActions: z
      .array(taskActionSchema)
      .min(2, "Provide at least 2 selectable actions.")
      .max(6)
      .refine((actions) => new Set(actions).size === actions.length, "Actions must be unique."),
    mandatory: z.boolean().default(true),
    roundNumber: z.coerce.number().int().min(1).max(20).default(1),
    status: z.enum(["draft", "active"]).default("active"),
    taskCategory: taskCategorySchema,
    expectedAction: taskActionSchema,
    scoringOverride: taskScoringOverrideSchema.optional(),
    feedbackExplanation: z
      .string()
      .trim()
      .min(8, "Feedback explanation is required.")
      .max(1200),
    learningNote: z.string().trim().min(8, "Learning note is required.").max(600),
    evidencePathHint: z.string().trim().min(3, "Evidence path hint is required.").max(400),
    evidenceIds: z.array(z.string().uuid()).default([]),
  })
  .refine(
    (data) => data.availableActions.includes(data.expectedAction),
    "expectedAction must be one of availableActions."
  );

export const updateTaskSchema = z
  .object({
    templateCode: z
      .string()
      .trim()
      .min(2)
      .max(24)
      .regex(/^[A-Za-z0-9._-]+$/)
      .optional()
      .nullable(),
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().min(10).max(2000).optional(),
    senderId: z.string().uuid().optional().nullable(),
    senderDisplay: z.string().trim().min(2).max(100).optional(),
    availableActions: z
      .array(taskActionSchema)
      .min(2)
      .max(6)
      .refine((actions) => new Set(actions).size === actions.length, "Actions must be unique.")
      .optional(),
    mandatory: z.boolean().optional(),
    roundNumber: z.coerce.number().int().min(1).max(20).optional(),
    status: taskStatusSchema.optional(),
    taskCategory: taskCategorySchema.optional(),
    expectedAction: taskActionSchema.optional(),
    scoringOverride: taskScoringOverrideSchema.optional(),
    feedbackExplanation: z.string().trim().min(8).max(1200).optional(),
    learningNote: z.string().trim().min(8).max(600).optional(),
    evidencePathHint: z.string().trim().min(3).max(400).optional(),
    evidenceIds: z.array(z.string().uuid()).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, "Provide at least one field to update.");

export type CreateEvidenceInput = z.infer<typeof createEvidenceSchema>;
export type UpdateEvidenceInput = z.infer<typeof updateEvidenceSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;