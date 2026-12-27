import { requireSecurityManagerApi } from "@/lib/auth/session";
import { getSecurityConsolePayload } from "@/lib/services/security-service";
import { handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    const ctx = await requireSecurityManagerApi();
    const payload = await getSecurityConsolePayload(ctx);
    return noStoreJson(payload);
  } catch (error) {
    return handleApiError(error, "Failed to load Security queue.");
  }
}