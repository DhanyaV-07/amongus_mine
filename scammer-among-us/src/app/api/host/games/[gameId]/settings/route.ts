import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { updateGameSettingsSchema } from "@/lib/validations/host-phase3";
import {
  getGameReadiness,
  getGameSettingsDetail,
  updateGameSettings,
} from "@/lib/services/host-settings-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    const [settings, readiness] = await Promise.all([
      getGameSettingsDetail(gameId),
      getGameReadiness(gameId),
    ]);

    return noStoreJson({ settings, readiness });
  } catch (error) {
    return handleApiError(error, "Failed to load game settings.");
  }
}

export async function PATCH(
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

    const parsed = updateGameSettingsSchema.parse(body);
    const result = await updateGameSettings(ctx.profile.id, gameId, parsed);
    return noStoreJson(result);
  } catch (error) {
    return handleApiError(error, "Failed to update game settings.");
  }
}