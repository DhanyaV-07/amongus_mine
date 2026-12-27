import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { createTaskSchema } from "@/lib/validations/host-phase3b";
import { createGameTask, listGameTasks } from "@/lib/services/host-content-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    const tasks = await listGameTasks(gameId);
    return noStoreJson({ tasks });
  } catch (error) {
    return handleApiError(error, "Failed to load task pool.");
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

    const parsed = createTaskSchema.parse(body);
    const task = await createGameTask(ctx.profile.id, gameId, parsed);
    return noStoreJson({ task }, 201);
  } catch (error) {
    return handleApiError(error, "Failed to create task.");
  }
}