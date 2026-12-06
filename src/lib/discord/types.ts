/**
 * Tipos públicos e internos da autenticação oficial via Discord OAuth2.
 * Estruturado para suportar futuramente cargos/permissões do servidor (DISCORD_GUILD_ID).
 */

export interface UsuarioDiscord {
  id: string;
  username: string;
  globalName: string | null;
  displayName: string;
  discriminator: string;
  avatar: string | null;
  avatarUrl: string;
  /** Reservado para expansão futura (consulta de cargos/permissões no servidor). */
  guildId?: string;
  roles?: string[];
}

export interface SessaoDiscordPayload {
  v: 1;
  iss: "sw3-discord-auth";
  sid: string;
  iat: number;
  exp: number;
  user: UsuarioDiscord;
}

export interface EstadoOAuthDiscordPayload {
  v: 1;
  state: string;
  next: string;
  iat: number;
  exp: number;
}

export interface RespostaApiMe {
  authenticated: boolean;
  user: UsuarioDiscord | null;
  supabaseLinked?: boolean;
  supabaseJustLinked?: boolean;
}

export type CodigoErroAuthDiscord =
  | "acesso_negado"
  | "estado_invalido"
  | "codigo_ausente"
  | "configuracao"
  | "discord_falha";
