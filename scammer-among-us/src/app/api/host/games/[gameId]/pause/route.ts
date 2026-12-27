import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { pauseGameSession } from "@/lib/services/host-controls-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    const result = await pauseGameSession(ctx.profile.id, gameId);
    return noStoreJson({ game: result });
  } catch (error) {
    return handleApiError(error, "Failed to pause game.");
  }
}