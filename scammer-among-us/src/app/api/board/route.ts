import { io } from "next/cache";
import { NextRequest } from "next/server";
import { getPublicBoardPayload } from "@/lib/services/public-board-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(request: NextRequest) {
  try {
    await io();
    const rawGameId = request.nextUrl.searchParams.get("gameId");
    const gameId = rawGameId ? assertValidUuid(rawGameId, "game ID") : undefined;
    const payload = await getPublicBoardPayload(gameId);
    return noStoreJson(payload);
  } catch (error) {
    return handleApiError(error, "Failed to load live board.");
  }
}