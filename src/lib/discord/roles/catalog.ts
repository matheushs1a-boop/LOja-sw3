import "server-only";
import { interpretarCargoDeVitais } from "./vitais";
import catalogoJson from "@/data/discord-roles.json";
import { createServiceSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import type {
  CharacterRpgTraits,
  DiscordRoleCatalogItem,
  DiscordRoleMetadata,
  HpChakraConflictPolicy,
  HpChakraResolved,
  RoleSystemConfig,
  RoleUnlockRule,
} from "../types";

export const ROLE_SYSTEM_CONFIG_PADRAO: RoleSystemConfig = {
  hp_chakra_conflict_policy: "highest",
  dojutsu_cascade_lower_stages: false,
  sync_ttl_seconds: 300,
};

const CACHE_TTL_MS = 60_000;
let cacheCatalogo: { valor: { roles: DiscordRoleCatalogItem[]; fromDatabase: boolean }; expiraEm: number } | null = null;
let cacheConfig: { valor: RoleSystemConfig; expiraEm: number } | null = null;
const cacheRegras = new Map<string, { valor: RoleUnlockRule[]; expiraEm: number }>();

/** Invalida o cache em memória quando a staff altera mapeamentos ou políticas. */
export function invalidarCacheCargos(): void {
  cacheCatalogo = null;
  cacheConfig = null;
  cacheRegras.clear();
}

const CATALOGO_LOCAL: DiscordRoleCatalogItem[] = (
  catalogoJson as Array<Record<string, unknown>>
).map((row) => ({
  discord_role_id: String(row.discord_role_id),
  guild_id: typeof row.guild_id === "string" ? row.guild_id : "default",
  name: String(row.name),
  display_name: String(row.display_name),
  category: String(row.category),
  functional_category: String(row.functional_category ?? "nao_classificado"),
  is_separator: Boolean(row.is_separator),
  is_active: row.is_active !== false,
  source_order: Number(row.source_order ?? 0),
  metadata:
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as DiscordRoleMetadata)
      : {},
}));

export function getCatalogoLocalCargos(): DiscordRoleCatalogItem[] {
  return CATALOGO_LOCAL;
}

/**
 * Carrega todos os cargos conhecidos do banco (`public.discord_roles`), com fallback seguro
 * para `src/data/discord-roles.json` caso a migration 0021 ainda não tenha sido aplicada.
 */
export async function carregarCatalogoCargos(): Promise<{
  roles: DiscordRoleCatalogItem[];
  fromDatabase: boolean;
}> {
  const agora = Date.now();
  if (cacheCatalogo && cacheCatalogo.expiraEm > agora) {
    return cacheCatalogo.valor;
  }
  if (supabaseConfigurado() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const service = createServiceSupabase();
      const { data, error } = await service
        .from("discord_roles")
        .select(
          "discord_role_id, guild_id, name, display_name, category, functional_category, is_separator, is_active, source_order, metadata",
        )
        .order("source_order", { ascending: true });

      if (!error && data && data.length > 0) {
        const roles: DiscordRoleCatalogItem[] = data.map((row) => ({
          discord_role_id: String(row.discord_role_id),
          guild_id: String(row.guild_id ?? "default"),
          name: String(row.name),
          display_name: String(row.display_name),
          category: String(row.category),
          functional_category: String(row.functional_category ?? "nao_classificado"),
          is_separator: Boolean(row.is_separator),
          is_active: row.is_active !== false,
          source_order: Number(row.source_order ?? 0),
          metadata:
            row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
              ? (row.metadata as DiscordRoleMetadata)
              : {},
        }));
        const resultado = { roles, fromDatabase: true };
        cacheCatalogo = { valor: resultado, expiraEm: agora + CACHE_TTL_MS };
        return resultado;
      }
    } catch {
      // Fallback para o catálogo canônico local
    }
  }

  return { roles: CATALOGO_LOCAL, fromDatabase: false };
}

export async function carregarConfigSistemaCargos(): Promise<RoleSystemConfig> {
  const agora = Date.now();
  if (cacheConfig && cacheConfig.expiraEm > agora) {
    return cacheConfig.valor;
  }
  if (supabaseConfigurado() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const service = createServiceSupabase();
      const { data, error } = await service
        .from("role_system_config")
        .select("hp_chakra_conflict_policy, dojutsu_cascade_lower_stages, sync_ttl_seconds")
        .eq("id", true)
        .maybeSingle();

      if (!error && data) {
        const pol = data.hp_chakra_conflict_policy;
        const policy: HpChakraConflictPolicy =
          pol === "highest" || pol === "lowest" || pol === "latest" || pol === "manual"
            ? pol
            : "highest";
        const valor: RoleSystemConfig = {
          hp_chakra_conflict_policy: policy,
          dojutsu_cascade_lower_stages: Boolean(data.dojutsu_cascade_lower_stages),
          sync_ttl_seconds:
            typeof data.sync_ttl_seconds === "number" && data.sync_ttl_seconds >= 30
              ? data.sync_ttl_seconds
              : 300,
        };
        cacheConfig = { valor, expiraEm: agora + CACHE_TTL_MS };
        return valor;
      }
    } catch {
      // Fallback para padrão
    }
  }
  return ROLE_SYSTEM_CONFIG_PADRAO;
}

export async function carregarRegrasDesbloqueio(
  apenasAtivas = true,
  permitirFallback = true,
): Promise<RoleUnlockRule[]> {
  const agora = Date.now();
  const chave = `${apenasAtivas ? "1" : "0"}:${permitirFallback ? "1" : "0"}`;
  const salvo = cacheRegras.get(chave);
  if (salvo && salvo.expiraEm > agora) {
    return salvo.valor;
  }
  if (supabaseConfigurado() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const service = createServiceSupabase();
      let query = service
        .from("role_unlocks")
        .select(
          "id, discord_role_id, resource_type, resource_id, permission_type, requirement_group, requirement_mode, is_active, notes, created_by, created_at, updated_at",
        )
        .order("resource_type", { ascending: true })
        .order("resource_id", { ascending: true })
        .order("id", { ascending: true });

      if (apenasAtivas) {
        query = query.eq("is_active", true);
      }

      const { data, error } = await query;
      if (!error && data) {
        const valor: RoleUnlockRule[] = data.map((row) => ({
          id: Number(row.id),
          discord_role_id: String(row.discord_role_id),
          resource_type: String(row.resource_type),
          resource_id: String(row.resource_id),
          permission_type: String(row.permission_type ?? "access"),
          requirement_group: String(row.requirement_group ?? "default"),
          requirement_mode: row.requirement_mode === "all" ? "all" : "any",
          is_active: row.is_active !== false,
          notes: row.notes ? String(row.notes) : null,
          created_by: row.created_by ? String(row.created_by) : null,
          created_at: row.created_at ? String(row.created_at) : undefined,
          updated_at: row.updated_at ? String(row.updated_at) : undefined,
        }));
        cacheRegras.set(chave, { valor, expiraEm: agora + CACHE_TTL_MS });
        return valor;
      }
    } catch {
      // Fallback abaixo
    }
  }

  return permitirFallback ? gerarRegrasFallbackLocais() : [];
}

/**
 * Fallback local mínimo (espelha os desbloqueios inequívocos da migration 0021)
 * para manter a leitura funcional mesmo antes de aplicar o SQL no banco.
 */
function gerarRegrasFallbackLocais(): RoleUnlockRule[] {
  const pares: Array<[string, string, string, string, string]> = [
    ["1134285258888589323", "ficha", "ficha:especialidade:taijutsu", "access", "Libera ficha de Taijutsu"],
    ["1134285260486615050", "ficha", "ficha:especialidade:ninjutsu", "access", "Libera ficha de Ninjutsu"],
    ["1134285261069635605", "ficha", "ficha:especialidade:genjutsu", "access", "Libera ficha de Genjutsu"],
    ["1134285262726385795", "ficha", "ficha:especialidade:kinjutsu", "access", "Libera ficha de Kinjutsu"],
    ["1134285264269881506", "ficha", "ficha:especialidade:jutsu-medico", "access", "Libera ficha de Jutsu Médico"],
    ["1134285265305870458", "ficha", "ficha:especialidade:marionetes", "access", "Libera ficha de Marionetes"],
    ["1137782250818261053", "ficha", "ficha:especialidade:espadachim", "access", "Kenjutsu libera ficha de Espadachim"],
    ["1134285162738372731", "admin", "admin:painel", "owner", "DONO"],
    ["1134285397757792286", "admin", "admin:painel", "owner", "Doguinho da Staff"],
    ["1134285163463983177", "admin", "admin:painel", "manage", "ADM"],
    ["1134285166848790569", "admin", "admin:painel", "read", "Mod"],
    ["1532396274194841800", "admin", "admin:painel", "read", "Visualizador de Cargo: mesmos benefícios do Mod"],
  ];

  return pares.map(([discord_role_id, resource_type, resource_id, permission_type, notes], i) => ({
    id: i + 1,
    discord_role_id,
    resource_type,
    resource_id,
    permission_type,
    requirement_group: "default",
    requirement_mode: "any",
    is_active: true,
    notes,
  }));
}

/**
 * Resolve conflitos quando o jogador possui múltiplos cargos de HP e Chakra.
 * NUNCA soma automaticamente os atributos; aplica a política configurada (`highest`, `lowest`, `latest`, `manual`).
 */
export function resolverHpChakra(
  hpRoles: DiscordRoleCatalogItem[],
  policy: HpChakraConflictPolicy = "highest",
): HpChakraResolved {
  const validos = hpRoles.flatMap((r) => {
    if (r.is_separator || !r.is_active) return [];
    const { max_hp, max_chakra } = r.metadata;
    if (typeof max_hp === "number" && Number.isSafeInteger(max_hp) && max_hp > 0 &&
        typeof max_chakra === "number" && Number.isSafeInteger(max_chakra) && max_chakra >= 0) return [r];
    const valores = interpretarCargoDeVitais(r.display_name) ?? interpretarCargoDeVitais(r.name);
    return valores ? [{ ...r, metadata: { ...r.metadata, max_hp: valores.hp, max_chakra: valores.chakra } }] : [];
  });

  if (validos.length === 0) {
    return {
      maxHp: null,
      maxChakra: null,
      selectedRole: null,
      conflictingRoles: [],
      hasConflict: false,
      policyApplied: policy,
    };
  }

  const hasConflict = validos.length > 1;
  const datas = validos.map((r) => Date.parse(r.assignedAt ?? ""));
  const ultimaData = Math.max(...datas);
  const ultimaDataIndefinida = datas.some((data) => !Number.isFinite(data)) ||
    datas.filter((data) => data === ultimaData).length > 1;
  if (hasConflict && (policy === "manual" || (policy === "latest" && ultimaDataIndefinida))) {
    return {
      maxHp: null,
      maxChakra: null,
      selectedRole: null,
      conflictingRoles: validos,
      hasConflict: true,
      policyApplied: policy,
    };
  }

  const ordenados = [...validos].sort((a, b) => {
    if (policy === "lowest") {
      return (
        (a.metadata.max_hp ?? 0) - (b.metadata.max_hp ?? 0) ||
        (a.metadata.max_chakra ?? 0) - (b.metadata.max_chakra ?? 0)
      );
    }
    if (policy === "latest") {
      return Date.parse(b.assignedAt ?? "") - Date.parse(a.assignedAt ?? "");
    }
    // highest (padrão)
    return (
      (b.metadata.max_hp ?? 0) - (a.metadata.max_hp ?? 0) ||
      (b.metadata.max_chakra ?? 0) - (a.metadata.max_chakra ?? 0)
    );
  });

  const escolhido = ordenados[0];
  return {
    maxHp: escolhido.metadata.max_hp ?? null,
    maxChakra: escolhido.metadata.max_chakra ?? null,
    selectedRole: escolhido,
    conflictingRoles: hasConflict ? validos : [],
    hasConflict,
    policyApplied: policy,
  };
}

/**
 * Transforma os cargos reais do jogador no Discord em características estruturadas do personagem,
 * filtrando separadores, bots, cores, notificações, moderação e cargos administrativos técnicos.
 */
export function extrairCaracteristicasPersonagem(
  roles: DiscordRoleCatalogItem[],
  policy: HpChakraConflictPolicy = "highest",
): CharacterRpgTraits {
  const ativosOrdenados = [...roles]
    .filter((r) => !r.is_separator && r.is_active)
    .sort((a, b) => a.source_order - b.source_order);

  const clas: DiscordRoleCatalogItem[] = [];
  const vilas: DiscordRoleCatalogItem[] = [];
  const patentes: DiscordRoleCatalogItem[] = [];
  const especialidades: DiscordRoleCatalogItem[] = [];
  const tecnicasEspeciais: DiscordRoleCatalogItem[] = [];
  const elementos: DiscordRoleCatalogItem[] = [];
  const racas: DiscordRoleCatalogItem[] = [];
  const afiliacoes: DiscordRoleCatalogItem[] = [];
  const dojutsu: DiscordRoleCatalogItem[] = [];
  const jinchuuriki: DiscordRoleCatalogItem[] = [];
  const sennin: DiscordRoleCatalogItem[] = [];
  const kages: DiscordRoleCatalogItem[] = [];
  const limitBreak: DiscordRoleCatalogItem[] = [];
  const reencarnacoes: DiscordRoleCatalogItem[] = [];
  const conquistas: DiscordRoleCatalogItem[] = [];
  const beneficios: DiscordRoleCatalogItem[] = [];
  const outrosRelevantes: DiscordRoleCatalogItem[] = [];
  const hpRoles: DiscordRoleCatalogItem[] = [];

  for (const r of ativosOrdenados) {
    if (r.metadata?.hide_from_character_profile) continue;

    switch (r.functional_category) {
      case "cla":
        clas.push(r);
        break;
      case "vila":
        vilas.push(r);
        break;
      case "patente":
        patentes.push(r);
        break;
      case "especialidade":
        especialidades.push(r);
        break;
      case "tecnica_especial":
        tecnicasEspeciais.push(r);
        break;
      case "elemento":
        elementos.push(r);
        break;
      case "raca":
        racas.push(r);
        break;
      case "afiliacao":
        afiliacoes.push(r);
        break;
      case "dojutsu":
        dojutsu.push(r);
        break;
      case "jinchuuriki":
        jinchuuriki.push(r);
        break;
      case "sennin":
        sennin.push(r);
        break;
      case "kage":
        kages.push(r);
        break;
      case "limit_break":
        limitBreak.push(r);
        break;
      case "reencarnacao":
        reencarnacoes.push(r);
        break;
      case "conquista":
        conquistas.push(r);
        break;
      case "beneficio":
        beneficios.push(r);
        break;
      case "hp_chakra":
        hpRoles.push(r);
        break;
      case "separador":
      case "bot":
      case "administracao":
      case "cosmetico":
      case "notificacao":
      case "moderacao":
      case "status":
        break;
      default:
        if (!r.metadata?.ambiguous) {
          outrosRelevantes.push(r);
        }
        break;
    }
  }

  return {
    clas,
    vilas,
    patentes,
    especialidades,
    tecnicasEspeciais,
    elementos,
    racas,
    afiliacoes,
    dojutsu,
    jinchuuriki,
    sennin,
    kages,
    limitBreak,
    reencarnacoes,
    conquistas,
    beneficios,
    outrosRelevantes,
    hpChakra: resolverHpChakra(hpRoles, policy),
  };
}

const ROTULOS_RECURSOS: Record<string, string> = {
  "ficha:especialidade:taijutsu": "Ficha de Taijutsu",
  "ficha:especialidade:ninjutsu": "Ficha de Ninjutsu",
  "ficha:especialidade:genjutsu": "Ficha de Genjutsu",
  "ficha:especialidade:kinjutsu": "Ficha de Kinjutsu",
  "ficha:especialidade:jutsu-medico": "Ficha de Jutsu Médico",
  "ficha:especialidade:marionetes": "Ficha de Marionetes",
  "ficha:especialidade:espadachim": "Ficha de Espadachim (Kenjutsu)",
  "habilidade:ki": "Habilidade: Ki",
  "habilidade:8-portoes-internos": "Habilidade: 8 Portões Internos",
  "habilidade:7-portoes-celestiais": "Habilidade: 7 Portões Celestiais",
  "limit-break:1": "Limit Broken I",
  "limit-break:2": "Limit Broken II",
  "limit-break:unlimited": "Limit Break: Unlimited",
  "admin:painel": "Painel Administrativo",
};

export function obterRotuloRecurso(resourceType: string, resourceId: string): string {
  if (ROTULOS_RECURSOS[resourceId]) return ROTULOS_RECURSOS[resourceId];
  const partes = resourceId.split(":");
  const nome = (partes[partes.length - 1] ?? resourceId)
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const prefixos: Record<string, string> = {
    ficha: "Ficha",
    cla: "Clã",
    dojutsu: "Dōjutsu",
    elemento: "Elemento",
    transformacao: "Transformação",
    patente: "Patente",
    habilidade: "Habilidade",
    progressao: "Progressão",
    admin: "Administração",
  };
  const pref = prefixos[resourceType] ?? resourceType;
  return `${pref}: ${nome}`;
}
