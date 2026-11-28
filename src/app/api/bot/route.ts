import { createHash, timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PerfilBot {
  id: string;
  nome_ninja: string;
  ryo: number;
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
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

  const options = {
    cache: "no-store",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  } satisfies RequestInit;

  try {
    const profiles = new URL("/rest/v1/profiles", url);
    profiles.search = new URLSearchParams({
      select: "id,nome_ninja,ryo",
      discord_id: `eq.${discordId}`,
      limit: "1",
    }).toString();
    const profileResponse = await fetch(profiles, options);
    if (!profileResponse.ok) return json({ erro: "Falha ao consultar o perfil." }, 502);
    const [profile]: PerfilBot[] = await profileResponse.json();
    if (!profile) return json({ erro: "Jogador não encontrado." }, 404);

    const inventory = new URL("/rest/v1/inventory", url);
    inventory.search = new URLSearchParams({
      select: "item_id,quantidade,items(nome,raridade)",
      user_id: `eq.${profile.id}`,
      quantidade: "gt.0",
      order: "item_id.asc",
    }).toString();
    const inventoryResponse = await fetch(inventory, options);
    if (!inventoryResponse.ok) return json({ erro: "Falha ao consultar o inventário." }, 502);

    return json({
      nome_ninja: profile.nome_ninja,
      ryo: profile.ryo,
      inventario: await inventoryResponse.json(),
    });
  } catch {
    return json({ erro: "Falha ao consultar o Supabase." }, 502);
  }
}
