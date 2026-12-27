import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { advanceGameRound } from "@/lib/services/round-lifecycle-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawId } = await context.params;
    const gameId = assertValidUuid(rawId, "game ID");

    let opts: { enterFinalRound?: boolean; finalizeGame?: boolean } = {};
    const text = await request.text();
    if (text.trim().length > 0) {
      try {
        opts = JSON.parse(text) as { enterFinalRound?: boolean; finalizeGame?: boolean };
      } catch {
        throw new AppError("Invalid JSON request body.", 400);
      }
    }

    const result = await advanceGameRound(ctx.profile.id, gameId, opts);
    return noStoreJson({ result });
  } catch (error) {
    return handleApiError(error, "Failed to advance round.");
  }
}