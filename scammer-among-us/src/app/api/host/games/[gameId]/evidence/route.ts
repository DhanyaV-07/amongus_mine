import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { createEvidenceSchema } from "@/lib/validations/host-phase3b";
import { createGameEvidence, listGameEvidence } from "@/lib/services/host-content-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    const evidence = await listGameEvidence(gameId);
    return noStoreJson({ evidence });
  } catch (error) {
    return handleApiError(error, "Failed to load evidence records.");
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }

    const parsed = createEvidenceSchema.parse(body);
    const evidence = await createGameEvidence(ctx.profile.id, gameId, parsed);
    return noStoreJson({ evidence }, 201);
  } catch (error) {
    return handleApiError(error, "Failed to create evidence record.");
  }
}