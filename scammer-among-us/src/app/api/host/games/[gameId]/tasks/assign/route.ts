import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { assignRoundTasksSchema } from "@/lib/validations/tasks-phase4";
import { assignTasksForRound } from "@/lib/services/task-engine-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    let rawBody: unknown = {};
    const text = await request.text();
    if (text.trim().length > 0) {
      try {
        rawBody = JSON.parse(text);
      } catch {
        throw new AppError("Invalid JSON request body.", 400);
      }
    }

    const parsed = assignRoundTasksSchema.parse(rawBody);
    const result = await assignTasksForRound(ctx.profile.id, gameId, parsed);
    return noStoreJson(result, 201);
  } catch (error) {
    return handleApiError(error, "Failed to dispatch round tasks.");
  }
}