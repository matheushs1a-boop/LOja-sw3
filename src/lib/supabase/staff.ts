import "server-only";
import { lerSessaoDiscord } from "@/lib/discord/sessao";
import { supabaseBridgeDisponivel } from "@/lib/discord/supabase-bridge";
import { createServerSupabase, createServiceSupabase } from "./server";

export async function getStaffContext() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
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

  const sessaoDiscord = await lerSessaoDiscord();
  if (!sessaoDiscord) {
    return { supabase: null, authenticated: false } as const;
  }

  if (!supabaseBridgeDisponivel()) {
    return { supabase: null, authenticated: true } as const;
  }

  const service = createServiceSupabase();
  const { data: profile, error } = await service
    .from("profiles")
    .select("cargo")
    .eq("discord_id", sessaoDiscord.user.id)
    .maybeSingle();

  if (error || (profile?.cargo !== "admin" && profile?.cargo !== "dono")) {
    return { supabase: null, authenticated: true } as const;
  }

  return { supabase: service, authenticated: true } as const;
}
