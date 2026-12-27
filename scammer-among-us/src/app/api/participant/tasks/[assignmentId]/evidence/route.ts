import { NextRequest } from "next/server";
import { requireParticipantApi } from "@/lib/auth/session";
import { listTaskEvidenceForParticipant } from "@/lib/services/participant-task-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ assignmentId: string }> }
) {
  try {
    const ctx = await requireParticipantApi();
    const { assignmentId: rawAssignmentId } = await context.params;
    const assignmentId = assertValidUuid(rawAssignmentId, "assignment ID");

    const result = await listTaskEvidenceForParticipant(ctx, assignmentId);
    return noStoreJson(result);
  } catch (error) {
    return handleApiError(error, "Failed to load mission evidence.");
  }
}