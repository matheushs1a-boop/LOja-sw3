import { NextResponse } from "next/server";
import { montarUrlAutorizacaoDiscord } from "@/lib/discord/api";
import {
  lerConfigDiscord,
  resolverOrigemApp,
  sanitizarDestinoInterno,
} from "@/lib/discord/config";
import { gerarTokenAleatorio, gravarCookieEstadoOAuth } from "@/lib/discord/sessao";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origem = resolverOrigemApp(request);
  const config = lerConfigDiscord();

  if (!config) {
    const destinoErro = new URL("/loja", origem);
    destinoErro.searchParams.set("auth_erro", "configuracao");
    return NextResponse.redirect(destinoErro, {
      status: 302,
      headers: { "Cache-Control": "no-store, private" },
    });
  }

  const urlRequisicao = new URL(request.url);
  const nextPath = sanitizarDestinoInterno(urlRequisicao.searchParams.get("next"));
  const forcarConsentimento = urlRequisicao.searchParams.get("reauth") === "1";
  const expectedDiscordId = urlRequisicao.searchParams.get("account") ?? undefined;
  if (expectedDiscordId && !/^\d{17,20}$/.test(expectedDiscordId)) {
    const destinoErro = new URL(nextPath, origem);
    destinoErro.searchParams.set("auth_erro", "discord_falha");
    return NextResponse.redirect(destinoErro, { status: 302, headers: { "Cache-Control": "no-store, private" } });
  }
  const state = gerarTokenAleatorio(32);
  const urlAutorizacao = montarUrlAutorizacaoDiscord(config, state, {
    forcarConsentimento,
  });

  const response = NextResponse.redirect(urlAutorizacao, {
    status: 302,
    headers: { "Cache-Control": "no-store, private" },
  });

  await gravarCookieEstadoOAuth(response, state, nextPath, origem, config.sessionSecret, expectedDiscordId);
  return response;
}
