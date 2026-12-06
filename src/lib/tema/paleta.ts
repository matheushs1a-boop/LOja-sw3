import type { ModoTema, NivelAdaptacao } from "@/types";

export interface PaletaGerada {
  "--acc": string;
  "--acc-2": string;
  "--acc-l": string;
  "--acc-t": string;
  "--acc-b": string;
  "--acc-soft": string;
  "--on-acc": string;
  "--accent": string;
  "--accent-2": string;
  "--accent-rgb": string;
  "--heading": string;
  "--heading-stroke": string;
  "--bg": string;
  "--surface": string;
  "--surface-3": string;
  "--paper": string;
  "--paper-2": string;
  "--line": string;
  "--outline": string;
  "--ol": string;
  "--sombra": string;
  "--text": string;
  "--text-2": string;
  "--text-3": string;
  "--txt": string;
  "--txt-2": string;
  "--txt-3": string;
  "--top-bg": string;
  "--top-text": string;
  "--board-bg": string;
  "--footer-bg": string;
  "--ticket-bg": string;
  "--ticket-text": string;
  "--dot-color": string;
  "--scrim": string;
  contrasteBotao: string;
  [variavel: `--${string}`]: string;
}

/** Variáveis do ambiente geradas pelo motor SW3Paleta. */
export const VARIAVEIS_AMBIENTE = [
  "--acc-soft",
  "--heading",
  "--heading-stroke",
  "--bg",
  "--surface",
  "--surface-3",
  "--paper",
  "--paper-2",
  "--line",
  "--outline",
  "--ol",
  "--sombra",
  "--text",
  "--text-2",
  "--text-3",
  "--txt",
  "--txt-2",
  "--txt-3",
  "--top-bg",
  "--top-text",
  "--board-bg",
  "--footer-bg",
  "--ticket-bg",
  "--ticket-text",
  "--dot-color",
  "--scrim",
] as const;

export function normalizarNivel(n?: string | null): NivelAdaptacao {
  return n === "sutil" || n === "imersiva" ? n : "harmonica";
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
  return rgb2hex(
    hsl2rgb(((h % 360) + 360) % 360, clamp(s, 0, 100), clamp(l, 0, 100)),
  );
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
  for (let i = 0; i < 70; i++) {
    const c = hslToHex(h, s, l);
    if (contraste(c, fundo) >= min) return c;
    l = clamp(l + passo, 3, 97);
  }
  return hslToHex(h, s, l);
}

const LEGACY_MAP: Record<string, string> = {
  vermelho: "#D72F2A",
  verde: "#1FA35B",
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
 * Motor de paleta SW3 (portado 1:1 de SW3Paleta em loja-sw3.html).
 * Garante contraste WCAG AA (>= 4.5:1) para botões e textos coloridos e >= 3:1 para bordas/foco.
 */
export function gerarPaleta(
  hexEntrada: string,
  modoResolvido: Exclude<ModoTema, "sistema">,
  nivelEntrada: NivelAdaptacao = "harmonica",
): PaletaGerada {
  const nivel = normalizarNivel(nivelEntrada);
  const hex = normalizarCorHex(hexEntrada);
  const modo = modoResolvido === "escuro" ? "escuro" : "claro";
  const [h, s, lInicial] = rgb2hsl(hex2rgb(hex));
  const sEff = clamp(s, 0, 96);
  let lBtn = clamp(lInicial, 32, 62);

  const corBase = hslToHex(h, sEff, lBtn);
  const onAcc =
    contraste("#FFFFFF", corBase) >= contraste("#1C120A", corBase)
      ? "#FFFFFF"
      : "#1C120A";

  for (
    let i = 0;
    i < 45 && contraste(onAcc, hslToHex(h, sEff, lBtn)) < 4.5;
    i++
  ) {
    lBtn = clamp(lBtn + (onAcc === "#FFFFFF" ? -1 : 1), 8, 92);
  }

  const acc = hslToHex(h, sEff, lBtn);
  const acc2 = hslToHex(
    h,
    sEff,
    clamp(lBtn + (onAcc === "#FFFFFF" ? -8 : 8), 8, 92),
  );
  const rgb = hex2rgb(acc);
  const rgbStr = rgb.join(", ");

  let bg: string;
  let surface: string;
  let surface3: string;
  let paper: string;
  let paper2: string;
  let line: string;
  let outline: string;
  let sombra: string;
  let text: string;
  let text2: string;
  let text3: string;
  let topBg: string;
  let topText: string;
  let boardBg: string;
  let footerBg: string;
  let ticketBg: string;
  let ticketText: string;
  let dotColor: string;
  let accSoft: string;
  let scrim: string;

  if (modo === "escuro") {
    const satBg =
      nivel === "sutil"
        ? Math.min(sEff * 0.08, 7)
        : nivel === "imersiva"
          ? Math.min(sEff * 0.34, 30)
          : Math.min(sEff * 0.2, 18);
    const hBg = nivel === "sutil" ? 222 : h;
    bg = hslToHex(hBg, satBg, 7.5);
    surface = hslToHex(hBg, Math.min(satBg + 3, 34), 12.5);
    paper = hslToHex(hBg, Math.min(satBg + 4, 36), 16.5);
    surface3 = hslToHex(hBg, Math.min(satBg + 5, 38), 21.5);
    paper2 = surface3;
    outline = ajustar(hBg, Math.min(satBg + 12, 38), 34, bg, 2.8, 2);
    line = ajustar(hBg, Math.min(satBg + 8, 32), 28, surface, 1.8, 2);
    sombra = "#040507";
    text = "#F6F4EF";
    text2 = "#D4CFC7";
    text3 = "#A39E95";
    topBg = hslToHex(hBg, Math.min(satBg + 10, 38), 11);
    topText = "#F6F4EF";
    boardBg = hslToHex(hBg, Math.min(satBg + 12, 38), 11.5);
    footerBg = hslToHex(hBg, Math.min(satBg + 14, 40), 10);
    ticketBg = hslToHex(h, Math.min(satBg + 18, 46), 16);
    ticketText = "#F6F4EF";
    dotColor = `rgba(${rgbStr}, ${nivel === "sutil" ? 0.11 : nivel === "imersiva" ? 0.25 : 0.17})`;
    accSoft = hslToHex(h, Math.min(sEff * 0.48, 44), 20);
    scrim = "rgba(4, 5, 8, 0.78)";
  } else {
    const isDefaultOrange = hex === "#F4641E";
    if (nivel === "sutil" || (nivel === "harmonica" && isDefaultOrange)) {
      bg = "#FEE8B1";
      surface = "#FFF6DE";
      paper = "#FFF8E6";
      surface3 = "#FFF1CD";
      paper2 = "#FFF1CD";
      line = "#E2C08E";
      outline = "#2B1505";
      sombra = "#2B1505";
      text = "#2B1505";
      text2 = "#5B3218";
      text3 = "#6E4A2C";
      topBg = "#F26954";
      topText = "#2B1505";
      boardBg = "#7A2B23";
      footerBg = "#7A2B23";
      ticketBg = "#FEB557";
      ticketText = "#2B1505";
      dotColor = `rgba(${rgbStr}, 0.25)`;
    } else {
      const satBase =
        nivel === "imersiva"
          ? Math.min(sEff * 0.62, 54)
          : Math.min(sEff * 0.44, 38);
      const lBg = nivel === "imersiva" ? 87.5 : 91;
      bg = hslToHex(h, satBase, lBg);
      surface = hslToHex(h, Math.min(satBase * 0.72, 34), 96);
      paper = hslToHex(h, Math.min(satBase * 0.55, 26), 98.5);
      surface3 = hslToHex(
        h,
        Math.min(satBase * 0.85, 42),
        nivel === "imersiva" ? 89.5 : 93,
      );
      paper2 = surface3;
      line = hslToHex(h, Math.min(satBase * 0.65, 34), 75);
      outline = hslToHex(h, Math.min(sEff * 0.35, 28), 13);
      sombra = outline;
      text = outline;
      text2 = ajustar(h, Math.min(sEff * 0.32, 26), 27, surface, 7.0, -2);
      text3 = ajustar(h, Math.min(sEff * 0.26, 22), 36, surface, 4.7, -2);
      const lTop = nivel === "imersiva" ? lBtn : 54;
      const sTop = clamp(sEff * 0.86, 32, 84);
      topBg = hslToHex(h, sTop, lTop);
      topText =
        contraste("#FFFFFF", topBg) >= contraste(outline, topBg)
          ? "#FFFFFF"
          : outline;
      topBg = ajustar(h, sTop, lTop, topText, 4.5, topText === "#FFFFFF" ? -2 : 2);
      boardBg = hslToHex(h, clamp(sEff * 0.52, 24, 52), 27);
      footerBg = hslToHex(h, clamp(sEff * 0.5, 22, 48), 22);
      ticketBg = hslToHex(h, clamp(sEff * 0.72, 32, 76), 77);
      ticketText = outline;
      dotColor = `rgba(${rgbStr}, ${nivel === "imersiva" ? 0.3 : 0.23})`;
    }
    accSoft = hslToHex(h, Math.min(sEff * 0.62, 54), 88);
    scrim = "rgba(26, 16, 10, 0.50)";
  }

  const accL = ajustar(
    h,
    Math.min(sEff, 92),
    72,
    modo === "escuro" ? surface : "#2B1505",
    4.8,
    2,
  );
  const accT =
    modo === "claro"
      ? ajustar(h, sEff, Math.min(lBtn, 44), bg, 4.5, -2)
      : accL;
  const accB =
    contraste(acc, paper) >= 3
      ? acc
      : ajustar(h, sEff, lBtn, paper, 3, modo === "claro" ? -2 : 2);
  const heading =
    modo === "escuro"
      ? ajustar(h, Math.min(sEff, 94), 68, bg, 5.2, 2)
      : ajustar(h, Math.min(sEff, 94), clamp(lBtn, 36, 56), bg, 3.1, -2);
  const headingStroke = modo === "escuro" ? "#040507" : outline;

  return {
    "--acc": acc,
    "--acc-2": acc2,
    "--acc-l": accL,
    "--acc-t": accT,
    "--acc-b": accB,
    "--acc-soft": accSoft,
    "--on-acc": onAcc,
    "--accent": acc,
    "--accent-2": acc2,
    "--accent-rgb": rgbStr,
    "--heading": heading,
    "--heading-stroke": headingStroke,
    "--bg": bg,
    "--surface": surface,
    "--surface-3": surface3,
    "--paper": paper,
    "--paper-2": paper2,
    "--line": line,
    "--outline": outline,
    "--ol": outline,
    "--sombra": sombra,
    "--text": text,
    "--text-2": text2,
    "--text-3": text3,
    "--txt": text,
    "--txt-2": text2,
    "--txt-3": text3,
    "--top-bg": topBg,
    "--top-text": topText,
    "--board-bg": boardBg,
    "--footer-bg": footerBg,
    "--ticket-bg": ticketBg,
    "--ticket-text": ticketText,
    "--dot-color": dotColor,
    "--scrim": scrim,
    contrasteBotao: contraste(onAcc, acc).toFixed(1),
  };
}
