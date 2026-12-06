import { NextResponse } from "next/server";
import {
  buscarUsuarioDiscord,
  DiscordApiError,
  trocarCodigoPorToken,
} from "@/lib/discord/api";
import {
  lerConfigDiscord,
  resolverOrigemApp,
  sanitizarDestinoInterno,
} from "@/lib/discord/config";
import {
  gravarCookieSessaoDiscord,
  limparCookieEstadoOAuth,
  validarEConsumirEstadoOAuth,
} from "@/lib/discord/sessao";
import {
  garantirContaSupabasePorDiscord,
  vincularSessaoSupabase,
} from "@/lib/discord/supabase-bridge";
import {
  salvarTokensOAuthCifrados,
  syncDiscordRoles,
} from "@/lib/discord/roles/sync";
import type { CodigoErroAuthDiscord } from "@/lib/discord/types";

export const dynamic = "force-dynamic";

function redirecionarComErro(origem: string, codigo: CodigoErroAuthDiscord): NextResponse {
  const destino = new URL("/loja", origem);
  destino.searchParams.set("auth_erro", codigo);
  const response = NextResponse.redirect(destino, {
    status: 302,
    headers: { "Cache-Control": "no-store, private" },
  });
  limparCookieEstadoOAuth(response, origem);
  return response;
}

export async function GET(request: Request) {
  const origem = resolverOrigemApp(request);
  const url = new URL(request.url);

  const erroDiscord = url.searchParams.get("error");
  if (erroDiscord) {
    return redirecionarComErro(
      origem,
      erroDiscord === "access_denied" ? "acesso_negado" : "discord_falha",
    );
  }

  const config = lerConfigDiscord();
  if (!config) {
    return redirecionarComErro(origem, "configuracao");
  }

  const state = url.searchParams.get("state");
  const validacaoEstado = await validarEConsumirEstadoOAuth(state, config.sessionSecret);
  if (!validacaoEstado.valido) {
    return redirecionarComErro(origem, "estado_invalido");
  }

  const code = url.searchParams.get("code")?.trim();
  if (!code || code.length > 512) {
    return redirecionarComErro(origem, "codigo_ausente");
  }

  try {
    // 1. Troca o código por tokens exclusivamente no backend e busca /users/@me.
    const tokenBundle = await trocarCodigoPorToken(config, code);
    const usuario = await buscarUsuarioDiscord(tokenBundle.accessToken);

    if (validacaoEstado.expectedDiscordId && validacaoEstado.expectedDiscordId !== usuario.id) {
      const destinoErro = new URL(validacaoEstado.next, origem);
      destinoErro.searchParams.set("auth_erro", "discord_falha");
      const response = NextResponse.redirect(destinoErro, {
        status: 302,
        headers: { "Cache-Control": "no-store, private" },
      });
      limparCookieEstadoOAuth(response, origem);
      return response;
    }

    const destinoSeguro = sanitizarDestinoInterno(validacaoEstado.next);
    const response = NextResponse.redirect(new URL(destinoSeguro, origem), {
      status: 302,
      headers: { "Cache-Control": "no-store, private" },
    });

    limparCookieEstadoOAuth(response, origem);
    await gravarCookieSessaoDiscord(
      response,
      usuario,
      origem,
      config.sessionSecret,
      tokenBundle.scope,
    );

    // 2. Vincula conta no Supabase + armazena tokens cifrados no backend + sincroniza cargos do servidor.
    const conta = await garantirContaSupabasePorDiscord(usuario);
    await vincularSessaoSupabase(usuario, response, origem, conta);

    if (conta) {
      await Promise.all([
        salvarTokensOAuthCifrados(conta.userId, usuario.id, tokenBundle),
        syncDiscordRoles(conta.userId, {
          source: "login",
          directAccessToken: tokenBundle.accessToken,
          force: true,
        }),
      ]);
    }

    return response;
  } catch (erro) {
    if (erro instanceof DiscordApiError) {
      return redirecionarComErro(origem, "discord_falha");
    }
    return redirecionarComErro(origem, "discord_falha");
  }
}
