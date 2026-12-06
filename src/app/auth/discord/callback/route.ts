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
import { vincularSessaoSupabase } from "@/lib/discord/supabase-bridge";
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
    // Troca o código pelo token e busca /users/@me apenas no backend; o token é descartado em seguida.
    const accessToken = await trocarCodigoPorToken(config, code);
    const usuario = await buscarUsuarioDiscord(accessToken);

    const destinoSeguro = sanitizarDestinoInterno(validacaoEstado.next);
    const response = NextResponse.redirect(new URL(destinoSeguro, origem), {
      status: 302,
      headers: { "Cache-Control": "no-store, private" },
    });

    limparCookieEstadoOAuth(response, origem);
    await gravarCookieSessaoDiscord(response, usuario, origem, config.sessionSecret);
    await vincularSessaoSupabase(usuario, response, origem);
    return response;
  } catch (erro) {
    if (erro instanceof DiscordApiError) {
      return redirecionarComErro(origem, "discord_falha");
    }
    return redirecionarComErro(origem, "discord_falha");
  }
}
