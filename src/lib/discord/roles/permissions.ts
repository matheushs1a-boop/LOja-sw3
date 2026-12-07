import "server-only";
import { ADMIN_ROLE_IDS, possuiCargoMod, possuiEscopoLeituraCargos } from "../config";
import { lerSessaoDiscord } from "../sessao";
import { garantirContaSupabasePorDiscord, supabaseBridgeDisponivel } from "../supabase-bridge";
import type {
  AdminPolicy,
  AdminRoleTier,
  DiscordRoleCatalogItem,
  GuildMembershipStatus,
  RoleUnlockRule,
  UnlockedResourceStatus,
  UsuarioDiscord,
} from "../types";
import { createServerSupabase, createServiceSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import {
  carregarCatalogoCargos,
  carregarConfigSistemaCargos,
  carregarRegrasDesbloqueio,
  obterRotuloRecurso,
} from "./catalog";

// ============================================================================
// Funções puras reutilizáveis (testáveis e sem dependência de UI)
// ============================================================================

export function hasRole(userRoleIds: readonly string[], roleId: string): boolean {
  return userRoleIds.includes(roleId);
}

export function hasAnyRole(
  userRoleIds: readonly string[],
  requiredRoleIds: readonly string[],
): boolean {
  if (requiredRoleIds.length === 0) return false;
  const set = new Set(userRoleIds);
  return requiredRoleIds.some((id) => set.has(id));
}

export function hasAllRoles(
  userRoleIds: readonly string[],
  requiredRoleIds: readonly string[],
): boolean {
  if (requiredRoleIds.length === 0) return false;
  const set = new Set(userRoleIds);
  return requiredRoleIds.every((id) => set.has(id));
}

export function getRolesByCategory(
  roles: readonly DiscordRoleCatalogItem[],
  category: string,
): DiscordRoleCatalogItem[] {
  const alvo = category.trim().toLowerCase();
  return roles.filter(
    (r) =>
      !r.is_separator &&
      (r.category.toLowerCase() === alvo || r.functional_category.toLowerCase() === alvo),
  );
}

/**
 * Política administrativa explícita e diferenciada entre DONO, ADM e Mod.
 * Nunca concede privilégios irrestritos automaticamente.
 */
export function getAdminPolicy(
  userRoleIds: readonly string[],
  dbCargo?: string | null,
): AdminPolicy {
  let tier: AdminRoleTier = "none";

  if (hasRole(userRoleIds, ADMIN_ROLE_IDS.DONO) || dbCargo === "dono") {
    tier = "dono";
  } else if (hasRole(userRoleIds, ADMIN_ROLE_IDS.ADM) || dbCargo === "admin") {
    tier = "adm";
  } else if (possuiCargoMod(userRoleIds) || dbCargo === "staff") {
    tier = "mod";
  }

  return {
    tier,
    isStaff: tier !== "none",
    canViewRolesAdmin: tier === "dono" || tier === "adm" || tier === "mod",
    canViewPlayerRoles: tier === "dono" || tier === "adm" || tier === "mod",
    canViewSyncHistory: tier === "dono" || tier === "adm" || tier === "mod",
    canManageRoleMappings: tier === "dono" || tier === "adm" || tier === "mod",
    canTriggerOtherUserSync: tier === "dono" || tier === "adm" || tier === "mod",
    canManageSystemConfig: tier === "dono",
    canModerateContent: tier === "dono" || tier === "adm" || tier === "mod",
  };
}

/**
 * Avalia deterministicamente todos os recursos desbloqueados/bloqueados a partir de:
 * - IDs reais de cargos possuídos pelo jogador (confirmados via API do Discord),
 * - Regras ativas em `role_unlocks` (separadores são sempre ignorados),
 * - Política de frescor da sincronização (`requireFreshSync` / `syncStale`).
 */
export function avaliarDesbloqueios(
  userRoleIds: readonly string[],
  rules: readonly RoleUnlockRule[],
  catalogMap: ReadonlyMap<string, DiscordRoleCatalogItem>,
  opcoes?: {
    syncStale?: boolean;
    guildMembershipStatus?: GuildMembershipStatus;
    requireFreshSync?: boolean;
  },
): UnlockedResourceStatus[] {
  const roleSet = new Set(userRoleIds);
  const bloqueadoPorSync = opcoes?.guildMembershipStatus === "not_member" ||
    (Boolean(opcoes?.requireFreshSync) && (Boolean(opcoes?.syncStale) ||
      (opcoes?.guildMembershipStatus !== undefined && opcoes.guildMembershipStatus !== "member")));

  // Agrupa regras ativas por (resource_type, resource_id) e por requirement_group
  const porRecurso = new Map<
    string,
    {
      resource_type: string;
      resource_id: string;
      grupos: Map<string, RoleUnlockRule[]>;
    }
  >();

  for (const rule of rules) {
    if (!rule.is_active) continue;
    const cat = catalogMap.get(rule.discord_role_id);
    if (!cat?.is_active || cat.is_separator) continue;

    const chave = `${rule.resource_type}::${rule.resource_id}`;
    let entry = porRecurso.get(chave);
    if (!entry) {
      entry = {
        resource_type: rule.resource_type,
        resource_id: rule.resource_id,
        grupos: new Map(),
      };
      porRecurso.set(chave, entry);
    }
    const grupo = entry.grupos.get(rule.requirement_group) ?? [];
    grupo.push(rule);
    entry.grupos.set(rule.requirement_group, grupo);
  }

  const resultados: UnlockedResourceStatus[] = [];

  for (const { resource_type, resource_id, grupos } of porRecurso.values()) {
    let desbloqueadoPorCargo = false;
    const matchedMap = new Map<string, { discord_role_id: string; display_name: string; name: string }>();
    const requiredMap = new Map<string, { discord_role_id: string; display_name: string; name: string }>();
    const permsSet = new Set<string>();
    let modoPrincipal: "any" | "all" = "any";

    for (const regrasGrupo of grupos.values()) {
      const modo: "any" | "all" = regrasGrupo.some((r) => r.requirement_mode === "all")
        ? "all"
        : "any";
      if (modo === "all") modoPrincipal = "all";

      const idsGrupo = regrasGrupo.map((r) => r.discord_role_id);
      const grupoAtendido =
        modo === "all"
          ? hasAllRoles(userRoleIds, idsGrupo)
          : hasAnyRole(userRoleIds, idsGrupo);

      for (const r of regrasGrupo) {
        const cat = catalogMap.get(r.discord_role_id);
        const info = {
          discord_role_id: r.discord_role_id,
          display_name: cat?.display_name ?? r.discord_role_id,
          name: cat?.name ?? r.discord_role_id,
        };
        requiredMap.set(r.discord_role_id, info);
        if (grupoAtendido && roleSet.has(r.discord_role_id)) {
          matchedMap.set(r.discord_role_id, info);
          permsSet.add(r.permission_type);
        }
      }

      if (grupoAtendido) {
        desbloqueadoPorCargo = true;
      }
    }

    const unlocked = desbloqueadoPorCargo && !bloqueadoPorSync;
    let blockedReason: string | null = null;
    if (!unlocked) {
      if (opcoes?.guildMembershipStatus === "not_member") {
        blockedReason = "Você não está atualmente no servidor do Discord do RPG.";
      } else if (bloqueadoPorSync) {
        blockedReason =
          "Não foi possível validar seus cargos agora (sincronização desatualizada). Sincronize com o Discord para liberar.";
      } else {
        const nomes = Array.from(requiredMap.values())
          .map((r) => r.display_name)
          .join(modoPrincipal === "all" ? " + " : " ou ");
        blockedReason = `Requer cargo no Discord: ${nomes}.`;
      }
    }

    resultados.push({
      resource_type,
      resource_id,
      label: obterRotuloRecurso(resource_type, resource_id),
      unlocked,
      blockedReason,
      matchedRoles: Array.from(matchedMap.values()),
      requiredRoles: Array.from(requiredMap.values()),
      requirementMode: modoPrincipal,
      permissionTypes: Array.from(permsSet),
    });
  }

  return resultados;
}

// ============================================================================
// Camada server-side conectada ao banco (validação definitiva no backend)
// ============================================================================

export interface ContextoUsuarioAutenticado {
  userId: string;
  discordId: string | null;
  discordUser: UsuarioDiscord | null;
  dbCargo: string | null;
  scopes: string | null;
  needsReauth: boolean;
}

/**
 * Identifica o usuário autenticado no backend (sessão Discord OAuth2 e/ou Supabase Auth)
 * e resolve seu `profiles.id` definitivo no banco.
 */
export async function resolverUsuarioAutenticadoServidor(): Promise<ContextoUsuarioAutenticado | null> {
  const sessaoDiscord = await lerSessaoDiscord();

  let supabaseUserId: string | null = null;
  if (supabaseConfigurado()) {
    try {
      const supabase = await createServerSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      supabaseUserId = user?.id ?? null;
    } catch {
      supabaseUserId = null;
    }
  }

  if (!sessaoDiscord && !supabaseUserId) {
    return null;
  }

  let userId = supabaseUserId;
  let discordId = sessaoDiscord?.user.id ?? null;
  let dbCargo: string | null = null;
  let scopes = sessaoDiscord?.scopes ?? null;

  if (supabaseBridgeDisponivel()) {
    const service = createServiceSupabase();

    if (sessaoDiscord) {
      const { data: vinculo, error } = await service.from("profiles").select("id")
        .eq("discord_id", sessaoDiscord.user.id).maybeSingle();
      userId = error ? null : vinculo?.id ??
        (await garantirContaSupabasePorDiscord(sessaoDiscord.user))?.userId ?? null;
    }

    if (userId) {
      const [{ data: perfil }, { data: tokenRow }] = await Promise.all([
        service
          .from("profiles")
          .select("id, discord_id, cargo")
          .eq("id", userId)
          .maybeSingle(),
        service
          .from("discord_oauth_tokens")
          .select("scopes")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);
      if (perfil) {
        discordId = discordId ?? (perfil.discord_id ? String(perfil.discord_id) : null);
        dbCargo = perfil.cargo ? String(perfil.cargo) : null;
      }
      if (tokenRow?.scopes) {
        scopes = String(tokenRow.scopes);
      }
    }
  }

  if (!userId && discordId) {
    userId = `discord:${discordId}`;
  }
  if (!userId) return null;

  return {
    userId,
    discordId,
    discordUser: sessaoDiscord?.user ?? null,
    dbCargo,
    scopes,
    needsReauth: !possuiEscopoLeituraCargos(scopes),
  };
}

export interface UserRolesSnapshot {
  userId: string;
  roleIds: string[];
  roles: DiscordRoleCatalogItem[];
  guildMembershipStatus: GuildMembershipStatus;
  lastRoleSyncAt: string | null;
  roleSyncStale: boolean;
  dbCargo: string | null;
  ajustesLocais?: AjusteCapacidade[];
}

export type AjusteCapacidade = { tipo: "cargo" | "ficha" | "titulo" | "kekkei"; alvo: string; ativo: boolean };

const categoriasEditaveis = new Set([
  "patente", "cla", "vila", "raca", "afiliacao", "especialidade", "elemento",
  "tecnica_especial", "dojutsu", "jinchuuriki", "sennin", "kage", "limit_break",
  "reencarnacao", "conquista", "beneficio", "hp_chakra", "kekkei_genkai", "transformacao",
]);

export function cargoEditavelNaLoja(cargo: DiscordRoleCatalogItem): boolean {
  return cargo.is_active && !cargo.is_separator && categoriasEditaveis.has(cargo.functional_category)
    && !Object.values(ADMIN_ROLE_IDS).some((id) => id === cargo.discord_role_id)
    && !possuiCargoMod([cargo.discord_role_id]);
}

export function cargosPersonagem(snapshot: UserRolesSnapshot): DiscordRoleCatalogItem[] {
  if (snapshot.guildMembershipStatus === "member") return snapshot.roles;
  const ids = new Set(snapshot.ajustesLocais?.filter((a) => a.tipo === "cargo" && a.ativo).map((a) => a.alvo));
  return snapshot.roles.filter((cargo) => ids.has(cargo.discord_role_id) && cargoEditavelNaLoja(cargo));
}

/**
 * Busca no banco os cargos reais verificados de um jogador (`user_roles` + `discord_roles`).
 */
export async function getUserRoles(userId: string): Promise<UserRolesSnapshot> {
  const { roles: catalogo } = await carregarCatalogoCargos();
  const catalogMap = new Map(catalogo.map((r) => [r.discord_role_id, r]));

  if (
    !userId ||
    userId.startsWith("discord:") ||
    !supabaseBridgeDisponivel()
  ) {
    return {
      userId,
      roleIds: [],
      roles: [],
      guildMembershipStatus: "unknown",
      lastRoleSyncAt: null,
      roleSyncStale: true,
      dbCargo: null,
    };
  }

  try {
    const service = createServiceSupabase();
    const [{ data: perfil, error: erroPerfil }, { data: links, error: erroCargos }, ajustes] = await Promise.all([
      service
        .from("profiles")
        .select("cargo, last_role_sync_at, guild_membership_status, role_sync_stale")
        .eq("id", userId)
        .maybeSingle(),
      service
        .from("user_roles")
        .select("discord_role_id, assigned_at")
        .eq("user_id", userId),
      service.from("ajustes_capacidades_jogador").select("tipo, alvo, ativo").eq("jogador_id", userId),
    ]);

    if (erroPerfil || erroCargos || !perfil) throw new Error("Falha ao consultar o perfil e seus cargos.");

    const cargosDiscord: DiscordRoleCatalogItem[] = (links ?? [])
      .flatMap((link) => {
        const role = catalogMap.get(String(link.discord_role_id));
        return role?.is_active && !role.is_separator
          ? [{ ...role, assignedAt: String(link.assigned_at) }]
          : [];
      })
      .sort((a, b) => a.source_order - b.source_order);
    const roleIds = cargosDiscord.map((role) => role.discord_role_id);
    const ajustesLocais = (ajustes.data ?? []) as AjusteCapacidade[];
    const cargosEfetivos = new Map(cargosDiscord.map((cargo) => [cargo.discord_role_id, cargo]));
    for (const ajuste of ajustesLocais) {
      if (ajuste.tipo !== "cargo") continue;
      const cargo = catalogMap.get(ajuste.alvo);
      if (!cargo || !cargoEditavelNaLoja(cargo)) continue;
      if (ajuste.ativo) cargosEfetivos.set(ajuste.alvo, cargosEfetivos.get(ajuste.alvo) ?? cargo);
      else cargosEfetivos.delete(ajuste.alvo);
    }
    const roles = [...cargosEfetivos.values()].sort((a, b) => a.source_order - b.source_order);

    const statusBruto = perfil?.guild_membership_status;
    const guildMembershipStatus: GuildMembershipStatus =
      statusBruto === "member" ||
      statusBruto === "not_member" ||
      statusBruto === "sync_error"
        ? statusBruto
        : "unknown";

    return {
      userId,
      roleIds,
      roles,
      guildMembershipStatus,
      lastRoleSyncAt: perfil?.last_role_sync_at ? String(perfil.last_role_sync_at) : null,
      roleSyncStale: Boolean(perfil?.role_sync_stale || ajustes.error),
      dbCargo: perfil?.cargo ? String(perfil.cargo) : null,
      ajustesLocais,
    };
  } catch {
    return {
      userId,
      roleIds: [],
      roles: [],
      guildMembershipStatus: "unknown",
      lastRoleSyncAt: null,
      roleSyncStale: true,
      dbCargo: null,
    };
  }
}

export async function getUnlockedResources(
  userId: string,
  opcoes?: { requireFreshSync?: boolean },
): Promise<{
  snapshot: UserRolesSnapshot;
  resources: UnlockedResourceStatus[];
  adminPolicy: AdminPolicy;
}> {
  const [snapshot, { roles: catalogo, fromDatabase }, rules, config] = await Promise.all([
    getUserRoles(userId),
    carregarCatalogoCargos(),
    carregarRegrasDesbloqueio(true, !opcoes?.requireFreshSync),
    opcoes?.requireFreshSync ? carregarConfigSistemaCargos() : null,
  ]);

  const catalogMap = new Map(catalogo.map((r) => [r.discord_role_id, r]));
  const lastSync = Date.parse(snapshot.lastRoleSyncAt ?? "");
  const syncStale = snapshot.roleSyncStale || Boolean(config &&
    (!Number.isFinite(lastSync) || Date.now() - lastSync >= config.sync_ttl_seconds * 1000));
  const confiavel = !opcoes?.requireFreshSync || fromDatabase;
  const contexto = { syncStale, guildMembershipStatus: snapshot.guildMembershipStatus, requireFreshSync: opcoes?.requireFreshSync };
  const ajustesFichas = new Map(snapshot.ajustesLocais?.filter((a) => a.tipo === "ficha").map((a) => [a.alvo, a.ativo]));
  const recursosRpg = avaliarDesbloqueios(
    confiavel ? snapshot.roles.map((cargo) => cargo.discord_role_id) : [],
    rules.filter((regra) => regra.resource_type !== "admin"), catalogMap, contexto,
  );
  const resources = [
    ...recursosRpg.map((recurso) => {
      const ajuste = recurso.resource_type === "ficha" ? ajustesFichas.get(recurso.resource_id) : undefined;
      if (ajuste === false) return { ...recurso, unlocked: false, blockedReason: "Ficha bloqueada pela administração da loja." };
      if (ajuste === true && confiavel && !syncStale && snapshot.guildMembershipStatus === "member") {
        return { ...recurso, unlocked: true, blockedReason: null };
      }
      return recurso;
    }),
    ...avaliarDesbloqueios(confiavel ? snapshot.roleIds : [], rules.filter((regra) => regra.resource_type === "admin"), catalogMap, contexto),
  ];

  const adminPolicy = getAdminPolicy(snapshot.roleIds, snapshot.dbCargo);

  return { snapshot: { ...snapshot, roleSyncStale: syncStale }, resources, adminPolicy };
}

/**
 * Validação definitiva no backend para acesso a qualquer recurso/ficha protegido por cargo.
 */
export async function canAccessResource(
  userId: string,
  resourceId: string,
  opcoes?: { requireFreshSync?: boolean; resourceType?: string },
): Promise<{
  allowed: boolean;
  reason: string | null;
  resource: UnlockedResourceStatus | null;
  syncStale: boolean;
}> {
  const { snapshot, resources } = await getUnlockedResources(userId, {
    requireFreshSync: opcoes?.requireFreshSync ?? true,
  });

  const alvo = resources.find((r) => r.resource_id === resourceId &&
    (!opcoes?.resourceType || r.resource_type === opcoes.resourceType)) ?? null;
  if (!alvo) {
    return {
      allowed: false,
      reason: "Recurso sem regra de desbloqueio cadastrada ou inativo.",
      resource: null,
      syncStale: snapshot.roleSyncStale,
    };
  }

  return {
    allowed: alvo.unlocked,
    reason: alvo.blockedReason,
    resource: alvo,
    syncStale: snapshot.roleSyncStale,
  };
}

export async function verificarPermissaoAdminServidor(): Promise<{
  autorizado: boolean;
  contexto: ContextoUsuarioAutenticado | null;
  policy: AdminPolicy;
  syncStale: boolean;
}> {
  const contexto = await resolverUsuarioAutenticadoServidor();
  if (!contexto) {
    return {
      autorizado: false,
      contexto: null,
      policy: getAdminPolicy([], null),
      syncStale: false,
    };
  }

  const snapshot = await getUserRoles(contexto.userId);
  const policy = getAdminPolicy(snapshot.roleIds, snapshot.dbCargo ?? contexto.dbCargo);

  return {
    autorizado: policy.isStaff,
    contexto,
    policy,
    syncStale: snapshot.roleSyncStale,
  };
}

export { carregarConfigSistemaCargos };
