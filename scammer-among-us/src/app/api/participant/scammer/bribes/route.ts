import { NextRequest } from "next/server";
import { requireParticipantApi } from "@/lib/auth/session";
import { createBribeOfferSchema } from "@/lib/validations/bribes-phase6";
import { createBribeOffer } from "@/lib/services/scammer-service";
import { AppError, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireParticipantApi();
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }
    const parsed = createBribeOfferSchema.parse(body);
    const offer = await createBribeOffer(ctx, parsed);
    return noStoreJson({ offer }, 201);
  } catch (error) {
    return handleApiError(error, "Failed to send bribe offer.");
  }
}