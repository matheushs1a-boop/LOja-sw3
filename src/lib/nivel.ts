// Regra de XP/nível do bot Iro (curva de 18/12/2026), espelhada na migration 0075.
// Sair do nível L custa (L+1)·1.000 XP até o 99 e 10·L² do 100 em diante.
// O nível para no 100, exceto para quem tem Unlimited (quebroulimite3): `semTeto`.

export const NIVEL_MAXIMO = 100;
/** Limite técnico para quem tem Unlimited (igual ao do banco). */
const NIVEL_LIMITE_SEM_TETO = 1000;

export function nivelMaximo(semTeto = false): number {
  return semTeto ? NIVEL_LIMITE_SEM_TETO : NIVEL_MAXIMO;
}

/** Lê o Unlimited das variáveis do bot (player_vars.vars). */
export function semTetoDoBot(vars: unknown): boolean {
  const v = (vars as Record<string, unknown> | null | undefined)?.quebroulimite3;
  return String(v ?? "").trim().toLowerCase() === "true";
}

/** XP acumulado para chegar ao nível (0 → 0, 1 → 1.000, 100 → 5.050.000). */
export function xpParaNivel(nivel: number): number {
  const n = Math.min(Math.max(Math.trunc(nivel), 0), NIVEL_LIMITE_SEM_TETO);
  if (n <= NIVEL_MAXIMO) return 500 * n * (n + 1);
  return 5_050_000 + 10 * (((n - 1) * n * (2 * n - 1)) / 6 - 328_350);
}

export function xpMaximo(semTeto = false): number {
  return xpParaNivel(nivelMaximo(semTeto));
}

export function nivelPorXp(xp: number, semTeto = false): number {
  const total = Number.isFinite(xp) ? xp : 0;
  const maximo = nivelMaximo(semTeto);
  let nivel = 0;
  while (nivel < maximo && xpParaNivel(nivel + 1) <= total) nivel++;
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

export function progressoNivel(xpBruto: number, semTeto = false): ProgressoNivel {
  const xp = Math.max(Math.trunc(Number.isFinite(xpBruto) ? xpBruto : 0), 0);
  const nivel = nivelPorXp(xp, semTeto);
  if (nivel >= nivelMaximo(semTeto)) {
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
