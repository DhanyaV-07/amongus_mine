import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { endGameEarlySchema } from "@/lib/validations/host-phase3";
import { endGameEarlySession } from "@/lib/services/host-controls-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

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

    const parsed = endGameEarlySchema.parse(body);
    const result = await endGameEarlySession(ctx.profile.id, gameId, parsed);
    return noStoreJson({ game: result });
  } catch (error) {
    return handleApiError(error, "Failed to end game early.");
  }
}