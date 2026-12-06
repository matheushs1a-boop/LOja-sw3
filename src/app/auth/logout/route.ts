import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  deveUsarCookieSeguro,
  resolverOrigemApp,
  validarOrigemRequisicao,
} from "@/lib/discord/config";
import { limparCookieSessaoDiscord } from "@/lib/discord/sessao";
import { supabaseConfigurado } from "@/lib/supabase/server";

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

  const response = aceitaJson
    ? NextResponse.json(
        { ok: true },
        { status: 200, headers: { "Cache-Control": "no-store, private" } },
      )
    : NextResponse.redirect(new URL("/loja", origem), {
        status: 303,
        headers: { "Cache-Control": "no-store, private" },
      });

  if (supabaseConfigurado()) {
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (url && key) {
        const store = await cookies();
        const seguro = deveUsarCookieSeguro(origem);
        const supabase = createServerClient(url, key, {
          cookies: {
            getAll: () => store.getAll(),
            setAll(values: { name: string; value: string; options: CookieOptions }[]) {
              for (const { name, value, options } of values) {
                response.cookies.set(name, value, {
                  ...options,
                  secure: seguro,
                });
              }
            },
          },
        });
        await supabase.auth.signOut({ scope: "local" });
      }
    } catch {
      // Não impede o encerramento da sessão oficial do Discord caso o Supabase não esteja ativo.
    }
  }

  limparCookieSessaoDiscord(response, origem);
  return response;
}
