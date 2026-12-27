import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { sweepGameExpirations } from "@/lib/services/round-lifecycle-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    await requireHostApi();
    const { gameId: rawId } = await context.params;
    const gameId = assertValidUuid(rawId, "game ID");

    const sweep = await sweepGameExpirations(gameId);
    return noStoreJson({ sweep });
  } catch (error) {
    return handleApiError(error, "Failed to sweep overdue records.");
  }
}