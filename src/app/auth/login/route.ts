import { NextResponse } from "next/server";
import { appUrl } from "@/lib/supabase/origin";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: appUrl("/auth/callback").href },
  });

  if (error || !data.url) {
    return new Response("Não foi possível iniciar o login com Discord.", { status: 502 });
  }

  return NextResponse.redirect(data.url);
}
