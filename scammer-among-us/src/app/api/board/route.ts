import { io } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { getPublicBoardPayload } from "@/lib/services/public-board-service";
import { assertValidUuid, handleApiError } from "@/lib/auth/http";

export async function GET(request: NextRequest) {
  try {
    await io();
    const rawGameId = request.nextUrl.searchParams.get("gameId");
    const gameId = rawGameId ? assertValidUuid(rawGameId, "game ID") : undefined;
    const payload = await getPublicBoardPayload(gameId);
    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=3, stale-while-revalidate=5",
      },
    });
  } catch (error) {
    return handleApiError(error, "Failed to load live board.");
  }
}