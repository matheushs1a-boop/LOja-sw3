import { createHash, timingSafeEqual } from "node:crypto";
import { discordBotConfigurado } from "@/lib/discord/api";
import { syncDiscordRoles } from "@/lib/discord/roles/sync";
import { createServiceSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Formato devolvido por public.bot_perfil() (supabase/migrations/..._funcoes.sql)
interface PerfilBot {
  nome_ninja: string;
  ryo: number;
  rank: string;
  inventario: { item: string; raridade: string; quantidade: number }[];
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  const secret = process.env.BOT_API_SECRET;
  if (!secret) return json({ erro: "Integração indisponível." }, 503);

  const authorization = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    return json({ erro: "Acesso negado." }, 401);
  }

  const discordId = new URL(request.url).searchParams.get("discord_id");
  if (!discordId || !/^\d{17,20}$/.test(discordId)) {
    return json({ erro: "Informe um ID válido do Discord." }, 400);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return json({ erro: "Integração indisponível." }, 503);

  try {
    // Só service_role executa bot_perfil (grant no banco). A chave nunca sai do servidor.
    const response = await fetch(new URL("/rest/v1/rpc/bot_perfil", url), {
      method: "POST",
      cache: "no-store",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_discord_id: discordId }),
    });
    if (!response.ok) return json({ erro: "Falha ao consultar o perfil." }, 502);
    const perfil: PerfilBot | null = await response.json();
    if (!perfil) return json({ erro: "Jogador não encontrado." }, 404);
    return json(perfil);
  } catch {
    return json({ erro: "Falha ao consultar o Supabase." }, 502);
  }
}

/** O bot chama este endpoint ao receber mudanças de cargos no Gateway. */
export async function POST(request: Request) {
  const secret = process.env.BOT_API_SECRET;
  if (!secret || !discordBotConfigurado()) return json({ erro: "Integração indisponível." }, 503);
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return json({ erro: "Acesso negado." }, 401);
  }
  const discordId = new URL(request.url).searchParams.get("discord_id");
  if (!discordId || !/^\d{15,25}$/.test(discordId)) return json({ erro: "Informe um ID válido do Discord." }, 400);
  try {
    const { data, error } = await createServiceSupabase().from("profiles").select("id").eq("discord_id", discordId).maybeSingle();
    if (error) return json({ erro: "Falha ao localizar o jogador." }, 503);
    if (!data) return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
    const resultado = await syncDiscordRoles(data.id, { source: "bot_webhook", porBot: true });
    if (!resultado.ok && resultado.status !== "not_member") {
      return json({ erro: resultado.message }, 503);
    }
    return json({ sincronizado: true });
  } catch {
    return json({ erro: "Não foi possível sincronizar os cargos." }, 503);
  }
}
