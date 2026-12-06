import "server-only";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import {
  COOKIE_OAUTH_ESTADO,
  COOKIE_SESSAO_DISCORD,
  deveUsarCookieSeguro,
  DURACAO_ESTADO_OAUTH_SEG,
  DURACAO_SESSAO_SEG,
  lerConfigDiscord,
} from "./config";
import type {
  EstadoOAuthDiscordPayload,
  SessaoDiscordPayload,
  UsuarioDiscord,
} from "./types";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesParaBase64Url(bytes: Uint8Array): string {
  let binario = "";
  for (let i = 0; i < bytes.length; i++) {
    binario += String.fromCharCode(bytes[i]);
  }
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlParaBytes(texto: string): Uint8Array | null {
  if (!texto || !/^[A-Za-z0-9_-]+$/.test(texto)) return null;
  const pad = texto.length % 4 === 0 ? "" : "=".repeat(4 - (texto.length % 4));
  const base64 = texto.replace(/-/g, "+").replace(/_/g, "/") + pad;
  try {
    const binario = atob(base64);
    const out = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) {
      out[i] = binario.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function gerarTokenAleatorio(numBytes = 32): string {
  const bytes = new Uint8Array(numBytes);
  crypto.getRandomValues(bytes);
  return bytesParaBase64Url(bytes);
}

/** Comparação em tempo constante para impedir timing attacks no parâmetro `state`. */
export function compararTempoConstante(a: string, b: string): boolean {
  const ba = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

/**
 * Deriva uma chave AES-256-GCM determinística via SHA-256 com separação de domínio.
 * 100% Web Crypto API — compatível nativamente com Cloudflare Workers e Node.js.
 */
async function derivarChaveAes(segredo: string, dominio: string): Promise<CryptoKey> {
  const material = encoder.encode(`${dominio}::${segredo}`);
  const hash = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function selarPayload(
  payload: unknown,
  segredo: string,
  dominio: string,
): Promise<string> {
  const chave = await derivarChaveAes(segredo, dominio);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const dados = encoder.encode(JSON.stringify(payload));
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(dominio) },
      chave,
      dados,
    ),
  );
  return `${bytesParaBase64Url(iv)}.${bytesParaBase64Url(cifrado)}`;
}

async function abrirPayload<T>(
  token: string,
  segredo: string,
  dominio: string,
): Promise<T | null> {
  const partes = token.split(".");
  if (partes.length !== 2) return null;
  const iv = base64UrlParaBytes(partes[0]);
  const cifrado = base64UrlParaBytes(partes[1]);
  if (!iv || iv.length !== 12 || !cifrado || cifrado.length < 16) return null;

  try {
    const chave = await derivarChaveAes(segredo, dominio);
    const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
    const cifBuf = cifrado.buffer.slice(
      cifrado.byteOffset,
      cifrado.byteOffset + cifrado.byteLength,
    ) as ArrayBuffer;
    const claro = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBuf, additionalData: encoder.encode(dominio) },
      chave,
      cifBuf,
    );
    return JSON.parse(decoder.decode(claro)) as T;
  } catch {
    return null;
  }
}

export async function gravarCookieEstadoOAuth(
  response: NextResponse,
  state: string,
  nextPath: string,
  origem: string,
  segredo: string,
  expectedDiscordId?: string,
): Promise<void> {
  const agora = Math.floor(Date.now() / 1000);
  const payload: EstadoOAuthDiscordPayload = {
    v: 1,
    state,
    next: nextPath,
    iat: agora,
    exp: agora + DURACAO_ESTADO_OAUTH_SEG,
    ...(expectedDiscordId ? { expectedDiscordId } : {}),
  };
  const valor = await selarPayload(payload, segredo, "sw3:oauth-state:v1");
  response.cookies.set(COOKIE_OAUTH_ESTADO, valor, {
    httpOnly: true,
    secure: deveUsarCookieSeguro(origem),
    sameSite: "lax",
    path: "/auth/discord",
    maxAge: DURACAO_ESTADO_OAUTH_SEG,
  });
}

export async function validarEConsumirEstadoOAuth(
  stateRecebido: string | null,
  segredo: string,
): Promise<{ valido: true; next: string; expectedDiscordId?: string } | { valido: false }> {
  if (!stateRecebido || stateRecebido.length < 16) {
    return { valido: false };
  }
  const store = await cookies();
  const raw = store.get(COOKIE_OAUTH_ESTADO)?.value;
  if (!raw) return { valido: false };

  const payload = await abrirPayload<EstadoOAuthDiscordPayload>(
    raw,
    segredo,
    "sw3:oauth-state:v1",
  );
  if (!payload || payload.v !== 1) return { valido: false };

  const agora = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= agora) {
    return { valido: false };
  }
  if (!compararTempoConstante(payload.state, stateRecebido)) {
    return { valido: false };
  }

  return {
    valido: true,
    next: payload.next,
    ...(payload.expectedDiscordId ? { expectedDiscordId: payload.expectedDiscordId } : {}),
  };
}

export function limparCookieEstadoOAuth(response: NextResponse, origem: string): void {
  response.cookies.set(COOKIE_OAUTH_ESTADO, "", {
    httpOnly: true,
    secure: deveUsarCookieSeguro(origem),
    sameSite: "lax",
    path: "/auth/discord",
    maxAge: 0,
  });
}

export async function cifrarSegredoBackend(
  valor: string,
  segredo: string,
  dominio = "sw3:oauth-token:v1",
): Promise<string> {
  return selarPayload({ v: 1, s: valor }, segredo, dominio);
}

export async function decifrarSegredoBackend(
  cifrado: string,
  segredo: string,
  dominio = "sw3:oauth-token:v1",
): Promise<string | null> {
  const aberto = await abrirPayload<{ v?: number; s?: string }>(cifrado, segredo, dominio);
  if (!aberto || aberto.v !== 1 || typeof aberto.s !== "string") return null;
  return aberto.s;
}

export async function gravarCookieSessaoDiscord(
  response: NextResponse,
  user: UsuarioDiscord,
  origem: string,
  segredo: string,
  scopes?: string,
): Promise<void> {
  const agora = Math.floor(Date.now() / 1000);
  const payload: SessaoDiscordPayload = {
    v: 1,
    iss: "sw3-discord-auth",
    sid: gerarTokenAleatorio(16),
    iat: agora,
    exp: agora + DURACAO_SESSAO_SEG,
    ...(scopes ? { scopes } : {}),
    user,
  };
  const valor = await selarPayload(payload, segredo, "sw3:discord-session:v1");
  response.cookies.set(COOKIE_SESSAO_DISCORD, valor, {
    httpOnly: true,
    secure: deveUsarCookieSeguro(origem),
    sameSite: "lax",
    path: "/",
    maxAge: DURACAO_SESSAO_SEG,
  });
}

export function limparCookieSessaoDiscord(response: NextResponse, origem: string): void {
  response.cookies.set(COOKIE_SESSAO_DISCORD, "", {
    httpOnly: true,
    secure: deveUsarCookieSeguro(origem),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  limparCookieEstadoOAuth(response, origem);
}

/**
 * Lê e valida a sessão Discord diretamente no backend (expiração, integridade AEAD e schema).
 * Indica `cookieInvalido: true` quando havia cookie presente mas expirado/corrompido para limpeza.
 */
export async function lerSessaoDiscordComStatus(): Promise<{
  sessao: SessaoDiscordPayload | null;
  cookieInvalido: boolean;
}> {
  const store = await cookies();
  const raw = store.get(COOKIE_SESSAO_DISCORD)?.value;
  if (!raw) return { sessao: null, cookieInvalido: false };

  const config = lerConfigDiscord();
  if (!config) return { sessao: null, cookieInvalido: false };

  const payload = await abrirPayload<SessaoDiscordPayload>(
    raw,
    config.sessionSecret,
    "sw3:discord-session:v1",
  );
  if (!payload || payload.v !== 1 || payload.iss !== "sw3-discord-auth") {
    return { sessao: null, cookieInvalido: true };
  }

  const agora = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= agora) {
    return { sessao: null, cookieInvalido: true };
  }
  if (!payload.user?.id || !payload.user?.username || !payload.user?.avatarUrl) {
    return { sessao: null, cookieInvalido: true };
  }

  return { sessao: payload, cookieInvalido: false };
}

/**
 * Atalho para ler a sessão Discord validada no backend.
 */
export async function lerSessaoDiscord(): Promise<SessaoDiscordPayload | null> {
  const { sessao } = await lerSessaoDiscordComStatus();
  return sessao;
}
