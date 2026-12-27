import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { roleAssignmentSchema } from "@/lib/validations/host";
import { assignGameRoles } from "@/lib/services/host-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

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

    const parsed = roleAssignmentSchema.parse(body);
    const detail = await assignGameRoles(ctx.profile.id, gameId, parsed);
    return noStoreJson({ detail });
  } catch (error) {
    return handleApiError(error, "Failed to assign roles.");
  }
}