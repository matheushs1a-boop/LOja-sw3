/**
 * O proxy já confere o login (auth.getUser) em toda página. Para o servidor não repetir a
 * mesma chamada a /auth/v1/user na mesma requisição (E5 do CONTEXTO), o proxy repassa o id
 * conferido num cabeçalho, assinado com um segredo aleatório que só existe na memória deste
 * isolate do Worker.
 *
 * Segurança: o proxy sempre apaga esses cabeçalhos vindos do navegador. Quem tentar forjá-los
 * numa rota sem proxy (/api, /auth) não conhece o segredo; se a assinatura não bater (outro
 * isolate, ou forjada), o servidor confere o login do jeito antigo.
 */
export const CABECALHO_UID = "x-sw3-uid";
export const CABECALHO_EMAIL = "x-sw3-email";
export const CABECALHO_ASSINATURA = "x-sw3-uid-ass";

type GlobalComSegredo = typeof globalThis & { __sw3SegredoProxy?: string };

export function segredoProxy(): string {
  const g = globalThis as GlobalComSegredo;
  if (!g.__sw3SegredoProxy) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    g.__sw3SegredoProxy = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return g.__sw3SegredoProxy;
}

/** Só confia se o segredo já existe neste isolate (o proxy rodou aqui) e bate exatamente. */
export function assinaturaValida(assinatura: string | null): boolean {
  const g = globalThis as GlobalComSegredo;
  const segredo = g.__sw3SegredoProxy;
  if (!segredo || !assinatura || assinatura.length !== segredo.length) return false;
  let diferenca = 0;
  for (let i = 0; i < segredo.length; i++) diferenca |= segredo.charCodeAt(i) ^ assinatura.charCodeAt(i);
  return diferenca === 0;
}
