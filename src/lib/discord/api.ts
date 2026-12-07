import "server-only";
import { DISCORD_OAUTH_SCOPES, type DiscordOAuthConfig } from "./config";
import type {
  DiscordGuildMemberResult,
  DiscordTokenBundle,
  UsuarioDiscord,
} from "./types";

const DISCORD_API_BASE = "https://discord.com/api/v10";
const DISCORD_AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const TIMEOUT_MS = 10_000;

interface DiscordTokenResponse {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}

interface DiscordUserResponse {
  id?: string;
  username?: string;
  discriminator?: string;
  global_name?: string | null;
  avatar?: string | null;
}

interface DiscordMemberResponse {
  roles?: unknown;
  nick?: string | null;
  joined_at?: string | null;
}

export class DiscordApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "DiscordApiError";
    this.status = status;
  }
}

export function discordBotConfigurado(): boolean {
  return Boolean(process.env.DISCORD_BOT_TOKEN?.trim() && /^\d{15,25}$/.test(process.env.DISCORD_GUILD_ID?.trim() ?? ""));
}

async function requisicaoBot(caminho: string, method = "GET", motivo?: string): Promise<Response> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) throw new DiscordApiError("Configure DISCORD_BOT_TOKEN no Worker da loja.", 503);
  try {
    return await fetch(`${DISCORD_API_BASE}${caminho}`, {
      method,
      headers: {
        Authorization: `Bot ${token}`,
        ...(motivo ? { "X-Audit-Log-Reason": encodeURIComponent(motivo) } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new DiscordApiError("Falha de comunicação com o Discord.", 502);
  }
}

export async function buscarMembroComBot(guildId: string, discordId: string): Promise<DiscordGuildMemberResult> {
  if (![guildId, discordId].every((id) => /^\d{15,25}$/.test(id))) {
    return { status: "discord_error", detail: "Servidor ou jogador do Discord inválido." };
  }
  try {
    const resposta = await requisicaoBot(`/guilds/${guildId}/members/${discordId}`);
    if (resposta.status === 404) {
      const dados = await resposta.json() as { code?: number };
      if (dados.code === 10007) return { status: "not_member", roles: [] };
    }
    if (resposta.status === 429) {
      return { status: "rate_limited", retryAfterSec: Math.max(1, Math.ceil(Number(resposta.headers.get("retry-after")) || 15)) };
    }
    if (!resposta.ok) return { status: "discord_error", detail: `Discord respondeu com status ${resposta.status}.` };
    return lerMembroDiscord(await resposta.json());
  } catch {
    return { status: "discord_error", detail: "Falha ao consultar o membro pelo bot." };
  }
}

export async function escreverCargoDiscord(guildId: string, discordId: string, cargoId: string, ativo: boolean, ator: string): Promise<void> {
  if (![guildId, discordId, cargoId].every((id) => /^\d{15,25}$/.test(id)) || cargoId === guildId) {
    throw new DiscordApiError("Servidor, jogador ou cargo inválido.", 400);
  }
  if (ativo) {
    const consulta = await requisicaoBot(`/guilds/${guildId}/roles/${cargoId}`);
    if (!consulta.ok) throw new DiscordApiError("O bot não conseguiu ler o cargo no Discord.", consulta.status);
    const cargo = await consulta.json() as { managed?: boolean; permissions?: string };
    // Impede que o catálogo de RP seja usado para atribuir privilégios de moderação.
    const permissoesSensíveis = [1, 2, 3, 4, 5, 13, 17, 28, 29, 40].reduce((mascara, bit) => mascara | (BigInt(1) << BigInt(bit)), BigInt(0));
    if (cargo.managed !== false || !/^\d+$/.test(cargo.permissions ?? "") || (BigInt(cargo.permissions!) & permissoesSensíveis) !== BigInt(0)) {
      throw new DiscordApiError("Este cargo é gerenciado pelo Discord ou inclui permissões de moderação.", 403);
    }
  }
  const resposta = await requisicaoBot(
    `/guilds/${guildId}/members/${discordId}/roles/${cargoId}`,
    ativo ? "PUT" : "DELETE",
    `Loja SW3: ajuste de cargo por ${ator}`,
  );
  if (resposta.status === 403) throw new DiscordApiError("O bot precisa de Gerenciar Cargos e ficar acima desse cargo na hierarquia do Discord.", 403);
  if (resposta.status === 429) throw new DiscordApiError("O Discord limitou as alterações. Aguarde e tente novamente.", 429);
  if (!resposta.ok) throw new DiscordApiError("O Discord recusou a alteração do cargo. Confira se o jogador ainda está no servidor.", resposta.status);
}

function lerMembroDiscord(valor: unknown): DiscordGuildMemberResult {
  const dados = valor as DiscordMemberResponse | null;
  if (!dados || !Array.isArray(dados.roles) || dados.roles.some((id) => typeof id !== "string" || !/^\d{15,25}$/.test(id))) {
    return { status: "discord_error", detail: "Resposta inesperada ao ler cargos do membro no Discord." };
  }
  return {
    status: "member",
    roles: [...new Set(dados.roles as string[])],
    nick: typeof dados.nick === "string" && dados.nick.trim() ? dados.nick.trim() : null,
    joinedAt: typeof dados.joined_at === "string" ? dados.joined_at : null,
  };
}

/**
 * Monta a URL oficial de autorização OAuth2 (Authorization Code Grant)
 * com os escopos `identify guilds.members.read` (nunca `bot`).
 */
export function montarUrlAutorizacaoDiscord(
  config: DiscordOAuthConfig,
  state: string,
  opcoes?: { forcarConsentimento?: boolean },
): string {
  const url = new URL(DISCORD_AUTHORIZE_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", DISCORD_OAUTH_SCOPES.join(" "));
  url.searchParams.set("state", state);
  if (opcoes?.forcarConsentimento) {
    url.searchParams.set("prompt", "consent");
  }
  return url.toString();
}

/**
 * Calcula a URL oficial do avatar do Discord, incluindo o avatar padrão oficial
 * (sistema novo Pomelo com discriminator "0" ou legado de 4 dígitos).
 */
export function montarAvatarDiscord(params: {
  id: string;
  avatar: string | null;
  discriminator: string;
}): string {
  const { id, avatar, discriminator } = params;
  if (avatar && /^[a-zA-Z0-9_]+$/.test(avatar)) {
    const ext = avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${encodeURIComponent(id)}/${encodeURIComponent(avatar)}.${ext}?size=512`;
  }

  let indicePadrao = 0;
  if (discriminator && discriminator !== "0" && /^\d+$/.test(discriminator)) {
    indicePadrao = Number(discriminator) % 5;
  } else {
    try {
      indicePadrao = Number((BigInt(id) >> BigInt(22)) % BigInt(6));
    } catch {
      indicePadrao = 0;
    }
  }
  return `https://cdn.discordapp.com/embed/avatars/${indicePadrao}.png`;
}

/**
 * Troca o `code` do Discord OAuth2 por tokens de acesso/renovação diretamente no backend.
 * Os tokens nunca são enviados ao navegador.
 */
export async function trocarCodigoPorToken(
  config: DiscordOAuthConfig,
  code: string,
): Promise<DiscordTokenBundle> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
  });

  let response: Response;
  try {
    response = await fetch(`${DISCORD_API_BASE}/oauth2/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new DiscordApiError("Falha de comunicação ao trocar o código no Discord.", 502);
  }

  if (!response.ok) {
    throw new DiscordApiError("Discord recusou a troca do código de autorização.", 401);
  }

  const dados = (await response.json()) as DiscordTokenResponse;
  if (!dados.access_token || typeof dados.access_token !== "string") {
    throw new DiscordApiError("Resposta de token inválida do Discord.", 502);
  }

  return {
    accessToken: dados.access_token,
    refreshToken:
      typeof dados.refresh_token === "string" && dados.refresh_token.length > 0
        ? dados.refresh_token
        : null,
    expiresIn:
      typeof dados.expires_in === "number" && Number.isFinite(dados.expires_in)
        ? Math.max(60, Math.floor(dados.expires_in))
        : 604_800,
    scope: typeof dados.scope === "string" ? dados.scope : DISCORD_OAUTH_SCOPES.join(" "),
  };
}

/**
 * Renova o access_token do jogador diretamente no backend usando o refresh_token cifrado.
 */
export async function renovarTokenDiscord(
  config: DiscordOAuthConfig,
  refreshToken: string,
): Promise<DiscordTokenBundle | null> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  try {
    const response = await fetch(`${DISCORD_API_BASE}/oauth2/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;

    const dados = (await response.json()) as DiscordTokenResponse;
    if (!dados.access_token || typeof dados.access_token !== "string") return null;

    return {
      accessToken: dados.access_token,
      refreshToken:
        typeof dados.refresh_token === "string" && dados.refresh_token.length > 0
          ? dados.refresh_token
          : refreshToken,
      expiresIn:
        typeof dados.expires_in === "number" && Number.isFinite(dados.expires_in)
          ? Math.max(60, Math.floor(dados.expires_in))
          : 604_800,
      scope: typeof dados.scope === "string" ? dados.scope : DISCORD_OAUTH_SCOPES.join(" "),
    };
  } catch {
    return null;
  }
}

/**
 * Consulta a API oficial `/users/@me` do Discord usando o token recém-emitido.
 */
export async function buscarUsuarioDiscord(accessToken: string): Promise<UsuarioDiscord> {
  let response: Response;
  try {
    response = await fetch(`${DISCORD_API_BASE}/users/@me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new DiscordApiError("Falha de comunicação ao consultar o perfil no Discord.", 502);
  }

  if (!response.ok) {
    throw new DiscordApiError("Não foi possível obter os dados do usuário no Discord.", 502);
  }

  const raw = (await response.json()) as DiscordUserResponse;
  if (!raw.id || !raw.username) {
    throw new DiscordApiError("Dados de perfil incompletos retornados pelo Discord.", 502);
  }

  const id = String(raw.id);
  const username = String(raw.username);
  const discriminator = raw.discriminator ? String(raw.discriminator) : "0";
  const globalName =
    typeof raw.global_name === "string" && raw.global_name.trim().length > 0
      ? raw.global_name.trim()
      : null;
  const avatar = typeof raw.avatar === "string" && raw.avatar.length > 0 ? raw.avatar : null;

  return {
    id,
    username,
    globalName,
    displayName: globalName ?? username,
    discriminator,
    avatar,
    avatarUrl: montarAvatarDiscord({ id, avatar, discriminator }),
  };
}

/**
 * Consulta a participação e os IDs reais de cargos do usuário no servidor do RPG via
 * `GET /users/@me/guilds/{guild_id}/member` usando o Bearer token do usuário.
 *
 * Distingue claramente: membro ativo (200), fora do servidor (404),
 * token expirado / escopo ausente (401/403), rate limit (429) e falha temporária (5xx/rede).
 */
export async function buscarMembroServidorDiscord(
  accessToken: string,
  guildId: string,
): Promise<DiscordGuildMemberResult> {
  if (!/^\d{15,25}$/.test(guildId)) {
    return { status: "discord_error", detail: "DISCORD_GUILD_ID inválido." };
  }

  let response: Response;
  try {
    response = await fetch(
      `${DISCORD_API_BASE}/users/@me/guilds/${encodeURIComponent(guildId)}/member`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
  } catch {
    return {
      status: "discord_error",
      detail: "Falha temporária de rede ao consultar cargos no Discord.",
    };
  }

  if (response.status === 404) {
    return { status: "not_member", roles: [] };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      status: "token_expired",
      detail: "Autorização expirada ou sem permissão guilds.members.read.",
    };
  }

  if (response.status === 429) {
    const retryHeader = Number(response.headers.get("retry-after") ?? "15");
    return {
      status: "rate_limited",
      retryAfterSec: Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : 15,
    };
  }

  if (!response.ok) {
    return {
      status: "discord_error",
      detail: `API do Discord respondeu com status ${response.status}.`,
    };
  }

  try {
    return lerMembroDiscord(await response.json());
  } catch {
    return {
      status: "discord_error",
      detail: "Resposta inesperada ao ler cargos do membro no Discord.",
    };
  }
}
