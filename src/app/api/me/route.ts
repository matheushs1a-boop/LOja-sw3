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
  resolverUsuarioAutenticadoServidor,
} from "@/lib/discord/roles/permissions";
import type { GuildMembershipStatus, RespostaApiMe } from "@/lib/discord/types";
import { createServerSupabase, createServiceSupabase, supabaseConfigurado } from "@/lib/supabase/server";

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
  let guildMembershipStatus: GuildMembershipStatus = "unknown";
  let lastRoleSyncAt: string | null = null;
  let roleSyncStale = false;
  if (contexto && supabaseBridgeDisponivel() && !contexto.userId.startsWith("discord:")) {
    const { data: perfilSync } = await createServiceSupabase()
      .from("profiles")
      .select("guild_membership_status, last_role_sync_at, role_sync_stale")
      .eq("id", contexto.userId)
      .maybeSingle();
    if (perfilSync) {
      guildMembershipStatus = (perfilSync.guild_membership_status ?? "unknown") as GuildMembershipStatus;
      lastRoleSyncAt = perfilSync.last_role_sync_at ? String(perfilSync.last_role_sync_at) : null;
      roleSyncStale = Boolean(perfilSync.role_sync_stale);
    }
  }
  const needsReauth = contexto
    ? contexto.needsReauth
    : !possuiEscopoLeituraCargos(sessao.scopes);

  const metaCargos = {
    needsReauth,
    guildMembershipStatus,
    lastRoleSyncAt,
    roleSyncStale,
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
