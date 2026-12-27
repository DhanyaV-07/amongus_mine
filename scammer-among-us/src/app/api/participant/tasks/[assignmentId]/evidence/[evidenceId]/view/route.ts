import { NextRequest } from "next/server";
import { requireParticipantApi } from "@/lib/auth/session";
import { viewTaskEvidenceForParticipant } from "@/lib/services/participant-task-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ assignmentId: string; evidenceId: string }> }
) {
  try {
    const ctx = await requireParticipantApi();
    const { assignmentId: rawAssignmentId, evidenceId: rawEvidenceId } = await context.params;
    const assignmentId = assertValidUuid(rawAssignmentId, "assignment ID");
    const evidenceId = assertValidUuid(rawEvidenceId, "evidence ID");

    const result = await viewTaskEvidenceForParticipant(ctx, assignmentId, evidenceId);
    return noStoreJson(result);
  } catch (error) {
    return handleApiError(error, "Failed to open evidence record.");
  }
}