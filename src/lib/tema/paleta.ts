import type { ModoTema } from "@/types";

export interface PaletaGerada {
  "--acc": string;
  "--acc-2": string;
  "--acc-l": string;
  "--acc-t": string;
  "--acc-b": string;
  "--on-acc": string;
  "--accent": string;
  "--accent-2": string;
  "--accent-rgb": string;
  contrasteBotao: string;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function hex2rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

export function rgb2hex(c: [number, number, number]): string {
  return (
    "#" +
    c
      .map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function rgb2hsl([r, g, b]: [number, number, number]): [
  number,
  number,
  number,
] {
  r /= 255;
  g /= 255;
  b /= 255;
  const M = Math.max(r, g, b);
  const m = Math.min(r, g, b);
  const l = (M + m) / 2;
  let h = 0;
  let s = 0;
  if (M !== m) {
    const d = M - m;
    s = l > 0.5 ? d / (2 - M - m) : d / (M + m);
    h =
      M === r
        ? (g - b) / d + (g < b ? 6 : 0)
        : M === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

export function hsl2rgb(
  h: number,
  s: number,
  l: number,
): [number, number, number] {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

export function hslToHex(h: number, s: number, l: number): string {
  return rgb2hex(hsl2rgb(h, s, l));
}

function lum(c: [number, number, number]): number {
  const [r, g, b] = c.map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string): number {
  const x = lum(hex2rgb(a));
  const y = lum(hex2rgb(b));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function ajustar(
  h: number,
  s: number,
  l: number,
  fundo: string,
  min: number,
  passo: number,
): string {
  for (let i = 0; i < 60; i++) {
    const c = hslToHex(h, s, l);
    if (contraste(c, fundo) >= min) return c;
    l = clamp(l + passo, 2, 98);
  }
  return hslToHex(h, s, l);
}

// Fundos de referência da paleta Ninja Trinity (§1.3 PROMPT_MELHORIA_GERAL)
const FUNDO = {
  claro: { texto: "#FEE8B1", borda: "#FEE8B1" },
  escuro: { texto: "#3A2210", borda: "#1A0C03" },
} as const;

const LEGACY_MAP: Record<string, string> = {
  vermelho: "#D72F2A",
  verde: "#23A55A",
  azul: "#2F7BEA",
  roxo: "#8B4FE6",
  laranja: "#F4641E",
  rosa: "#E0457B",
};

export function normalizarCorHex(entrada?: string | null): string {
  if (!entrada) return "#F4641E";
  const limpa = entrada.trim();
  const mapped = LEGACY_MAP[limpa.toLowerCase()];
  if (mapped) return mapped;
  if (/^#[0-9a-f]{6}$/i.test(limpa)) return limpa.toUpperCase();
  return "#F4641E";
}

/**
 * Motor de paleta SW3 (Ninja Trinity — padrão #F4641E).
 * Garante >= 4.5:1 para botões e textos coloridos e >= 3:1 para bordas/foco em qualquer cor #RRGGBB.
 */
export function gerarPaleta(
  hexEntrada: string,
  modoResolvido: Exclude<ModoTema, "sistema">,
): PaletaGerada {
  const hex = normalizarCorHex(hexEntrada);
  const modo = modoResolvido === "claro" ? "claro" : "escuro";
  const [h, s, lInicial] = rgb2hsl(hex2rgb(hex));
  let l = clamp(lInicial, 32, 62);

  const corBase = hslToHex(h, s, l);
  const onAcc =
    contraste("#FFFFFF", corBase) >= contraste("#2B1505", corBase)
      ? "#FFFFFF"
      : "#2B1505";

  for (let i = 0; i < 40 && contraste(onAcc, hslToHex(h, s, l)) < 4.5; i++) {
    l = clamp(l + (onAcc === "#FFFFFF" ? -1 : 1), 8, 92);
  }

  const acc = hslToHex(h, s, l);
  const acc2 = hslToHex(h, s, clamp(l + (onAcc === "#FFFFFF" ? -8 : 8), 8, 92));
  const accL = ajustar(h, Math.min(s, 92), 72, FUNDO.escuro.texto, 4.5, 2);
  const accT =
    modo === "claro"
      ? ajustar(h, s, Math.min(l, 44), FUNDO.claro.texto, 4.5, -2)
      : accL;

  const [, , lb] = rgb2hsl(hex2rgb(acc));
  const accB =
    contraste(acc, FUNDO[modo].borda) >= 3
      ? acc
      : ajustar(h, s, lb, FUNDO[modo].borda, 3, modo === "claro" ? -2 : 2);

  const [rr, gg, bb] = hex2rgb(acc);

  return {
    "--acc": acc,
    "--acc-2": acc2,
    "--acc-l": accL,
    "--acc-t": accT,
    "--acc-b": accB,
    "--on-acc": onAcc,
    "--accent": acc,
    "--accent-2": acc2,
    "--accent-rgb": `${rr}, ${gg}, ${bb}`,
    contrasteBotao: contraste(onAcc, acc).toFixed(1),
  };
}
