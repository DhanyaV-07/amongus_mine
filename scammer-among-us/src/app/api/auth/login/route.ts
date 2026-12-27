import { NextRequest } from "next/server";
import { loginSchema } from "@/lib/validations/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeIdentifier } from "@/lib/auth/identifier";
import { AppError, handleApiError, noStoreJson, sanitizeNextPath } from "@/lib/auth/http";

export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400);
    }

    const parsed = loginSchema.parse(body);
    const admin = createSupabaseAdminClient();
    const supabase = await createSupabaseServerClient();

    const nextParam = request.nextUrl.searchParams.get("next");

    if (parsed.mode === "host") {
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: parsed.email.toLowerCase(),
        password: parsed.password,
      });

      if (signInError || !signInData.user) {
        console.error("[Host Login] signInWithPassword failed:", {
          status: signInError?.status,
          code: signInError?.code,
          message: signInError?.message,
        });
        return noStoreJson({ error: "Invalid Host credentials." }, 401);
      }

      const { data: profile, error: profileError } = await admin
        .from("profiles")
        .select("id, is_host, account_status, display_name, participant_identifier")
        .eq("auth_user_id", signInData.user.id)
        .maybeSingle();

      if (profileError) {
        console.error("[Host Login] profiles lookup failed:", profileError);
        await supabase.auth.signOut({ scope: "local" });
        return noStoreJson({ error: "Invalid Host credentials." }, 401);
      }

      if (!profile || !profile.is_host || profile.account_status !== "active") {
        console.error("[Host Login] profile mismatch or inactive:", {
          authUserId: signInData.user.id,
          found: Boolean(profile),
          isHost: profile?.is_host,
          accountStatus: profile?.account_status,
        });
        await supabase.auth.signOut({ scope: "local" });
        return noStoreJson({ error: "Invalid Host credentials." }, 401);
      }

      return noStoreJson({
        authenticated: true,
        role: "host",
        redirectTo: sanitizeNextPath(nextParam, ["/host"], "/host/dashboard"),
        profile: {
          displayName: profile.display_name,
          participantIdentifier: profile.participant_identifier,
        },
      });
    }

    // Participant login: Roll Number / ID + Passcode (mapped to Auth user server-side)
    const normalizedId = normalizeIdentifier(parsed.participantIdentifier);

    const { data: profile, error: participantProfileError } = await admin
      .from("profiles")
      .select("id, auth_user_id, display_name, anonymous_player_id, is_host, account_status")
      .eq("participant_identifier", normalizedId)
      .maybeSingle();

    if (participantProfileError) {
      console.error("[Participant Login] profiles lookup failed:", participantProfileError);
      return noStoreJson({ error: "Invalid participant ID or passcode." }, 401);
    }

    if (
      !profile ||
      !profile.auth_user_id ||
      profile.is_host ||
      profile.account_status !== "active"
    ) {
      return noStoreJson({ error: "Invalid participant ID or passcode." }, 401);
    }

    const { data: authUserData, error: getUserError } = await admin.auth.admin.getUserById(
      profile.auth_user_id
    );

    if (getUserError || !authUserData.user?.email) {
      console.error("[Participant Login] getUserById failed:", getUserError?.message);
      return noStoreJson({ error: "Invalid participant ID or passcode." }, 401);
    }

    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: authUserData.user.email,
      password: parsed.passcode,
    });

    if (signInError || !signInData.user || signInData.user.id !== profile.auth_user_id) {
      console.error("[Participant Login] signInWithPassword failed:", {
        status: signInError?.status,
        code: signInError?.code,
        message: signInError?.message,
      });
      return noStoreJson({ error: "Invalid participant ID or passcode." }, 401);
    }

    const { data: enrollments } = await admin
      .from("game_players")
      .select("id, player_role")
      .eq("profile_id", profile.id);

    if (!enrollments || enrollments.length === 0) {
      await supabase.auth.signOut({ scope: "local" });
      return noStoreJson(
        { error: "Your account is not enrolled in any game session yet." },
        403
      );
    }

    const isSecurityManager = enrollments.some((e) => e.player_role === "security_manager");
    const allowedPrefixes = isSecurityManager ? ["/participant", "/security"] : ["/participant"];

    return noStoreJson({
      authenticated: true,
      redirectTo: sanitizeNextPath(nextParam, allowedPrefixes, "/participant/dashboard"),
      profile: {
        displayName: profile.display_name,
        anonymousPlayerId: profile.anonymous_player_id,
      },
    });
  } catch (error) {
    return handleApiError(error, "Unable to sign in right now.");
  }
}