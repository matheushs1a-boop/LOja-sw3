import { NextResponse } from "next/server";
import { sanitizarDestinoInterno } from "@/lib/discord/config";
import { appUrl } from "@/lib/supabase/origin";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const next = sanitizarDestinoInterno(new URL(request.url).searchParams.get("next"));
  const callback = appUrl("/auth/callback");
  if (next !== "/loja") callback.searchParams.set("next", next);

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: callback.href },
  });

  if (error || !data.url) {
    return new Response("Não foi possível iniciar o login com Discord.", {
      status: 502,
      headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
    });
  }

  return NextResponse.redirect(data.url, {
    headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
  });
}
