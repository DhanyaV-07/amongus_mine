import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { updateEvidenceSchema } from "@/lib/validations/host-phase3b";
import { deleteGameEvidence, updateGameEvidence } from "@/lib/services/host-content-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ gameId: string; evidenceId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawGameId, evidenceId: rawEvidenceId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");
    const evidenceId = assertValidUuid(rawEvidenceId, "evidence ID");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }

    const parsed = updateEvidenceSchema.parse(body);
    const evidence = await updateGameEvidence(ctx.profile.id, gameId, evidenceId, parsed);
    return noStoreJson({ evidence });
  } catch (error) {
    return handleApiError(error, "Failed to update evidence record.");
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string; evidenceId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawGameId, evidenceId: rawEvidenceId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");
    const evidenceId = assertValidUuid(rawEvidenceId, "evidence ID");

    await deleteGameEvidence(ctx.profile.id, gameId, evidenceId);
    return noStoreJson({ deleted: true, evidenceId });
  } catch (error) {
    return handleApiError(error, "Failed to delete evidence record.");
  }
}