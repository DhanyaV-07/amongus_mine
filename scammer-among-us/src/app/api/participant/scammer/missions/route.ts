import { NextRequest } from "next/server";
import { requireParticipantApi } from "@/lib/auth/session";
import { completeMissionSchema } from "@/lib/validations/bribes-phase6";
import { completeScammerMission, getScammerOpsPayload } from "@/lib/services/scammer-service";
import { AppError, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    const ctx = await requireParticipantApi();
    const payload = await getScammerOpsPayload(ctx);
    return noStoreJson(payload);
  } catch (error) {
    return handleApiError(error, "Failed to load covert operations.");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireParticipantApi();
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }
    const parsed = completeMissionSchema.parse(body);
    const result = await completeScammerMission(ctx, parsed.missionId);
    return noStoreJson({ result });
  } catch (error) {
    return handleApiError(error, "Failed to complete covert mission.");
  }
}