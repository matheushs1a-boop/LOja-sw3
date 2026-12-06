import "server-only";
import { DISCORD_OAUTH_SCOPES, type DiscordOAuthConfig } from "./config";
import type { UsuarioDiscord } from "./types";

const DISCORD_API_BASE = "https://discord.com/api/v10";
const DISCORD_AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
const TIMEOUT_MS = 10_000;

interface DiscordTokenResponse {
  access_token?: string;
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

export class DiscordApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "DiscordApiError";
    this.status = status;
  }
}

/**
 * Monta a URL oficial de autorização OAuth2 (Authorization Code Grant) com escopo `identify`.
 */
export function montarUrlAutorizacaoDiscord(
  config: DiscordOAuthConfig,
  state: string,
): string {
  const url = new URL(DISCORD_AUTHORIZE_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", DISCORD_OAUTH_SCOPES.join(" "));
  url.searchParams.set("state", state);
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
    return `https://cdn.discordapp.com/avatars/${encodeURIComponent(id)}/${encodeURIComponent(avatar)}.${ext}?size=128`;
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
 * Troca o `code` do Discord OAuth2 por um token de acesso diretamente no backend.
 * O token nunca é enviado ao navegador.
 */
export async function trocarCodigoPorToken(
  config: DiscordOAuthConfig,
  code: string,
): Promise<string> {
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

  return dados.access_token;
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
