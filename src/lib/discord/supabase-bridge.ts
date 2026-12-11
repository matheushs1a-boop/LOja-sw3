import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { NextResponse } from "next/server";
import { createServiceSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import { FILTRO_AVATAR_DISCORD } from "@/lib/avatar-perfil";
import { deveUsarCookieSeguro } from "./config";
import type { UsuarioDiscord } from "./types";

export interface ContaSupabaseVinculada {
  userId: string;
  email: string;
}

function emailSinteticoDiscord(discordId: string): string {
  return `discord-${discordId}@users.loja-sw3.app`;
}

function nomeNinjaSeguro(usuario: UsuarioDiscord): string {
  const limpo = usuario.displayName.replace(/\s+/g, " ").trim().slice(0, 40);
  return limpo.length >= 2 ? limpo : "Ninja sem nome";
}

/** Espelha public.iro_valor(text) da migration 0012. */
export function parseNumeroBot(valor: unknown): number {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  const texto = String(valor ?? "").trim();
  if (!/^-?[0-9]+([.,][0-9]+)?$/.test(texto)) return 0;
  const n = Number(texto.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}


export function supabaseBridgeDisponivel(): boolean {
  return Boolean(
    supabaseConfigurado() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

/**
 * Consulta leve (apenas 1 SELECT) para o caminho de leitura/SSR.
 * Evita os 3 UPDATEs + auth.admin.getUserById + 2 UPSERTs de `garantirContaSupabasePorDiscord`
 * a cada abertura de página ou sincronização.
 */
export async function buscarContaExistentePorDiscord(
  discordId: string,
): Promise<{ userId: string } | null> {
  if (!supabaseBridgeDisponivel()) return null;
  try {
    const service = createServiceSupabase();
    const { data, error } = await service
      .from("profiles")
      .select("id")
      .eq("discord_id", discordId)
      .maybeSingle();
    if (error || !data?.id) return null;
    return { userId: String(data.id) };
  } catch {
    return null;
  }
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
 * Garante a existência da conta do jogador Discord em `auth.users`, `public.profiles`,
 * `public.player_status` e `public.player_vars`, preservando contas existentes e cargos.
 */
export async function garantirContaSupabasePorDiscord(
  usuario: UsuarioDiscord,
): Promise<ContaSupabaseVinculada | null> {
  if (!supabaseBridgeDisponivel()) return null;

  try {
    const service = createServiceSupabase();

    const { data: perfilExistente, error: erroPerfil } = await service
      .from("profiles")
      .select("id")
      .eq("discord_id", usuario.id)
      .maybeSingle();
    if (erroPerfil) {
      console.error("[vinculo-discord] falha ao buscar perfil:", erroPerfil.code, erroPerfil.message);
      return null;
    }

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

      await service
        .from("profiles")
        .update({ discord_username: usuario.username })
        .eq("id", userId);

      await service.from("profiles")
        .update({ avatar_url: usuario.avatarUrl })
        .eq("id", userId)
        .or(FILTRO_AVATAR_DISCORD);
    } else {
      email = emailSinteticoDiscord(usuario.id);
      const { data: criado, error: erroCriar } = await service.auth.admin.createUser({
        email,
        email_confirm: true,
        // app_metadata só pode ser gravado pela service_role: é dele que o trigger
        // handle_new_user tira o discord_id (migration 0065, falha S3).
        app_metadata: { discord_id: usuario.id },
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
      } else {
        // Se o e-mail sintético já existia em auth.users sem linha em profiles, recupera via generateLink.
        const { data: linkLookup } = await service.auth.admin.generateLink({
          type: "magiclink",
          email,
        });
        // Só adota a conta que o próprio site criou para ESTE Discord (app_metadata, que só
        // a service_role grava). Uma conta com o e-mail sintético criada por cadastro público
        // não é adotada (S3): fica registrado para a staff.
        const discordDaConta = (linkLookup?.user?.app_metadata as { discord_id?: unknown } | undefined)?.discord_id;
        if (linkLookup?.user?.id && discordDaConta === usuario.id) {
          userId = linkLookup.user.id;
        } else if (linkLookup?.user?.id) {
          console.error("[vinculo-discord] e-mail sintético ocupado por conta não criada pelo site; vínculo recusado.");
        }
      }
    }

    if (!userId || !email) {
      console.error("[vinculo-discord] conta de autenticação não encontrada nem criada.");
      return null;
    }

    // Só cria o perfil quando ele não existe. Com o perfil já vinculado, um upsert aqui
    // fazia o banco validar nome_ninja (o nome do Discord) antes de ver o conflito: um
    // nome com símbolos/emoji derrubava o vínculo inteiro (sem saldo, cargo nem sessão).
    if (!perfilExistente) {
      const criarPerfil = (nome: string) =>
        service.from("profiles").upsert(
          {
            id: userId,
            discord_id: usuario.id,
            discord_username: usuario.username,
            nome_ninja: nome,
            avatar_url: usuario.avatarUrl,
          },
          { onConflict: "id", ignoreDuplicates: true },
        );
      let { error: erroVinculo } = await criarPerfil(nomeNinjaSeguro(usuario));
      if (erroVinculo?.code === "23514") {
        // Nome do Discord reprovado por nome_ninja_valido: o jogador escolhe o nome no cadastro.
        ({ error: erroVinculo } = await criarPerfil("Ninja sem nome"));
      }
      if (erroVinculo) {
        console.error("[vinculo-discord] falha ao criar perfil:", erroVinculo.code, erroVinculo.message);
        return null;
      }
    }
    // Nome de exibição para o Cartão do Player (coluna da migration 0023; falha é ignorada).
    await service
      .from("profiles")
      .update({ discord_global_name: (usuario.globalName ?? usuario.displayName).slice(0, 64) })
      .eq("id", userId);

    // Confirma o vínculo, inclusive quando o perfil já existia e o upsert foi ignorado.
    const { data: vinculo, error: erroConsultaVinculo } = await service
      .from("profiles")
      .select("id")
      .eq("discord_id", usuario.id)
      .maybeSingle();
    if (erroConsultaVinculo || vinculo?.id !== userId) {
      console.error("[vinculo-discord] vínculo não confirmado:", erroConsultaVinculo?.code ?? "id diferente");
      return null;
    }

    await garantirLinhasBotIro(service, usuario.id);
    return { userId, email };
  } catch (erro) {
    console.error("[vinculo-discord] erro inesperado:", erro instanceof Error ? erro.message : erro);
    return null;
  }
}

/**
 * Vincula a conta oficial autenticada via Discord OAuth2 à sessão Supabase Auth (cookies SSR).
 * Funciona mesmo se o provedor de e-mail estiver desativado (nesse caso o backend ainda
 * opera via `lerSessaoDiscord()` + `garantirContaSupabasePorDiscord()`).
 */
export async function vincularSessaoSupabase(
  usuario: UsuarioDiscord,
  response: NextResponse,
  origem: string,
  contaExistente?: Awaited<ReturnType<typeof garantirContaSupabasePorDiscord>>,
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
    const conta = contaExistente ?? (await garantirContaSupabasePorDiscord(usuario));
    if (!conta) return { vinculado: false };

    const service = createServiceSupabase();
    const { data: linkData, error: linkError } = await service.auth.admin.generateLink({
      type: "magiclink",
      email: conta.email,
    });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkError || !hashedToken) {
      return { vinculado: false };
    }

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
