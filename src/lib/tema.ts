import type { CorTemaHex, ModoTema, NivelAdaptacao, PreferenciasTema } from "@/types";
import { gerarPaleta, normalizarCorHex, normalizarNivel, VARIAVEIS_AMBIENTE } from "@/lib/tema/paleta";

// Padrão Ninja Trinity (migration 20261128000007_tema_trinity_padrao.sql)
export const TEMA_PADRAO: PreferenciasTema = {
  mode: "claro",
  cor: "#F4641E",
  nivel: "harmonica",
  kana: true,
};

export const NIVEIS_ADAPTACAO: { id: NivelAdaptacao; label: string; descricao: string }[] = [
  { id: "sutil", label: "Sutil", descricao: "A cor muda botões, filtros, abas e detalhes principais." },
  { id: "harmonica", label: "Harmônica", descricao: "Adapta também topo, painéis, textos e fundo." },
  { id: "imersiva", label: "Imersiva", descricao: "Tinge todo o ambiente com a cor escolhida mantendo contraste WCAG AA." },
];

export const MODOS_TEMA: {
  id: ModoTema;
  label: string;
  descricao: string;
}[] = [
  {
    id: "claro",
    label: "Claro",
    descricao: "Papel mangá claro com tinta nítida e adaptação de cor.",
  },
  {
    id: "escuro",
    label: "Escuro",
    descricao: "Obsidiana noturna de alto contraste com bordas iluminadas.",
  },
  {
    id: "sistema",
    label: "Sistema",
    descricao: "Acompanha automaticamente o tema do aparelho.",
  },
];

// Atalhos na ordem exata do prompt Ninja Trinity
export const CORES_ATALHO: {
  id: string;
  label: string;
  hex: CorTemaHex;
}[] = [
  { id: "trinity", label: "Laranja Trinity", hex: "#F4641E" },
  { id: "redemoinho", label: "Azul redemoinho", hex: "#0A64C3" },
  { id: "torii", label: "Torii carmesim", hex: "#B83227" },
  { id: "pergaminho", label: "Pergaminho", hex: "#4F6D63" },
  { id: "vermelho", label: "Sharingan", hex: "#D72F2A" },
  { id: "verde", label: "Esmeralda", hex: "#1FA35B" },
  { id: "ciano", label: "Ciano relâmpago", hex: "#0EA5B7" },
  { id: "azul", label: "Azul real", hex: "#2F7BEA" },
  { id: "indigo", label: "Índigo noturno", hex: "#525CEB" },
  { id: "roxo", label: "Roxo Rinne", hex: "#8B4FE6" },
  { id: "rosa", label: "Rosa Sakura", hex: "#E0457B" },
  { id: "dourado", label: "Dourado Hokage", hex: "#D99B16" },
  { id: "ambar", label: "Âmbar fogo", hex: "#E5761A" },
  { id: "grafite", label: "Grafite ANBU", hex: "#64748B" },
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
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "escuro"
      : "claro";
  }
  return "claro";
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
    ) as { modo?: string; mode?: string; cor?: string; accent?: string; kana?: boolean; nivel?: string };
    const m = parsed.modo ?? parsed.mode;
    const mode: ModoTema =
      m && MODOS_VALIDOS.has(m) ? (m as ModoTema) : TEMA_PADRAO.mode;
    const cor = normalizarCorHex(parsed.cor ?? parsed.accent);
    const kana = parsed.kana !== false;
    return { mode, cor, kana, nivel: normalizarNivel(parsed.nivel) };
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
      kana?: boolean;
      nivel?: string;
    };
    const m = parsed.modo ?? parsed.mode;
    const mode: ModoTema =
      m && MODOS_VALIDOS.has(m) ? (m as ModoTema) : TEMA_PADRAO.mode;
    const cor = normalizarCorHex(parsed.cor ?? parsed.accent);
    const kana = parsed.kana !== false;
    return { mode, cor, kana, nivel: normalizarNivel(parsed.nivel) };
  } catch {
    return TEMA_PADRAO;
  }
}

export function salvarTemaUsuario(
  usuarioId: string,
  prefs: PreferenciasTema,
): void {
  if (typeof window === "undefined") return;
  const payload = {
    modo: prefs.mode,
    cor: normalizarCorHex(prefs.cor),
    nivel: normalizarNivel(prefs.nivel),
    kana: prefs.kana !== false,
  };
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
  const paleta = gerarPaleta(prefs.cor, modoEfetivo, normalizarNivel(prefs.nivel));
  const root = document.documentElement;
  root.setAttribute("data-adapt", normalizarNivel(prefs.nivel));
  // Volta ao visual do CSS antes de aplicar: o nível novo pode não mexer no ambiente.
  for (const k of VARIAVEIS_AMBIENTE) root.style.removeProperty(k);
  root.setAttribute("data-mode", modoEfetivo);
  root.classList.toggle("sem-kana", prefs.kana === false);

  for (const [k, v] of Object.entries(paleta)) {
    if (k.startsWith("--")) {
      root.style.setProperty(k, v);
    }
  }

  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (meta) {
    meta.content = paleta["--top-bg"] ?? (modoEfetivo === "escuro" ? "#2B1505" : "#F26954");
  }

  return paleta;
}

/**
 * Script inline executado no <head> ANTES da primeira pintura (sem FOUC / sem "piscar").
 * Padrão Ninja Trinity: { modo: "claro", cor: "#F4641E", kana: true }.
 */
export const SCRIPT_TEMA_PRE_PINTURA = `(function(){try{var ck=document.cookie.split("; ").find(function(x){return x.indexOf("sw3-tema=")===0});var p=ck?JSON.parse(decodeURIComponent(ck.slice(9))):null;if(!p){var u=localStorage.getItem("sw3:tema:ultimo");p=u?JSON.parse(u):{}}var raw=p.modo||p.mode||"claro";var m=raw==="sistema"?(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"escuro":"claro"):(raw==="escuro"?"escuro":"claro");document.documentElement.setAttribute("data-mode",m);document.documentElement.classList.toggle("sem-kana",p.kana===false);var mt=document.querySelector('meta[name="theme-color"]');if(mt)mt.setAttribute("content",m==="escuro"?"#2B1505":"#F26954");}catch(e){}})();`;
