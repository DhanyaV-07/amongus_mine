import { requireParticipantApi } from "@/lib/auth/session";
import { getParticipantDashboardExtras } from "@/lib/services/participant-dashboard-service";
import { handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    const ctx = await requireParticipantApi();
    const extras = await getParticipantDashboardExtras(ctx);
    return noStoreJson(extras);
  } catch (error) {
    return handleApiError(error, "Failed to load credit history.");
  }
}