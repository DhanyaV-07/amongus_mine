import { requireSecurityManagerApi } from "@/lib/auth/session";
import { getSecurityBribesPayload } from "@/lib/services/scammer-service";
import { handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    const ctx = await requireSecurityManagerApi();
    const payload = await getSecurityBribesPayload(ctx);
    return noStoreJson(payload);
  } catch (error) {
    return handleApiError(error, "Failed to load bribe offers.");
  }
}