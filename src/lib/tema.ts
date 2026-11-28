import type { CorTemaHex, ModoTema, PreferenciasTema } from "@/types";
import { gerarPaleta, normalizarCorHex } from "@/lib/tema/paleta";

export const TEMA_PADRAO: PreferenciasTema = {
  mode: "escuro",
  cor: "#C62838",
};

export const MODOS_TEMA: {
  id: ModoTema;
  label: string;
  descricao: string;
}[] = [
  {
    id: "escuro",
    label: "Escuro",
    descricao: "Noite Crimson Sakura (#09090D) com alto contraste.",
  },
  {
    id: "claro",
    label: "Claro",
    descricao: "Papel washi claro com tinta escura.",
  },
  {
    id: "sistema",
    label: "Sistema",
    descricao: "Acompanha automaticamente o tema do aparelho.",
  },
];

export const CORES_ATALHO: {
  id: string;
  label: string;
  hex: CorTemaHex;
}[] = [
  { id: "vermelho", label: "Vermelho", hex: "#C62838" },
  { id: "verde", label: "Verde", hex: "#23A55A" },
  { id: "azul", label: "Azul", hex: "#2F7BEA" },
  { id: "roxo", label: "Roxo", hex: "#8B4FE6" },
  { id: "laranja", label: "Laranja", hex: "#E5761A" },
  { id: "rosa", label: "Rosa", hex: "#E0457B" },
];

const MODOS_VALIDOS = new Set<string>(MODOS_TEMA.map((m) => m.id));
const COOKIE_NAME = "sw3-tema";
const CHAVE_ULTIMO = "sw3:tema:ultimo";

export function chaveTemaUsuario(usuarioId: string): string {
  return `sw3:tema:${usuarioId}`;
}

export function resolverModoEfetivo(mode: ModoTema): "escuro" | "claro" {
  if (mode === "claro") return "claro";
  if (mode === "escuro") return "escuro";
  if (typeof window !== "undefined") {
    return window.matchMedia("(prefers-color-scheme: light)").matches
      ? "claro"
      : "escuro";
  }
  return "escuro";
}

export function lerTemaCookieBrowser(): PreferenciasTema | null {
  if (typeof document === "undefined") return null;
  try {
    const raw = document.cookie
      .split("; ")
      .find((x) => x.startsWith(`${COOKIE_NAME}=`));
    if (!raw) return null;
    const parsed = JSON.parse(
      decodeURIComponent(raw.slice(COOKIE_NAME.length + 1)),
    ) as { modo?: string; mode?: string; cor?: string; accent?: string };
    const m = parsed.modo ?? parsed.mode;
    const mode: ModoTema =
      m && MODOS_VALIDOS.has(m) ? (m as ModoTema) : TEMA_PADRAO.mode;
    const cor = normalizarCorHex(parsed.cor ?? parsed.accent);
    return { mode, cor };
  } catch {
    return null;
  }
}

export function lerTemaSalvo(usuarioId: string): PreferenciasTema {
  if (typeof window === "undefined") return TEMA_PADRAO;
  const doCookie = lerTemaCookieBrowser();
  if (doCookie) return doCookie;
  try {
    const bruto =
      window.localStorage.getItem(chaveTemaUsuario(usuarioId)) ??
      window.localStorage.getItem(CHAVE_ULTIMO);
    if (!bruto) return TEMA_PADRAO;
    const parsed = JSON.parse(bruto) as {
      modo?: string;
      mode?: string;
      cor?: string;
      accent?: string;
    };
    const m = parsed.modo ?? parsed.mode;
    const mode: ModoTema =
      m && MODOS_VALIDOS.has(m) ? (m as ModoTema) : TEMA_PADRAO.mode;
    const cor = normalizarCorHex(parsed.cor ?? parsed.accent);
    return { mode, cor };
  } catch {
    return TEMA_PADRAO;
  }
}

export function salvarTemaUsuario(
  usuarioId: string,
  prefs: PreferenciasTema,
): void {
  if (typeof window === "undefined") return;
  const payload = { modo: prefs.mode, cor: normalizarCorHex(prefs.cor) };
  try {
    const json = JSON.stringify(payload);
    window.localStorage.setItem(chaveTemaUsuario(usuarioId), json);
    window.localStorage.setItem(CHAVE_ULTIMO, json);
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(json)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignora caso o navegador bloqueie cookies/localStorage
  }
}

export function aplicarTemaNoDocumento(prefs: PreferenciasTema) {
  if (typeof document === "undefined") return null;
  const modoEfetivo = resolverModoEfetivo(prefs.mode);
  const paleta = gerarPaleta(prefs.cor, modoEfetivo);
  const root = document.documentElement;
  root.setAttribute("data-mode", prefs.mode);

  for (const [k, v] of Object.entries(paleta)) {
    if (k.startsWith("--")) {
      root.style.setProperty(k, v);
    }
  }

  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (meta) {
    meta.content = modoEfetivo === "escuro" ? "#09090D" : "#F4EFE4";
  }

  return paleta;
}

/**
 * Script inline executado no <head> ANTES da primeira pintura (sem FOUC / sem "piscar").
 * Lê o cookie `sw3-tema` (formato do Supabase/Codex) ou fallback em localStorage.
 */
export const SCRIPT_TEMA_PRE_PINTURA = `(function(){try{var ck=document.cookie.split("; ").find(function(x){return x.indexOf("sw3-tema=")===0});var p=ck?JSON.parse(decodeURIComponent(ck.slice(9))):null;if(!p){var u=localStorage.getItem("sw3:tema:kaito")||localStorage.getItem("sw3:tema:ultimo");p=u?JSON.parse(u):{}}var m=p.modo||p.mode;m=(m==="claro"||m==="sistema"||m==="escuro")?m:"escuro";var r=document.documentElement;r.setAttribute("data-mode",m);var light=m==="claro"||(m==="sistema"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches);var mt=document.querySelector('meta[name="theme-color"]');if(mt)mt.setAttribute("content",light?"#F4EFE4":"#09090D");}catch(e){}})();`;
