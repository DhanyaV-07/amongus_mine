import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { importParticipantsSchema } from "@/lib/validations/host";
import { getHostGameDetail, importParticipantsToGame } from "@/lib/services/host-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    const detail = await getHostGameDetail(gameId);
    return noStoreJson(detail);
  } catch (error) {
    return handleApiError(error, "Failed to fetch players.");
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

    const parsed = importParticipantsSchema.parse(body);
    const { results, detail } = await importParticipantsToGame(
      ctx.profile.id,
      gameId,
      parsed.participants
    );

    return noStoreJson({ results, detail }, 201);
  } catch (error) {
    return handleApiError(error, "Failed to import participants.");
  }
}