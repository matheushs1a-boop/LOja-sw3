import { NextResponse } from "next/server";
import { resolverOrigemApp } from "@/lib/discord/config";
import {
  lerSessaoDiscordComStatus,
  limparCookieSessaoDiscord,
} from "@/lib/discord/sessao";
import {
  supabaseBridgeDisponivel,
  vincularSessaoSupabase,
} from "@/lib/discord/supabase-bridge";
import type { RespostaApiMe } from "@/lib/discord/types";
import { createServerSupabase, supabaseConfigurado } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origem = resolverOrigemApp(request);
  const { sessao, cookieInvalido } = await lerSessaoDiscordComStatus();

  if (!sessao) {
    const corpo: RespostaApiMe = {
      authenticated: false,
      user: null,
      supabaseLinked: false,
      supabaseJustLinked: false,
    };
    const response = NextResponse.json(corpo, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, private",
        Vary: "Cookie",
      },
    });
    if (cookieInvalido) {
      limparCookieSessaoDiscord(response, origem);
    }
    return response;
  }

  let supabaseLinked = false;
  let supabaseJustLinked = false;

  if (supabaseConfigurado()) {
    try {
      const supabase = await createServerSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      supabaseLinked = Boolean(user);
    } catch {
      supabaseLinked = false;
    }
  }

  // Prepara resposta temporária para capturar cookies caso precisemos vincular agora.
  if (!supabaseLinked && supabaseBridgeDisponivel()) {
    const bridgeResponse = NextResponse.json(
      {
        authenticated: true,
        user: sessao.user,
        supabaseLinked: true,
        supabaseJustLinked: true,
      } satisfies RespostaApiMe,
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, private",
          Vary: "Cookie",
        },
      },
    );

    const resultado = await vincularSessaoSupabase(sessao.user, bridgeResponse, origem);
    if (resultado.vinculado) {
      return bridgeResponse;
    }
    supabaseJustLinked = false;
  }

  const corpo: RespostaApiMe = {
    authenticated: true,
    user: sessao.user,
    supabaseLinked,
    supabaseJustLinked,
  };

  return NextResponse.json(corpo, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, private",
      Vary: "Cookie",
    },
  });
}
