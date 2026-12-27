import { NextRequest } from "next/server";
import { requireParticipantApi } from "@/lib/auth/session";
import { createReportSchema } from "@/lib/validations/security-phase5";
import {
  getParticipantReportsData,
  submitParticipantReport,
} from "@/lib/services/report-service";
import { AppError, handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    const ctx = await requireParticipantApi();
    const payload = await getParticipantReportsData(ctx);
    return noStoreJson(payload);
  } catch (error) {
    return handleApiError(error, "Failed to load reporting status.");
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

    const parsed = createReportSchema.parse(body);
    const report = await submitParticipantReport(ctx, parsed);
    return noStoreJson({ report }, 201);
  } catch (error) {
    return handleApiError(error, "Failed to submit report.");
  }
}