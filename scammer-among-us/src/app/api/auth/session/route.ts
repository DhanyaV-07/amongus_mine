import { getAuthContext } from "@/lib/auth/session";
import { handleApiError, noStoreJson } from "@/lib/auth/http";

export async function GET() {
  try {
    const ctx = await getAuthContext();
    if (!ctx) {
      return noStoreJson({ authenticated: false }, 401);
    }

    if (ctx.role === "host") {
      return noStoreJson({
        authenticated: true,
        role: "host",
        redirectTo: "/host/dashboard",
        profile: {
          id: ctx.profile.id,
          participantIdentifier: ctx.profile.participantIdentifier,
          displayName: ctx.profile.displayName,
          anonymousPlayerId: ctx.profile.anonymousPlayerId,
          isHost: true,
        },
      });
    }

    return noStoreJson({
      authenticated: true,
      role: ctx.role,
      redirectTo: "/participant/dashboard",
      profile: {
        id: ctx.profile.id,
        participantIdentifier: ctx.profile.participantIdentifier,
        displayName: ctx.profile.displayName,
        anonymousPlayerId: ctx.profile.anonymousPlayerId,
        isHost: false,
      },
      activePlayer: ctx.activePlayer,
    });
  } catch (error) {
    return handleApiError(error, "Failed to verify session.");
  }
}