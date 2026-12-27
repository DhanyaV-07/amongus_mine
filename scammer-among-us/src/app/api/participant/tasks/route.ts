import { requireParticipantApi } from "@/lib/auth/session";
import { listParticipantTasks } from "@/lib/services/participant-task-service";
import { handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    const ctx = await requireParticipantApi();
    const payload = await listParticipantTasks(ctx);
    return noStoreJson(payload);
  } catch (error) {
    return handleApiError(error, "Failed to load missions.");
  }
}