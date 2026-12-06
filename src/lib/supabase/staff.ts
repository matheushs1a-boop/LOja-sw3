import "server-only";
import { createServerSupabase } from "./server";

export async function getStaffContext() {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase: null, authenticated: false } as const;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("cargo")
    .eq("id", user.id)
    .maybeSingle();

  if (error || (profile?.cargo !== "admin" && profile?.cargo !== "dono")) {
    return { supabase: null, authenticated: true } as const;
  }

  return { supabase, authenticated: true } as const;
}
