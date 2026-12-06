import { NextResponse } from "next/server";
import {
  resolverOrigemApp,
  validarOrigemRequisicao,
} from "@/lib/discord/config";
import { limparCookieSessaoDiscord } from "@/lib/discord/sessao";
import { createServerSupabase, supabaseConfigurado } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const origem = resolverOrigemApp(request);
  const aceitaJson = request.headers.get("accept")?.includes("application/json") ?? false;

  if (!validarOrigemRequisicao(request, origem)) {
    if (aceitaJson) {
      return NextResponse.json(
        { ok: false, erro: "Origem não autorizada." },
        { status: 403, headers: { "Cache-Control": "no-store, private" } },
      );
    }
    return new Response("Origem não autorizada.", {
      status: 403,
      headers: { "Cache-Control": "no-store, private" },
    });
  }

  if (supabaseConfigurado()) {
    try {
      const supabase = await createServerSupabase();
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Não impede o encerramento da sessão oficial do Discord caso o Supabase não esteja ativo.
    }
  }

  const response = aceitaJson
    ? NextResponse.json(
        { ok: true },
        { status: 200, headers: { "Cache-Control": "no-store, private" } },
      )
    : NextResponse.redirect(new URL("/loja", origem), {
        status: 303,
        headers: { "Cache-Control": "no-store, private" },
      });

  limparCookieSessaoDiscord(response, origem);
  return response;
}
