import { NextResponse } from "next/server";
import { appUrl } from "@/lib/supabase/origin";
import { createServerSupabase } from "@/lib/supabase/server";
import { FILTRO_AVATAR_DISCORD } from "@/lib/avatar-perfil";

export const dynamic = "force-dynamic";

function sanitizarDestinoInterno(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/loja";
  }
  return raw;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const destino = sanitizarDestinoInterno(url.searchParams.get("next"));
  if (!code) {
    return new Response("Código de login ausente.", {
      status: 400,
      headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
    });
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return new Response("Não foi possível concluir o login.", {
      status: 401,
      headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
    });
  }

  // Atualiza discord_username e avatar_url a cada login (§1.8 PROMPT_MELHORIA_GERAL)
  const user = data.user;
  if (user) {
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const discordUsername =
      typeof meta.name === "string"
        ? meta.name
        : typeof meta.preferred_username === "string"
          ? meta.preferred_username
          : null;
    const avatarUrl = typeof meta.avatar_url === "string" ? meta.avatar_url : null;

    if (discordUsername) {
      await supabase
        .from("profiles")
        .update({ discord_username: discordUsername })
        .eq("id", user.id);
    }
    if (avatarUrl) {
      await supabase.from("profiles")
        .update({ avatar_url: avatarUrl })
        .or(FILTRO_AVATAR_DISCORD)
        .eq("id", user.id);
    }
  }

  return NextResponse.redirect(appUrl(destino), {
    headers: { "Cache-Control": "no-store, private", Vary: "Cookie" },
  });
}
