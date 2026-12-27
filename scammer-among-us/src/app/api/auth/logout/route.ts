import { createSupabaseServerClient } from "@/lib/supabase/server";
import { handleApiError, noStoreJson } from "@/lib/auth/http";

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: "local" });
    return noStoreJson({ authenticated: false, redirectTo: "/login" });
  } catch (error) {
    return handleApiError(error, "Unable to sign out.");
  }
}