import { z } from "zod";
import { taskActionSchema } from "@/lib/validations/host-phase3b";

export const assignRoundTasksSchema = z.object({
  roundNumber: z.coerce.number().int().min(1).max(20).optional(),
  tasksPerPlayer: z.coerce.number().int().min(1).max(12).optional(),
  deadlineSeconds: z.coerce.number().int().min(30).max(3600).optional(),
});

export const submitTaskActionSchema = z.object({
  action: taskActionSchema,
});

export type AssignRoundTasksInput = z.infer<typeof assignRoundTasksSchema>;
export type SubmitTaskActionInput = z.infer<typeof submitTaskActionSchema>;