import { NextResponse } from "next/server";
import { possuiEscopoLeituraCargos, resolverOrigemApp } from "@/lib/discord/config";
import {
  lerSessaoDiscordComStatus,
  limparCookieSessaoDiscord,
} from "@/lib/discord/sessao";
import {
  supabaseBridgeDisponivel,
  vincularSessaoSupabase,
} from "@/lib/discord/supabase-bridge";
import {
  getUserRoles,
  resolverUsuarioAutenticadoServidor,
} from "@/lib/discord/roles/permissions";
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
      needsReauth: false,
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

  const contexto = await resolverUsuarioAutenticadoServidor();
  const snapshot = contexto ? await getUserRoles(contexto.userId) : null;
  const needsReauth = contexto
    ? contexto.needsReauth
    : !possuiEscopoLeituraCargos(sessao.scopes);

  const metaCargos = {
    needsReauth,
    guildMembershipStatus: snapshot?.guildMembershipStatus ?? ("unknown" as const),
    lastRoleSyncAt: snapshot?.lastRoleSyncAt ?? null,
    roleSyncStale: snapshot?.roleSyncStale ?? false,
  };

  if (!supabaseLinked && supabaseBridgeDisponivel()) {
    const bridgeResponse = NextResponse.json(
      {
        authenticated: true,
        user: sessao.user,
        supabaseLinked: true,
        supabaseJustLinked: true,
        ...metaCargos,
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
    ...metaCargos,
  };

  return NextResponse.json(corpo, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, private",
      Vary: "Cookie",
    },
  });
}
