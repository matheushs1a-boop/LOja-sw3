import { NextResponse } from "next/server";
import { resolverOrigemApp } from "@/lib/discord/config";
import {
  lerSessaoDiscordComStatus,
  limparCookieSessaoDiscord,
} from "@/lib/discord/sessao";
import type { RespostaApiMe } from "@/lib/discord/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { sessao, cookieInvalido } = await lerSessaoDiscordComStatus();

  const corpo: RespostaApiMe = sessao
    ? { authenticated: true, user: sessao.user }
    : { authenticated: false, user: null };

  const response = NextResponse.json(corpo, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, private",
      Vary: "Cookie",
    },
  });

  if (cookieInvalido) {
    limparCookieSessaoDiscord(response, resolverOrigemApp(request));
  }

  return response;
}
