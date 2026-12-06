/**
 * Tipos públicos e internos da autenticação oficial via Discord OAuth2
 * e do sistema completo de cargos, sincronização e permissões do RPG SW3.
 */

export type GuildMembershipStatus = "member" | "not_member" | "unknown" | "sync_error";

export type HpChakraConflictPolicy = "highest" | "lowest" | "latest" | "manual";

export type RoleSyncSource =
  | "login"
  | "profile_auto"
  | "manual"
  | "protected_action"
  | "periodic"
  | "bot_webhook";

export type RoleSyncStatus =
  | "success"
  | "not_member"
  | "token_expired"
  | "discord_error"
  | "rate_limited"
  | "config_error";

export type AdminRoleTier = "none" | "mod" | "adm" | "dono";

export interface UsuarioDiscord {
  id: string;
  username: string;
  globalName: string | null;
  displayName: string;
  discriminator: string;
  avatar: string | null;
  avatarUrl: string;
  guildId?: string;
  roles?: string[];
}

export interface DiscordTokenBundle {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number;
  scope: string;
}

export type DiscordGuildMemberResult =
  | {
      status: "member";
      roles: string[];
      nick: string | null;
      joinedAt: string | null;
    }
  | {
      status: "not_member";
      roles: [];
    }
  | {
      status: "token_expired";
      detail: string;
    }
  | {
      status: "rate_limited";
      retryAfterSec: number;
    }
  | {
      status: "discord_error";
      detail: string;
    };

export interface DiscordRoleMetadata {
  max_hp?: number;
  max_chakra?: number;
  bijuu?: string;
  tails?: number | null;
  family?: string;
  stage?: number;
  technique?: string;
  tier?: number;
  admin_tier?: "dono" | "adm" | "mod";
  separator_for?: string;
  original_section?: string;
  ambiguous?: boolean;
  hide_from_character_profile?: boolean;
  [key: string]: unknown;
}

export interface DiscordRoleCatalogItem {
  discord_role_id: string;
  guild_id?: string;
  name: string;
  display_name: string;
  category: string;
  functional_category: string;
  is_separator: boolean;
  is_active: boolean;
  source_order: number;
  assignedAt?: string;
  metadata: DiscordRoleMetadata;
}

export interface UserRoleRecord {
  user_id: string;
  discord_role_id: string;
  assigned_at: string;
  last_verified_at: string;
  role?: DiscordRoleCatalogItem;
}

export interface RoleUnlockRule {
  id: number;
  discord_role_id: string;
  resource_type: string;
  resource_id: string;
  permission_type: string;
  requirement_group: string;
  requirement_mode: "any" | "all";
  is_active: boolean;
  notes: string | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RoleSyncHistoryEntry {
  id: number;
  user_id: string;
  added_role_ids: string[];
  removed_role_ids: string[];
  unknown_role_ids: string[];
  source: RoleSyncSource;
  status: RoleSyncStatus;
  guild_membership_status: GuildMembershipStatus;
  detail: string | null;
  synced_at: string;
}

export interface RoleSystemConfig {
  hp_chakra_conflict_policy: HpChakraConflictPolicy;
  dojutsu_cascade_lower_stages: boolean;
  sync_ttl_seconds: number;
}

export interface AdminPolicy {
  tier: AdminRoleTier;
  isStaff: boolean;
  canViewRolesAdmin: boolean;
  canViewPlayerRoles: boolean;
  canViewSyncHistory: boolean;
  canManageRoleMappings: boolean;
  canTriggerOtherUserSync: boolean;
  canManageSystemConfig: boolean;
  canModerateContent: boolean;
}

export interface HpChakraResolved {
  maxHp: number | null;
  maxChakra: number | null;
  selectedRole: DiscordRoleCatalogItem | null;
  conflictingRoles: DiscordRoleCatalogItem[];
  hasConflict: boolean;
  policyApplied: HpChakraConflictPolicy;
}

export interface CharacterRpgTraits {
  clas: DiscordRoleCatalogItem[];
  vilas: DiscordRoleCatalogItem[];
  patentes: DiscordRoleCatalogItem[];
  especialidades: DiscordRoleCatalogItem[];
  tecnicasEspeciais: DiscordRoleCatalogItem[];
  elementos: DiscordRoleCatalogItem[];
  racas: DiscordRoleCatalogItem[];
  afiliacoes: DiscordRoleCatalogItem[];
  dojutsu: DiscordRoleCatalogItem[];
  jinchuuriki: DiscordRoleCatalogItem[];
  sennin: DiscordRoleCatalogItem[];
  kages: DiscordRoleCatalogItem[];
  limitBreak: DiscordRoleCatalogItem[];
  reencarnacoes: DiscordRoleCatalogItem[];
  conquistas: DiscordRoleCatalogItem[];
  beneficios: DiscordRoleCatalogItem[];
  outrosRelevantes: DiscordRoleCatalogItem[];
  hpChakra: HpChakraResolved;
}

export interface UnlockedResourceStatus {
  resource_type: string;
  resource_id: string;
  label: string;
  unlocked: boolean;
  blockedReason: string | null;
  matchedRoles: Array<{ discord_role_id: string; display_name: string; name: string }>;
  requiredRoles: Array<{ discord_role_id: string; display_name: string; name: string }>;
  requirementMode: "any" | "all";
  permissionTypes: string[];
}

export interface SessaoDiscordPayload {
  v: 1;
  iss: "sw3-discord-auth";
  sid: string;
  iat: number;
  exp: number;
  scopes?: string;
  user: UsuarioDiscord;
}

export interface EstadoOAuthDiscordPayload {
  v: 1;
  state: string;
  next: string;
  iat: number;
  exp: number;
  expectedDiscordId?: string;
}

export interface RespostaApiMe {
  authenticated: boolean;
  user: UsuarioDiscord | null;
  supabaseLinked?: boolean;
  supabaseJustLinked?: boolean;
  needsReauth?: boolean;
  guildMembershipStatus?: GuildMembershipStatus;
  lastRoleSyncAt?: string | null;
  roleSyncStale?: boolean;
}

export type CodigoErroAuthDiscord =
  | "acesso_negado"
  | "estado_invalido"
  | "codigo_ausente"
  | "configuracao"
  | "discord_falha";
