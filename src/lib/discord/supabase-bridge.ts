import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { NextResponse } from "next/server";
import { createServiceSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import { deveUsarCookieSeguro } from "./config";
import type { UsuarioDiscord } from "./types";

function emailSinteticoDiscord(discordId: string): string {
  return `discord-${discordId}@users.loja-sw3.app`;
}

function nomeNinjaSeguro(usuario: UsuarioDiscord): string {
  const limpo = usuario.displayName.replace(/\s+/g, " ").trim().slice(0, 40);
  return limpo.length >= 2 ? limpo : "Ninja sem nome";
}

export function supabaseBridgeDisponivel(): boolean {
  return Boolean(
    supabaseConfigurado() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

/**
 * Garante as linhas do jogador nas tabelas do bot Iro (`player_status` para S Ryō / S Token
 * e `player_vars` para inventário `leth_shop_<id>`), sem sobrescrever saldos existentes.
 */
async function garantirLinhasBotIro(
  service: ReturnType<typeof createServiceSupabase>,
  discordId: string,
): Promise<void> {
  try {
    await Promise.all([
      service
        .from("player_status")
        .upsert({ user_id: discordId }, { onConflict: "user_id", ignoreDuplicates: true }),
      service
        .from("player_vars")
        .upsert({ user_id: discordId }, { onConflict: "user_id", ignoreDuplicates: true }),
    ]);
  } catch {
    // Tabelas do bot podem não existir em ambientes sem a migration 0012.
  }
}

/**
 * Vincula a conta oficial autenticada via Discord OAuth2 à conta correspondente no Supabase Auth
 * (`auth.users` + `public.profiles` + `player_status` + `player_vars`) e grava os cookies
 * oficiais de sessão do Supabase diretamente na resposta HTTP.
 *
 * Assim, saldo (S Ryō e S Token), inventário, compras (`comprar_item`), extrato e ficha ninja
 * funcionam nativamente com RLS e sincronização em tempo real com o bot Iro.
 */
export async function vincularSessaoSupabase(
  usuario: UsuarioDiscord,
  response: NextResponse,
  origem: string,
): Promise<{ vinculado: boolean }> {
  if (!supabaseBridgeDisponivel()) {
    return { vinculado: false };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return { vinculado: false };
  }

  try {
    const service = createServiceSupabase();

    // 1. Procura perfil já vinculado a este Discord ID (preservando contas antigas, cargos e histórico).
    const { data: perfilExistente } = await service
      .from("profiles")
      .select("id")
      .eq("discord_id", usuario.id)
      .maybeSingle();

    let userId: string | null = perfilExistente?.id ? String(perfilExistente.id) : null;
    let email: string | null = null;

    if (userId) {
      const { data: authUserRes } = await service.auth.admin.getUserById(userId);
      email = authUserRes?.user?.email ?? null;

      if (!email) {
        email = emailSinteticoDiscord(usuario.id);
        await service.auth.admin.updateUserById(userId, {
          email,
          email_confirm: true,
        });
      }

      // Mantém username e avatar sempre atualizados no perfil.
      await service
        .from("profiles")
        .update({
          discord_username: usuario.username,
          avatar_url: usuario.avatarUrl,
        })
        .eq("id", userId);
    } else {
      email = emailSinteticoDiscord(usuario.id);
      const { data: criado, error: erroCriar } = await service.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: {
          provider_id: usuario.id,
          sub: usuario.id,
          name: usuario.username,
          full_name: usuario.displayName,
          avatar_url: usuario.avatarUrl,
          custom_claims: {
            global_name: usuario.globalName ?? usuario.displayName,
          },
        },
      });

      if (!erroCriar && criado?.user?.id) {
        userId = criado.user.id;
      }
    }

    if (!email) {
      return { vinculado: false };
    }

    // 2. Gera token de sessão no servidor (sem enviar e-mail) e recupera o userId se já existia em auth.users.
    const { data: linkData, error: linkError } = await service.auth.admin.generateLink({
      type: "magiclink",
      email,
    });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkError || !hashedToken) {
      return { vinculado: false };
    }

    const finalUserId = userId ?? linkData.user?.id ?? null;
    if (finalUserId) {
      // Rede de segurança: garante a linha em public.profiles com discord_id preenchido.
      await service
        .from("profiles")
        .upsert(
          {
            id: finalUserId,
            discord_id: usuario.id,
            discord_username: usuario.username,
            nome_ninja: nomeNinjaSeguro(usuario),
            avatar_url: usuario.avatarUrl,
          },
          { onConflict: "id", ignoreDuplicates: true },
        );
    }

    await garantirLinhasBotIro(service, usuario.id);

    // 3. Troca o hashed_token por sessão real do Supabase gravando os cookies diretamente no NextResponse.
    const seguro = deveUsarCookieSeguro(origem);
    const ssrClient = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll: () => [],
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

    const { error: verifyError } = await ssrClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: "magiclink",
    });

    return { vinculado: !verifyError };
  } catch {
    return { vinculado: false };
  }
}
