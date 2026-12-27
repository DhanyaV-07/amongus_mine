import { NextRequest } from "next/server";
import { requireSecurityManagerApi } from "@/lib/auth/session";
import { getInvestigationDetail } from "@/lib/services/security-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ investigationId: string }> }
) {
  try {
    const ctx = await requireSecurityManagerApi();
    const { investigationId: rawId } = await context.params;
    const investigationId = assertValidUuid(rawId, "investigation ID");

    const investigation = await getInvestigationDetail(ctx, investigationId);
    return noStoreJson({ investigation });
  } catch (error) {
    return handleApiError(error, "Failed to load investigation.");
  }
}