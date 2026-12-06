export type ExpressaoSombra =
  | "normal"
  | "cerrado"
  | "encolhido"
  | "arregalado"
  | "inclinado"
  | "sorriso"
  | "piscando"
  | "sumido";

export interface EventoEntidade {
  expressao: ExpressaoSombra;
  fala: string;
  duracaoMs?: number;
}

export function avisarEntidadeGarganta(detalhe: EventoEntidade): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<EventoEntidade>("sw3-garganta-entidade", { detail: detalhe }));
}
