import "server-only";
import { buscarMembroComBot, buscarMembroServidorDiscord, DiscordApiError, discordBotConfigurado, escreverCargoDiscord, renovarTokenDiscord } from "../api";
import {
  ADMIN_ROLE_IDS,
  possuiCargoDono,
  lerConfigDiscord,
  possuiCargoMod,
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
  porBot?: boolean;
  alteracaoCargo?: { cargoId: string; ativo: boolean; ator: string };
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

type CargoBanco = "jogador" | "staff" | "admin" | "dono";

/**
 * Cargo do site a partir dos cargos reais do Discord.
 * DONO → dono, ADM → admin, Mod (ou cargo em MOD_ROLE_IDS) → staff. Quem perde o cargo volta a jogador.
 * Um dono nunca é rebaixado automaticamente (evita trancar o dono fora do painel).
 */
export function cargoPelosCargosDiscord(
  atual: CargoBanco,
  cargosDiscord: readonly string[],
): CargoBanco {
  if (possuiCargoDono(cargosDiscord)) return "dono";
  if (atual === "dono") return "dono";
  if (cargosDiscord.includes(ADMIN_ROLE_IDS.ADM)) return "admin";
  if (possuiCargoMod(cargosDiscord)) return "staff";
  return "jogador";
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
const syncEmAndamento = new Map<string, Promise<SyncDiscordRolesResult>>();

export async function syncDiscordRoles(
  userId: string,
  options: SyncDiscordRolesOptions,
): Promise<SyncDiscordRolesResult> {
  // Evita sincronizações simultâneas do mesmo jogador (abas múltiplas / foco repetido / corrida de refresh_token).
  const existente = syncEmAndamento.get(userId);
  if (existente && (options.alteracaoCargo || options.source === "bot_webhook")) {
    await existente.catch(() => undefined);
    return syncDiscordRoles(userId, options);
  }
  if (existente && !options.directAccessToken) return existente;
  const promessa = executarSyncDiscordRoles(userId, options).finally(() => {
    if (syncEmAndamento.get(userId) === promessa) {
      syncEmAndamento.delete(userId);
    }
  });
  syncEmAndamento.set(userId, promessa);
  return promessa;
}

async function executarSyncDiscordRoles(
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

  // Carrega estado atual do jogador, catálogo de cargos e token OAuth (se necessário) em paralelo.
  const [
    { data: perfil, error: erroPerfil },
    { data: linksAtuais, error: erroCargos },
    { roles: catalogo },
    tokenInicialRes,
  ] = await Promise.all([
    service
      .from("profiles")
      .select("id, discord_id, cargo, last_role_sync_at, guild_membership_status, role_sync_stale")
      .eq("id", userId)
      .maybeSingle(),
    service.from("user_roles").select("discord_role_id, assigned_at").eq("user_id", userId),
    carregarCatalogoCargos(),
    options.directAccessToken || options.porBot
      ? Promise.resolve({ data: null })
      : service
          .from("discord_oauth_tokens")
          .select("discord_id, encrypted_access_token, encrypted_refresh_token, scopes, expires_at")
          .eq("user_id", userId)
          .maybeSingle(),
  ]);

  if (erroPerfil || erroCargos || !perfil) {
    const esquemaAusente = [erroPerfil, erroCargos].some((erro) =>
      erro && ["42703", "42P01", "PGRST204", "PGRST205"].includes(erro.code),
    );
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
      message: esquemaAusente
        ? "A sincronização de cargos ainda precisa ser configurada no banco. Avise a staff."
        : erroPerfil || erroCargos
          ? "Não foi possível consultar o perfil e os cargos no banco. Tente novamente."
          : "Perfil do jogador não encontrado no banco.",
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

  let memberResult: Awaited<ReturnType<typeof buscarMembroServidorDiscord>>;
  if (options.porBot) {
    if (!perfil.discord_id) throw new DiscordApiError("Este jogador não vinculou o Discord.", 400);
    const discordId = String(perfil.discord_id);
    if (options.alteracaoCargo) {
      const { error } = await service.from("profiles").update({ role_sync_stale: true }).eq("id", userId);
      if (error) throw new DiscordApiError("O Supabase não conseguiu preparar a sincronização.", 503);
      const { cargoId, ativo, ator } = options.alteracaoCargo;
      await escreverCargoDiscord(config.guildId, discordId, cargoId, ativo, ator);
    }
    memberResult = await buscarMembroComBot(config.guildId, discordId);
  } else {
    // Resolve access_token (direto do login ou do cofre cifrado com renovação automática).
    let accessToken = options.directAccessToken ?? null;
    let refreshToken: string | null = null;
    let discordId = perfil.discord_id ? String(perfil.discord_id) : null;

    if (!accessToken) {
      const tokenRow = tokenInicialRes.data;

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
    memberResult = await buscarMembroServidorDiscord(accessToken, config.guildId);

    // Se o token expirou no Discord, tenta renovar uma vez com refresh_token.
    if (memberResult.status === "token_expired" && refreshToken && discordId) {
      const renovado = await renovarTokenDiscord(config, refreshToken);
      if (renovado) {
        await salvarTokensOAuthCifrados(userId, discordId, renovado);
        memberResult = await buscarMembroServidorDiscord(renovado.accessToken, config.guildId);
      }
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

  const membro = memberResult.status === "member";
  const status = membro ? "success" : "not_member";
  const vinculo = membro ? "member" : "not_member";
  const diff = calcularDiffCargos(
    cargosAnteriores,
    membro ? memberResult.roles : [],
    new Set(catalogo.filter((r) => !r.is_separator && r.is_active).map((r) => r.discord_role_id)),
    new Set(catalogo.filter((r) => r.is_separator).map((r) => r.discord_role_id)),
  );
  const falha = async (detail: string): Promise<SyncDiscordRolesResult> => {
    await registrarFalhaPreservandoCargos(service, userId, statusAnterior, options.source, "config_error", detail);
    return {
      ok: false, status: "config_error", guildMembershipStatus: statusAnterior,
      addedRoleIds: [], removedRoleIds: [], unknownRoleIds: [],
      activeRoleIds: cargosAnteriores, syncedAt: perfil.last_role_sync_at ?? null,
      stale: true, message: "Não foi possível salvar a sincronização dos cargos no banco. Tente novamente.",
    };
  };

  if (diff.added.length || diff.removed.length) {
    const { error } = await service.from("profiles").update({ role_sync_stale: true })
      .eq("id", userId);
    if (error) return falha(`Falha ao iniciar atualização dos cargos: ${error.code}.`);
  }

  if (diff.removed.length > 0) {
    const { error } = await service.from("user_roles").delete().eq("user_id", userId)
      .in("discord_role_id", diff.removed);
    if (error) return falha(`Falha ao remover cargos: ${error.code}.`);
  }

  // Grava apenas os cargos adicionados (evita reescrever todas as linhas inalteradas a cada sync).
  if (diff.added.length > 0) {
    const linhasNovas = diff.added.map((roleId) => ({
      user_id: userId,
      discord_role_id: roleId,
      last_verified_at: agoraIso,
      assigned_at: agoraIso,
    }));
    const { error } = await service.from("user_roles")
      .upsert(linhasNovas, { onConflict: "user_id,discord_role_id" });
    if (error) return falha(`Falha ao salvar cargos: ${error.code}.`);
  }

  const detalhe = !membro ? "Jogador fora do servidor do RPG." :
    diff.added.length || diff.removed.length
      ? `+${diff.added.length} cargo(s), -${diff.removed.length} cargo(s).`
      : "Sincronização concluída sem alterações.";

  // Cargos DONO/ADM/Mod do Discord liberam o Modo Staff: o banco (is_staff) e o site leem profiles.cargo.
  const cargoAtual = (perfil.cargo ?? "jogador") as CargoBanco;
  const cargoNovo = cargoPelosCargosDiscord(cargoAtual, membro ? memberResult.roles : []);

  const { error: erroAtualizar } = await service.from("profiles").update({
    guild_membership_status: vinculo,
    last_role_sync_at: agoraIso,
    role_sync_stale: false,
    ...(cargoNovo !== cargoAtual ? { cargo: cargoNovo } : {}),
    ...(options.source === "login" ? { last_login_at: agoraIso } : {}),
  }).eq("id", userId);
  if (erroAtualizar) return falha(`Falha ao atualizar sincronização: ${erroAtualizar.code}.`);

  // Apelido no servidor, auditoria e histórico executam em paralelo.
  // Apelido fica em update separado para manter compatibilidade caso a migration 0023 não tenha rodado.
  const escritasPosSync: PromiseLike<unknown>[] = [
    service.from("role_sync_history").insert({
      user_id: userId, added_role_ids: diff.added, removed_role_ids: diff.removed,
      unknown_role_ids: diff.unknown, source: options.source, status,
      guild_membership_status: vinculo, detail: detalhe, synced_at: agoraIso,
    }),
  ];
  if (memberResult.status === "member") {
    escritasPosSync.push(
      service.from("profiles").update({ discord_nick: memberResult.nick?.slice(0, 64) ?? null })
        .eq("id", userId),
    );
  }
  if (cargoNovo !== cargoAtual) {
    escritasPosSync.push(
      service.from("audit_log").insert({
        ator_id: null,
        acao: "cargo",
        alvo_tabela: "profiles",
        alvo_id: userId,
        dados_antes: { cargo: cargoAtual },
        dados_depois: { cargo: cargoNovo, origem: "discord" },
      }),
    );
  }
  await Promise.all(escritasPosSync);

  return {
    ok: true, status, guildMembershipStatus: vinculo,
    addedRoleIds: diff.added, removedRoleIds: diff.removed, unknownRoleIds: diff.unknown,
    activeRoleIds: diff.validos, syncedAt: agoraIso, stale: false,
    message: !membro ? "Você não está atualmente no servidor do RPG no Discord."
      : diff.added.length || diff.removed.length ? detalhe : "Cargos sincronizados com o Discord.",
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
  return syncDiscordRoles(userId, { source, porBot: discordBotConfigurado() });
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
