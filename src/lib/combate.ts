// Regras do combate espelhadas de supabase/migrations/20261129000011_combate.sql.
// O banco é a fonte da verdade; isto serve para a prévia local e para a UI.
import type { EstadoRecursos, RecursoCombate } from "@/types";

export const DELTA_MAX = 9_999_999;
export const CHAVE_COMBATE_LOCAL = "sw3_combate_live_preview_v1";

/** Aplica um delta a um recurso. Dano em HP (delta < 0) consome o Escudo primeiro. */
export function aplicarRecurso<T extends EstadoRecursos>(
  estado: T,
  recurso: RecursoCombate,
  delta: number,
): T {
  const prox = { ...estado };
  if (recurso === "hp" && delta < 0) {
    const absorvido = Math.min(estado.escudo, -delta);
    prox.escudo = estado.escudo - absorvido;
    prox.hp = Math.max(0, estado.hp - (-delta - absorvido));
  } else if (recurso === "hp") {
    prox.hp = Math.min(estado.hpMax, estado.hp + delta);
  } else if (recurso === "chakra") {
    prox.chakra = Math.min(estado.chakraMax, Math.max(0, estado.chakra + delta));
  } else {
    prox.escudo = Math.min(estado.escudoMax, Math.max(0, estado.escudo + delta));
  }
  return prox;
}

export type StatusVida = "pronto" | "ferido" | "critico" | "inconsciente";

export const STATUS_VIDA_META: Record<StatusVida, { label: string }> = {
  pronto: { label: "Pronto" },
  ferido: { label: "Ferido" },
  critico: { label: "Crítico" },
  inconsciente: { label: "Inconsciente" },
};

/** > 50% Pronto · 26–50% Ferido · 1–25% Crítico · 0 Inconsciente */
export function statusVida(hp: number, hpMax: number): StatusVida {
  if (hp <= 0) return "inconsciente";
  const pct = (hp / Math.max(1, hpMax)) * 100;
  if (pct > 50) return "pronto";
  if (pct > 25) return "ferido";
  return "critico";
}

export function pct(valor: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((valor / max) * 100)));
}

export const RECURSO_LABEL: Record<RecursoCombate, string> = {
  hp: "HP",
  chakra: "Chakra",
  escudo: "Escudo",
};

export function descreverAcao(acao: string, recurso: RecursoCombate | null, delta: number | null): string {
  const v = delta === null ? "" : ` ${Math.abs(delta)}`;
  switch (acao) {
    case "dano":
      return `Dano${v}`;
    case "cura":
      return `Cura${v}`;
    case "chakra":
      return delta !== null && delta < 0 ? `Gastou${v} de Chakra` : `Recuperou${v} de Chakra`;
    case "escudo":
      return delta !== null && delta < 0 ? `Perdeu${v} de Escudo` : `Ganhou${v} de Escudo`;
    case "desfazer":
      return `Desfez ${recurso ? RECURSO_LABEL[recurso] : "ação"}`;
    case "entrada":
      return "Entrou no combate";
    case "abertura":
      return "Abriu o combate";
    case "inscricoes_fechadas":
      return "Fechou as inscrições";
    case "encerramento":
      return "Encerrou o combate";
    case "pagamento":
      return `Recebeu${v} S Ryō`;
    default:
      return acao;
  }
}

/** "HP 120 → 110 · Escudo 20 → 0" a partir de antes/depois. */
export function descreverMudanca(
  antes: Record<string, number> | null,
  depois: Record<string, number> | null,
): string {
  if (!antes || !depois) return "";
  const partes: string[] = [];
  for (const chave of ["hp", "chakra", "escudo"] as const) {
    if (chave in antes && chave in depois && antes[chave] !== depois[chave]) {
      partes.push(`${RECURSO_LABEL[chave]} ${antes[chave]} → ${depois[chave]}`);
    }
  }
  return partes.join(" · ");
}
