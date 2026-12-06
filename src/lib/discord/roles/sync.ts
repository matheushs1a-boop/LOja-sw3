import "server-only";
import { buscarMembroServidorDiscord, renovarTokenDiscord } from "../api";
import {
  lerConfigDiscord,
  possuiEscopoLeituraCargos,
  SYNC_COOLDOWN_MANUAL_SEG,
} from "../config";
import { cifrarSegredoBackend, decifrarSegredoBackend } from "../sessao";
import { supabaseBridgeDisponivel } from "../supabase-bridge";
import type {
  DiscordTokenBundle,
  GuildMembershipStatus,
  RoleSyncSource,
  RoleSyncStatus,
} from "../types";
import { createServiceSupabase } from "@/lib/supabase/server";
import { carregarCatalogoCargos, carregarConfigSistemaCargos } from "./catalog";

export interface SyncDiscordRolesOptions {
  source: RoleSyncSource;
  /** Access token recém-obtido no callback de login (evita leitura redundante do cofre). */
  directAccessToken?: string;
  /** Ignora cooldown de segurança (usado no login ou por staff). */
  force?: boolean;
}

export interface SyncDiscordRolesResult {
  ok: boolean;
  status: RoleSyncStatus;
  guildMembershipStatus: GuildMembershipStatus;
  addedRoleIds: string[];
  removedRoleIds: string[];
  unknownRoleIds: string[];
  activeRoleIds: string[];
  syncedAt: string | null;
  stale: boolean;
  needsReauth?: boolean;
  retryAfterSec?: number;
  message: string;
}

export function precisaSincronizar(
  lastSyncAt: string | null | undefined,
  ttlSeconds: number,
): boolean {
  if (!lastSyncAt) return true;
  const ms = new Date(lastSyncAt).getTime();
  if (Number.isNaN(ms)) return true;
  return Date.now() - ms >= ttlSeconds * 1000;
}

/**
 * Armazena access_token e refresh_token exclusivamente no backend, cifrados com AES-256-GCM.
 * Nunca exposto ao navegador nem a tabelas públicas.
 */
export async function salvarTokensOAuthCifrados(
  userId: string,
  discordId: string,
  bundle: DiscordTokenBundle,
): Promise<boolean> {
  const config = lerConfigDiscord();
  if (!config || !supabaseBridgeDisponivel()) return false;

  try {
    const [encAccess, encRefresh] = await Promise.all([
      cifrarSegredoBackend(bundle.accessToken, config.sessionSecret, "sw3:oauth-access:v1"),
      bundle.refreshToken
        ? cifrarSegredoBackend(bundle.refreshToken, config.sessionSecret, "sw3:oauth-refresh:v1")
        : Promise.resolve(null),
    ]);

    const expiresAt = new Date(Date.now() + bundle.expiresIn * 1000).toISOString();
    const service = createServiceSupabase();

    const { error } = await service.from("discord_oauth_tokens").upsert(
      {
        user_id: userId,
        discord_id: discordId,
        encrypted_access_token: encAccess,
        encrypted_refresh_token: encRefresh,
        scopes: bundle.scope,
        expires_at: expiresAt,
      },
      { onConflict: "user_id" },
    );

    return !error;
  } catch {
    return false;
  }
}

/**
 * Computa diff exato entre os cargos anteriores do jogador e os novos cargos vindos do Discord,
 * separando cargos conhecidos (não-separadores) de cargos desconhecidos (novos no servidor).
 */
export function calcularDiffCargos(
  anteriores: readonly string[],
  recebidosDiscord: readonly string[],
  catalogoValidoIds: ReadonlySet<string>,
  separadoresIds: ReadonlySet<string>,
): {
  validos: string[];
  added: string[];
  removed: string[];
  unknown: string[];
} {
  const recebidosUnicos = Array.from(new Set(recebidosDiscord));
  const validos: string[] = [];
  const unknown: string[] = [];

  for (const id of recebidosUnicos) {
    if (separadoresIds.has(id)) continue;
    if (catalogoValidoIds.has(id)) {
      validos.push(id);
    } else {
      unknown.push(id);
    }
  }

  const prevSet = new Set(anteriores);
  const nextSet = new Set(validos);

  const added = validos.filter((id) => !prevSet.has(id));
  const removed = anteriores.filter((id) => !nextSet.has(id));

  return { validos, added, removed, unknown };
}

/**
 * Motor principal de sincronização de cargos do Discord para um jogador.
 *
 * Garantias:
 * - Discord é sempre a fonte oficial dos cargos;
 * - Renova token expirado automaticamente quando há refresh_token;
 * - Em falha temporária / rate limit / token expirado: PRESERVA últimos cargos conhecidos e sinaliza `stale: true`;
 * - Quando o jogador sai do servidor (`not_member`): remove apenas os cargos ativos (`user_roles`) sem apagar fichas, inventário ou saldo;
 * - Registra toda sincronização em `role_sync_history` sem jamais gravar tokens ou segredos.
 */
export async function syncDiscordRoles(
  userId: string,
  options: SyncDiscordRolesOptions,
): Promise<SyncDiscordRolesResult> {
  const config = lerConfigDiscord();
  if (!config || !config.guildId) {
    return {
      ok: false,
      status: "config_error",
      guildMembershipStatus: "unknown",
      addedRoleIds: [],
      removedRoleIds: [],
      unknownRoleIds: [],
      activeRoleIds: [],
      syncedAt: null,
      stale: true,
      message: "DISCORD_GUILD_ID ou credenciais OAuth2 não configuradas no servidor.",
    };
  }

  if (!supabaseBridgeDisponivel() || userId.startsWith("discord:")) {
    return {
      ok: false,
      status: "config_error",
      guildMembershipStatus: "unknown",
      addedRoleIds: [],
      removedRoleIds: [],
      unknownRoleIds: [],
      activeRoleIds: [],
      syncedAt: null,
      stale: true,
      message: "Configure SUPABASE_SERVICE_ROLE_KEY na Cloudflare Workers para sincronizar cargos no banco.",
    };
  }

  const service = createServiceSupabase();

  // Carrega estado atual do jogador e catálogo de cargos em paralelo.
  const [{ data: perfil }, { data: linksAtuais }, { roles: catalogo }] = await Promise.all([
    service
      .from("profiles")
      .select("id, discord_id, last_role_sync_at, guild_membership_status, role_sync_stale")
      .eq("id", userId)
      .maybeSingle(),
    service.from("user_roles").select("discord_role_id").eq("user_id", userId),
    carregarCatalogoCargos(),
  ]);

  if (!perfil) {
    return {
      ok: false,
      status: "config_error",
      guildMembershipStatus: "unknown",
      addedRoleIds: [],
      removedRoleIds: [],
      unknownRoleIds: [],
      activeRoleIds: [],
      syncedAt: null,
      stale: true,
      message: "Perfil do jogador não encontrado no banco.",
    };
  }

  const cargosAnteriores = (linksAtuais ?? []).map((r) => String(r.discord_role_id));
  const statusAnterior = (perfil.guild_membership_status ?? "unknown") as GuildMembershipStatus;

  // Respeita cooldown em cliques manuais repetidos para proteger o rate limit do Discord.
  if (
    options.source === "manual" &&
    !options.force &&
    perfil.last_role_sync_at &&
    !perfil.role_sync_stale
  ) {
    const decorridoSeg = Math.floor(
      (Date.now() - new Date(perfil.last_role_sync_at).getTime()) / 1000,
    );
    if (decorridoSeg >= 0 && decorridoSeg < SYNC_COOLDOWN_MANUAL_SEG) {
      const restante = SYNC_COOLDOWN_MANUAL_SEG - decorridoSeg;
      return {
        ok: true,
        status: "success",
        guildMembershipStatus: statusAnterior,
        addedRoleIds: [],
        removedRoleIds: [],
        unknownRoleIds: [],
        activeRoleIds: cargosAnteriores,
        syncedAt: String(perfil.last_role_sync_at),
        stale: false,
        retryAfterSec: restante,
        message: `Cargos já atualizados há ${decorridoSeg}s. Aguarde ${restante}s para sincronizar novamente.`,
      };
    }
  }

  // Resolve access_token (direto do login ou do cofre cifrado com renovação automática).
  let accessToken = options.directAccessToken ?? null;
  let refreshToken: string | null = null;
  let discordId = perfil.discord_id ? String(perfil.discord_id) : null;

  if (!accessToken) {
    const { data: tokenRow } = await service
      .from("discord_oauth_tokens")
      .select("discord_id, encrypted_access_token, encrypted_refresh_token, scopes, expires_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (!tokenRow || !possuiEscopoLeituraCargos(tokenRow.scopes)) {
      await registrarFalhaPreservandoCargos(
        service,
        userId,
        statusAnterior,
        options.source,
        "token_expired",
        "Autorização guilds.members.read ausente; jogador precisa reautorizar.",
      );
      return {
        ok: false,
        status: "token_expired",
        guildMembershipStatus: statusAnterior,
        addedRoleIds: [],
        removedRoleIds: [],
        unknownRoleIds: [],
        activeRoleIds: cargosAnteriores,
        syncedAt: perfil.last_role_sync_at ? String(perfil.last_role_sync_at) : null,
        stale: true,
        needsReauth: true,
        message: "Autorize novamente o Discord para permitir a leitura dos seus cargos no servidor.",
      };
    }

    discordId = discordId ?? String(tokenRow.discord_id);
    const [decAccess, decRefresh] = await Promise.all([
      decifrarSegredoBackend(tokenRow.encrypted_access_token, config.sessionSecret, "sw3:oauth-access:v1"),
      tokenRow.encrypted_refresh_token
        ? decifrarSegredoBackend(tokenRow.encrypted_refresh_token, config.sessionSecret, "sw3:oauth-refresh:v1")
        : Promise.resolve(null),
    ]);

    accessToken = decAccess;
    refreshToken = decRefresh;

    const expMs = new Date(tokenRow.expires_at).getTime();
    const quaseExpirado = Number.isNaN(expMs) || expMs - Date.now() < 60_000;

    if ((!accessToken || quaseExpirado) && refreshToken && discordId) {
      const renovado = await renovarTokenDiscord(config, refreshToken);
      if (renovado) {
        accessToken = renovado.accessToken;
        refreshToken = renovado.refreshToken;
        await salvarTokensOAuthCifrados(userId, discordId, renovado);
      }
    }
  }

  if (!accessToken) {
    await registrarFalhaPreservandoCargos(
      service,
      userId,
      statusAnterior,
      options.source,
      "token_expired",
      "Token OAuth2 expirado ou indisponível no cofre.",
    );
    return {
      ok: false,
      status: "token_expired",
      guildMembershipStatus: statusAnterior,
      addedRoleIds: [],
      removedRoleIds: [],
      unknownRoleIds: [],
      activeRoleIds: cargosAnteriores,
      syncedAt: perfil.last_role_sync_at ? String(perfil.last_role_sync_at) : null,
      stale: true,
      needsReauth: true,
      message: "Sua autorização com o Discord expirou. Entre novamente para renovar.",
    };
  }

  // Consulta oficial: GET /users/@me/guilds/{guild_id}/member
  let memberResult = await buscarMembroServidorDiscord(accessToken, config.guildId);

  // Se o token expirou no Discord, tenta renovar uma vez com refresh_token.
  if (memberResult.status === "token_expired" && refreshToken && discordId) {
    const renovado = await renovarTokenDiscord(config, refreshToken);
    if (renovado) {
      await salvarTokensOAuthCifrados(userId, discordId, renovado);
      memberResult = await buscarMembroServidorDiscord(renovado.accessToken, config.guildId);
    }
  }

  const agoraIso = new Date().toISOString();

  // Caso 1: Falha temporária, rate limit ou token expirado → PRESERVA cargos antigos e marca stale.
  if (
    memberResult.status === "discord_error" ||
    memberResult.status === "rate_limited" ||
    memberResult.status === "token_expired"
  ) {
    const detalhe =
      memberResult.status === "rate_limited"
        ? `Rate limit do Discord (${memberResult.retryAfterSec}s).`
        : memberResult.detail;

    await registrarFalhaPreservandoCargos(
      service,
      userId,
      statusAnterior,
      options.source,
      memberResult.status,
      detalhe,
    );

    return {
      ok: false,
      status: memberResult.status,
      guildMembershipStatus: statusAnterior === "unknown" ? "sync_error" : statusAnterior,
      addedRoleIds: [],
      removedRoleIds: [],
      unknownRoleIds: [],
      activeRoleIds: cargosAnteriores,
      syncedAt: perfil.last_role_sync_at ? String(perfil.last_role_sync_at) : null,
      stale: true,
      needsReauth: memberResult.status === "token_expired",
      retryAfterSec:
        memberResult.status === "rate_limited" ? memberResult.retryAfterSec : undefined,
      message:
        memberResult.status === "token_expired"
          ? "Autorização expirada. Clique em reautorizar com o Discord."
          : memberResult.status === "rate_limited"
            ? `Discord limitou requisições temporariamente. Tente novamente em ${memberResult.retryAfterSec}s.`
            : "Falha temporária ao consultar o Discord. Seus últimos cargos conhecidos foram preservados.",
    };
  }

  // Caso 2: Jogador saiu do servidor (404) → remove cargos ativos sem apagar fichas/inventário/progresso.
  if (memberResult.status === "not_member") {
    if (cargosAnteriores.length > 0) {
      await service.from("user_roles").delete().eq("user_id", userId);
    }

    await Promise.all([
      service
        .from("profiles")
        .update({
          guild_membership_status: "not_member",
          last_role_sync_at: agoraIso,
          role_sync_stale: false,
          ...(options.source === "login" ? { last_login_at: agoraIso } : {}),
        })
        .eq("id", userId),
      service.from("role_sync_history").insert({
        user_id: userId,
        added_role_ids: [],
        removed_role_ids: cargosAnteriores,
        unknown_role_ids: [],
        source: options.source,
        status: "not_member",
        guild_membership_status: "not_member",
        detail: "Jogador não encontrado no servidor do RPG. Cargos removidos preservando progresso.",
        synced_at: agoraIso,
      }),
    ]);

    return {
      ok: true,
      status: "not_member",
      guildMembershipStatus: "not_member",
      addedRoleIds: [],
      removedRoleIds: cargosAnteriores,
      unknownRoleIds: [],
      activeRoleIds: [],
      syncedAt: agoraIso,
      stale: false,
      message: "Você não está atualmente no servidor do RPG no Discord.",
    };
  }

  // Caso 3: Membro ativo (200) → aplica diff em user_roles e registra histórico.
  const catalogoValidoIds = new Set(
    catalogo.filter((r) => !r.is_separator && r.is_active).map((r) => r.discord_role_id),
  );
  const separadoresIds = new Set(
    catalogo.filter((r) => r.is_separator).map((r) => r.discord_role_id),
  );

  const diff = calcularDiffCargos(
    cargosAnteriores,
    memberResult.roles,
    catalogoValidoIds,
    separadoresIds,
  );

  if (diff.removed.length > 0) {
    await service
      .from("user_roles")
      .delete()
      .eq("user_id", userId)
      .in("discord_role_id", diff.removed);
  }

  if (diff.validos.length > 0) {
    const novos = new Set(diff.added);
    const linhas = diff.validos.map((roleId) => ({
      user_id: userId,
      discord_role_id: roleId,
      last_verified_at: agoraIso,
      ...(novos.has(roleId) ? { assigned_at: agoraIso } : {}),
    }));
    await service
      .from("user_roles")
      .upsert(linhas, { onConflict: "user_id,discord_role_id" });
  }

  await Promise.all([
    service
      .from("profiles")
      .update({
        guild_membership_status: "member",
        last_role_sync_at: agoraIso,
        role_sync_stale: false,
        ...(options.source === "login" ? { last_login_at: agoraIso } : {}),
      })
      .eq("id", userId),
    service.from("role_sync_history").insert({
      user_id: userId,
      added_role_ids: diff.added,
      removed_role_ids: diff.removed,
      unknown_role_ids: diff.unknown,
      source: options.source,
      status: "success",
      guild_membership_status: "member",
      detail:
        diff.added.length === 0 && diff.removed.length === 0
          ? "Sincronização concluída sem alterações."
          : `+${diff.added.length} cargo(s), -${diff.removed.length} cargo(s).`,
      synced_at: agoraIso,
    }),
  ]);

  return {
    ok: true,
    status: "success",
    guildMembershipStatus: "member",
    addedRoleIds: diff.added,
    removedRoleIds: diff.removed,
    unknownRoleIds: diff.unknown,
    activeRoleIds: diff.validos,
    syncedAt: agoraIso,
    stale: false,
    message:
      diff.added.length === 0 && diff.removed.length === 0
        ? "Cargos sincronizados com o Discord."
        : `Sincronizado: +${diff.added.length} recebido(s), -${diff.removed.length} removido(s).`,
  };
}

/**
 * Sincronização condicional inteligente: só consulta o Discord se o TTL expirou ou se `stale` está ativo.
 */
export async function sincronizarSeDesatualizado(
  userId: string,
  lastRoleSyncAt: string | null,
  roleSyncStale: boolean,
  source: RoleSyncSource,
): Promise<SyncDiscordRolesResult | null> {
  const cfg = await carregarConfigSistemaCargos();
  if (!roleSyncStale && !precisaSincronizar(lastRoleSyncAt, cfg.sync_ttl_seconds)) {
    return null;
  }
  return syncDiscordRoles(userId, { source });
}

async function registrarFalhaPreservandoCargos(
  service: ReturnType<typeof createServiceSupabase>,
  userId: string,
  statusAnterior: GuildMembershipStatus,
  source: RoleSyncSource,
  statusFalha: RoleSyncStatus,
  detail: string,
): Promise<void> {
  const novoStatus: GuildMembershipStatus =
    statusAnterior === "unknown" ? "sync_error" : statusAnterior;

  await Promise.allSettled([
    service
      .from("profiles")
      .update({
        role_sync_stale: true,
        guild_membership_status: novoStatus,
      })
      .eq("id", userId),
    service.from("role_sync_history").insert({
      user_id: userId,
      added_role_ids: [],
      removed_role_ids: [],
      unknown_role_ids: [],
      source,
      status: statusFalha,
      guild_membership_status: novoStatus,
      detail: detail.slice(0, 300),
    }),
  ]);
}
