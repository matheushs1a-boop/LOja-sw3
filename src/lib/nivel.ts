// Regra de XP/nível do bot Iro (ccpy/levels.py), espelhada na migration 0033.
// Sair do nível L para L+1 custa 5·L² + 50·L + 100 XP. Nível de 0 a 100; o xp manda.

export const NIVEL_MAXIMO = 100;

/** XP acumulado para chegar ao nível (0 → 0, 1 → 100, 100 → 1.899.250). */
export function xpParaNivel(nivel: number): number {
  const n = Math.min(Math.max(Math.trunc(nivel), 0), NIVEL_MAXIMO);
  if (n <= 0) return 0;
  return (5 * (n - 1) * n * (2 * n - 1)) / 6 + 25 * (n - 1) * n + 100 * n;
}

export const XP_MAXIMO = xpParaNivel(NIVEL_MAXIMO);

export function nivelPorXp(xp: number): number {
  const total = Number.isFinite(xp) ? xp : 0;
  let nivel = 0;
  while (nivel < NIVEL_MAXIMO && xpParaNivel(nivel + 1) <= total) nivel++;
  return nivel;
}

export interface ProgressoNivel {
  nivel: number;
  xp: number;
  /** XP ganho dentro do nível atual. */
  noNivel: number;
  /** XP que o nível atual exige inteiro (0 no nível máximo). */
  doNivel: number;
  faltam: number;
  /** 0–100. */
  pct: number;
  maximo: boolean;
}

export function progressoNivel(xpBruto: number): ProgressoNivel {
  const xp = Math.min(Math.max(Math.trunc(Number.isFinite(xpBruto) ? xpBruto : 0), 0), XP_MAXIMO);
  const nivel = nivelPorXp(xp);
  if (nivel >= NIVEL_MAXIMO) {
    return { nivel, xp, noNivel: 0, doNivel: 0, faltam: 0, pct: 100, maximo: true };
  }
  const inicio = xpParaNivel(nivel);
  const doNivel = xpParaNivel(nivel + 1) - inicio;
  const noNivel = xp - inicio;
  return {
    nivel,
    xp,
    noNivel,
    doNivel,
    faltam: doNivel - noNivel,
    pct: Math.floor((noNivel / doNivel) * 100),
    maximo: false,
  };
}
