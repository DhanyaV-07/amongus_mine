import { NextRequest } from "next/server";
import { requireSecurityManagerApi } from "@/lib/auth/session";
import { claimReportCase } from "@/lib/services/security-service";
import { assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ reportId: string }> }
) {
  try {
    const ctx = await requireSecurityManagerApi();
    const { reportId: rawId } = await context.params;
    const reportId = assertValidUuid(rawId, "report ID");

    const investigation = await claimReportCase(ctx, reportId);
    return noStoreJson({ investigation }, 201);
  } catch (error) {
    return handleApiError(error, "Failed to claim case.");
  }
}