import { NextRequest } from "next/server";
import { requireParticipantApi } from "@/lib/auth/session";
import { submitTaskActionSchema } from "@/lib/validations/tasks-phase4";
import { submitTaskDecision } from "@/lib/services/participant-task-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ assignmentId: string }> }
) {
  try {
    const ctx = await requireParticipantApi();
    const { assignmentId: rawAssignmentId } = await context.params;
    const assignmentId = assertValidUuid(rawAssignmentId, "assignment ID");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }

    const parsed = submitTaskActionSchema.parse(body);
    const result = await submitTaskDecision(ctx, assignmentId, parsed.action);
    return noStoreJson(result);
  } catch (error) {
    return handleApiError(error, "Failed to submit mission decision.");
  }
}