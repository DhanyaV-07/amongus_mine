import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { getHostDebriefPayload } from "@/lib/services/debrief-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    await requireHostApi();
    const { gameId: rawId } = await context.params;
    const gameId = assertValidUuid(rawId, "game ID");

    const debrief = await getHostDebriefPayload(gameId);
    return noStoreJson({ debrief });
  } catch (error) {
    return handleApiError(error, "Failed to load debrief summary.");
  }
}