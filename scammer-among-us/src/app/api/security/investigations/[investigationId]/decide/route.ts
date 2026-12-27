import { NextRequest } from "next/server";
import { requireSecurityManagerApi } from "@/lib/auth/session";
import { decideInvestigationSchema } from "@/lib/validations/security-phase5";
import { decideInvestigationCase } from "@/lib/services/security-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ investigationId: string }> }
) {
  try {
    const ctx = await requireSecurityManagerApi();
    const { investigationId: rawId } = await context.params;
    const investigationId = assertValidUuid(rawId, "investigation ID");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }

    const parsed = decideInvestigationSchema.parse(body);
    const result = await decideInvestigationCase(ctx, investigationId, parsed);
    return noStoreJson({ result });
  } catch (error) {
    return handleApiError(error, "Failed to submit verdict.");
  }
}