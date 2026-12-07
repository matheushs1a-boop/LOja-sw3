/** Spin de Clãs (migration 0045). O sorteio acontece no banco (girar_cla). */

/** Item do bot que dá um spin: "Tubo Celulas" (leth_shop_005). */
export const ITEM_TUBO_CELULAS = "005";

export interface ClaSpin {
  id: number;
  nome: string;
  cor: string;
  icone: string;
  peso: number;
  ativo: boolean;
}

export interface EstadoSpin {
  gratis: boolean;
  extras: number;
  tubos: number;
  cla: Pick<ClaSpin, "id" | "nome" | "cor" | "icone"> | null;
}

export type OrigemSpin = "gratis" | "extra" | "tubo";

export const ORIGEM_LABEL: Record<OrigemSpin, string> = {
  gratis: "Grátis",
  extra: "Spin extra",
  tubo: "Tubo Células",
};

export function spinsDisponiveis(estado: EstadoSpin): number {
  return (estado.gratis ? 1 : 0) + estado.extras + estado.tubos;
}

export function iconeEhImagem(icone: string): boolean {
  return /^\/giros\/[a-z0-9-]+\.webp$/.test(icone);
}

/** Lê o jsonb de spin_cla_estado() sem confiar no formato. */
export function lerEstadoSpin(bruto: unknown): EstadoSpin {
  const o = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);
  const c = o.cla && typeof o.cla === "object" ? (o.cla as Record<string, unknown>) : null;
  return {
    gratis: o.gratis === true,
    extras: n(o.extras),
    tubos: n(o.tubos),
    cla: c && typeof c.nome === "string"
      ? { id: n(c.id), nome: c.nome, cor: String(c.cor ?? "#c62f2f"), icone: String(c.icone ?? "") }
      : null,
  };
}
