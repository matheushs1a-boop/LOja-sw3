import type { CorDestaque, ModoTema, PreferenciasTema } from "@/types";

export const TEMA_PADRAO: PreferenciasTema = {
  mode: "escuro",
  accent: "vermelho",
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

export const CORES_DESTAQUE: {
  id: CorDestaque;
  label: string;
  amostra: string;
}[] = [
  { id: "vermelho", label: "Vermelho", amostra: "#C62838" },
  { id: "verde", label: "Verde", amostra: "#1F7A4D" },
  { id: "azul", label: "Azul", amostra: "#2266B5" },
  { id: "roxo", label: "Roxo", amostra: "#6E44A8" },
  { id: "laranja", label: "Laranja", amostra: "#B84A0E" },
  { id: "rosa", label: "Rosa", amostra: "#B82A6B" },
];

const MODOS_VALIDOS = new Set<string>(MODOS_TEMA.map((m) => m.id));
const CORES_VALIDAS = new Set<string>(CORES_DESTAQUE.map((c) => c.id));

const CHAVE_ULTIMO = "sw3:tema:ultimo";

export function chaveTemaUsuario(usuarioId: string): string {
  return `sw3:tema:${usuarioId}`;
}

export function lerTemaSalvo(usuarioId: string): PreferenciasTema {
  if (typeof window === "undefined") return TEMA_PADRAO;
  try {
    const bruto =
      window.localStorage.getItem(chaveTemaUsuario(usuarioId)) ??
      window.localStorage.getItem(CHAVE_ULTIMO);
    if (!bruto) return TEMA_PADRAO;
    const parsed = JSON.parse(bruto) as Partial<PreferenciasTema>;
    const mode: ModoTema =
      parsed.mode && MODOS_VALIDOS.has(parsed.mode)
        ? parsed.mode
        : TEMA_PADRAO.mode;
    const accent: CorDestaque =
      parsed.accent && CORES_VALIDAS.has(parsed.accent)
        ? parsed.accent
        : TEMA_PADRAO.accent;
    return { mode, accent };
  } catch {
    return TEMA_PADRAO;
  }
}

export function salvarTemaUsuario(
  usuarioId: string,
  prefs: PreferenciasTema,
): void {
  if (typeof window === "undefined") return;
  try {
    const json = JSON.stringify(prefs);
    window.localStorage.setItem(chaveTemaUsuario(usuarioId), json);
    window.localStorage.setItem(CHAVE_ULTIMO, json);
  } catch {
    // Ignora caso o navegador bloqueie localStorage
  }
}

export function aplicarTemaNoDocumento(prefs: PreferenciasTema): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-mode", prefs.mode);
  root.setAttribute("data-accent", prefs.accent);

  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (meta) {
    const escuroAtivo =
      prefs.mode === "escuro" ||
      (prefs.mode === "sistema" &&
        !window.matchMedia("(prefers-color-scheme: light)").matches);
    meta.content = escuroAtivo ? "#09090D" : "#F4EFE4";
  }
}

/**
 * Script inline executado no <head> ANTES da primeira pintura (sem FOUC / sem "piscar").
 * Lê a preferência salva por usuário (localStorage agora; depois sincronizado com o perfil no Supabase).
 */
export const SCRIPT_TEMA_PRE_PINTURA = `(function(){try{var u=localStorage.getItem("sw3:tema:kaito")||localStorage.getItem("sw3:tema:ultimo");var p=u?JSON.parse(u):{};var m=p.mode==="claro"||p.mode==="sistema"||p.mode==="escuro"?p.mode:"escuro";var a=["vermelho","verde","azul","roxo","laranja","rosa"].indexOf(p.accent)>=0?p.accent:"vermelho";var r=document.documentElement;r.setAttribute("data-mode",m);r.setAttribute("data-accent",a);var light=m==="claro"||(m==="sistema"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches);var mt=document.querySelector('meta[name="theme-color"]');if(mt)mt.setAttribute("content",light?"#F4EFE4":"#09090D");}catch(e){}})();`;
