import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { seedStarterTaskBank } from "@/lib/services/host-content-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    const result = await seedStarterTaskBank(ctx.profile.id, gameId);
    return noStoreJson(result, 201);
  } catch (error) {
    return handleApiError(error, "Failed to seed starter task bank.");
  }
}