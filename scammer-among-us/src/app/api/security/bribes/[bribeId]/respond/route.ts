import { NextRequest } from "next/server";
import { requireSecurityManagerApi } from "@/lib/auth/session";
import { respondBribeSchema } from "@/lib/validations/bribes-phase6";
import { respondToBribeOffer } from "@/lib/services/scammer-service";
import { AppError, assertValidUuid, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ bribeId: string }> }
) {
  try {
    const ctx = await requireSecurityManagerApi();
    const { bribeId: rawId } = await context.params;
    const bribeId = assertValidUuid(rawId, "bribe ID");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }
    const parsed = respondBribeSchema.parse(body);
    const result = await respondToBribeOffer(ctx, bribeId, parsed.decision);
    return noStoreJson({ result });
  } catch (error) {
    return handleApiError(error, "Failed to respond to bribe offer.");
  }
}