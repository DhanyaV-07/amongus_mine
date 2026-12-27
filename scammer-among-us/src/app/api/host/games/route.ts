import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { createGameSchema } from "@/lib/validations/host";
import { createLobbyGame, listHostGames } from "@/lib/services/host-service";
import { AppError, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    await requireHostApi();
    const games = await listHostGames();
    return noStoreJson({ games });
  } catch (error) {
    return handleApiError(error, "Failed to load games.");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireHostApi();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }

    const parsed = createGameSchema.parse(body);
    const game = await createLobbyGame(ctx.profile.id, parsed);
    return noStoreJson({ game }, 201);
  } catch (error) {
    return handleApiError(error, "Failed to create game.");
  }
}