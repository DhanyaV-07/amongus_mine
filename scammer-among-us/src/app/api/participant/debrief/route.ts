import { requireParticipantApi } from "@/lib/auth/session";
import { getParticipantDebriefPayload } from "@/lib/services/debrief-service";
import { handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    const ctx = await requireParticipantApi();
    const debrief = await getParticipantDebriefPayload(ctx);
    return noStoreJson({ debrief });
  } catch (error) {
    return handleApiError(error, "Failed to load player debrief.");
  }
}