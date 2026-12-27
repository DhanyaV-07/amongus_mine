import { z } from "zod";

export const participantLoginSchema = z.object({
  mode: z.literal("participant"),
  participantIdentifier: z
    .string()
    .trim()
    .min(3, "Enter your assigned roll number or player ID.")
    .max(64, "Identifier is too long.")
    .regex(/^[A-Za-z0-9._-]+$/, "Use letters, numbers, dots, underscores, or hyphens only."),
  passcode: z
    .string()
    .min(4, "Enter your assigned access passcode.")
    .max(128, "Passcode is too long."),
});

export const hostLoginSchema = z.object({
  mode: z.literal("host"),
  email: z.string().trim().email("Enter a valid Host email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

export const loginSchema = z.discriminatedUnion("mode", [
  participantLoginSchema,
  hostLoginSchema,
]);

export type LoginInput = z.infer<typeof loginSchema>;