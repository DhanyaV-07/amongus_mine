import { NextRequest } from "next/server";
import { requireHostApi } from "@/lib/auth/session";
import { auditLogsQuerySchema } from "@/lib/validations/host-phase3";
import { listGameAuditLogs } from "@/lib/services/host-controls-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    await requireHostApi();
    const { gameId: rawGameId } = await context.params;
    const gameId = assertValidUuid(rawGameId, "game ID");

    const parsed = auditLogsQuerySchema.parse({
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
      eventType: request.nextUrl.searchParams.get("eventType") ?? undefined,
    });

    const logs = await listGameAuditLogs(gameId, parsed.limit, parsed.eventType);
    return noStoreJson({ logs });
  } catch (error) {
    return handleApiError(error, "Failed to load audit logs.");
  }
}