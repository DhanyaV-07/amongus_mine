import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { updateTaskSchema } from "@/lib/validations/host-phase3b";
import {
  deleteGameTask,
  getGameTask,
  updateGameTask,
} from "@/lib/services/host-content-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string; taskId: string }> }
) {
  try {
    await requireHostApi();
    const { gameId: rawGameId, taskId: rawTaskId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");
    const taskId = assertValidUuid(rawTaskId, "task ID");

    const task = await getGameTask(gameId, taskId);
    return noStoreJson({ task });
  } catch (error) {
    return handleApiError(error, "Failed to load task.");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ gameId: string; taskId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawGameId, taskId: rawTaskId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");
    const taskId = assertValidUuid(rawTaskId, "task ID");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }

    const parsed = updateTaskSchema.parse(body);
    const task = await updateGameTask(ctx.profile.id, gameId, taskId, parsed);
    return noStoreJson({ task });
  } catch (error) {
    return handleApiError(error, "Failed to update task.");
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string; taskId: string }> }
) {
  try {
    const ctx = await requireHostApi();
    const { gameId: rawGameId, taskId: rawTaskId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");
    const taskId = assertValidUuid(rawTaskId, "task ID");

    await deleteGameTask(ctx.profile.id, gameId, taskId);
    return noStoreJson({ deleted: true, taskId });
  } catch (error) {
    return handleApiError(error, "Failed to delete task.");
  }
}