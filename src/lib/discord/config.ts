import "server-only";

export const DISCORD_OAUTH_SCOPES = ["identify", "guilds.members.read"] as const;
export const COOKIE_SESSAO_DISCORD = "sw3_discord_session";
export const COOKIE_OAUTH_ESTADO = "sw3_discord_oauth";
export const DURACAO_SESSAO_SEG = 60 * 60 * 24 * 7; // 7 dias
export const DURACAO_ESTADO_OAUTH_SEG = 60 * 10; // 10 minutos
export const SYNC_COOLDOWN_MANUAL_SEG = 15; // respeita rate limit do Discord
export const SYNC_TTL_PADRAO_SEG = 60 * 5; // 5 minutos

/** IDs oficiais dos cargos administrativos no servidor SW3. */
export const ADMIN_ROLE_IDS = {
  DONO: "1134285162738372731",
  DOGUINHO_DA_STAFF: "1134285397757792286",
  ADM: "1134285163463983177",
  MOD: "1134285166848790569",
} as const;

export function possuiCargoDono(cargosDiscord: readonly string[]): boolean {
  return cargosDiscord.includes(ADMIN_ROLE_IDS.DONO)
    || cargosDiscord.includes(ADMIN_ROLE_IDS.DOGUINHO_DA_STAFF);
}

/** Cargos do Discord com os mesmos benefícios do Mod (viram o cargo "staff" do site). */
export const MOD_ROLE_IDS: readonly string[] = [
  ADMIN_ROLE_IDS.MOD,
  "1532396274194841800", // Visualizador de Cargo
];

export function possuiCargoMod(cargosDiscord: readonly string[]): boolean {
  return MOD_ROLE_IDS.some((id) => cargosDiscord.includes(id));
}

export function possuiEscopoLeituraCargos(scopes?: string | null): boolean {
  if (!scopes) return false;
  const lista = scopes.trim().split(/\s+/);
  return lista.includes("identify") && lista.includes("guilds.members.read");
}

export interface DiscordOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** Reservado para futuras consultas de cargos/membro no servidor do Discord. */
  guildId: string | null;
  sessionSecret: string;
}

/**
 * Lê exclusivamente variáveis de ambiente do servidor (Cloudflare Workers Secrets/Vars).
 * Nunca expõe segredos ao frontend.
 */
export function lerConfigDiscord(): DiscordOAuthConfig | null {
  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  const redirectEnv = process.env.DISCORD_REDIRECT_URI?.trim();
  const appOrigin = process.env.APP_ORIGIN?.trim();

  if (!clientId || !clientSecret) {
    return null;
  }

  let redirectUri = redirectEnv;
  if (!redirectUri && appOrigin) {
    redirectUri = new URL("/auth/discord/callback", appOrigin).href;
  }
  if (!redirectUri) {
    return null;
  }

  // Usa SESSION_SECRET dedicado quando configurado na Cloudflare; caso contrário,
  // deriva a chave criptográfica no módulo de sessão com separação de domínio.
  const sessionSecret =
    process.env.SESSION_SECRET?.trim() || `sw3-derived-session::${clientSecret}`;

  return {
    clientId,
    clientSecret,
    redirectUri,
    guildId: process.env.DISCORD_GUILD_ID?.trim() || null,
    sessionSecret,
  };
}

/**
 * Resolve a origem canônica da aplicação de forma segura (sem confiar em Host arbitrário).
 */
export function resolverOrigemApp(request?: Request): string {
  const appOrigin = process.env.APP_ORIGIN?.trim();
  if (appOrigin) {
    return new URL(appOrigin).origin;
  }
  const redirectEnv = process.env.DISCORD_REDIRECT_URI?.trim();
  if (redirectEnv) {
    return new URL(redirectEnv).origin;
  }
  if (request) {
    return new URL(request.url).origin;
  }
  return "https://loja-sw3.matheushs1a.workers.dev";
}

/**
 * Garante que o destino pós-login seja estritamente um caminho interno seguro,
 * bloqueando redirecionamentos abertos (//evil.com, https://..., \evil, loops /auth/*).
 */
export function sanitizarDestinoInterno(raw: string | null | undefined): string {
  if (!raw) return "/loja";
  const valor = raw.trim();
  if (
    !valor.startsWith("/") ||
    valor.startsWith("//") ||
    valor.startsWith("/\\") ||
    valor.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(valor)
  ) {
    return "/loja";
  }
  // Evita loops redirecionando de volta para endpoints de autenticação ou API.
  if (valor.startsWith("/auth/") || valor.startsWith("/api/")) {
    return "/loja";
  }
  return valor;
}

/**
 * Define se os cookies devem levar o atributo `Secure`.
 * Sempre `true` em produção/HTTPS; permite HTTP apenas em localhost de desenvolvimento.
 */
export function deveUsarCookieSeguro(origem: string): boolean {
  try {
    const u = new URL(origem);
    if (u.protocol === "https:") return true;
    return u.hostname !== "localhost" && u.hostname !== "127.0.0.1";
  } catch {
    return true;
  }
}

/**
 * Verifica proteção CSRF por origem em requisições mutáveis (ex.: POST /auth/logout).
 */
export function validarOrigemRequisicao(request: Request, origemEsperada: string): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    return originHeader === origemEsperada;
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === origemEsperada;
    } catch {
      return false;
    }
  }

  return false;
}
