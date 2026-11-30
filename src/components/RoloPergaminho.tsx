"use client";

import type { ReactNode } from "react";
import { NarutoText } from "@/components/NarutoText";
import type { MissaoRank, MissaoTipo } from "@/types";

export type TipoPergaminho = MissaoTipo | "tridiaria" | "semanal";

export const COR_RANK_MISSAO: Record<MissaoRank, string> = {
  D: "#0A64C3",
  C: "#2F6B4E",
  B: "#7A5810",
  A: "#6B3FA0",
  S: "#B8322A",
};

export interface RoloPergaminhoProps {
  tipo: TipoPergaminho;
  posicao: "cima" | "baixo";
  titulo?: string;
  tamanho?: "card" | "aberto";
  children?: ReactNode;
  onTouchStart?: React.TouchEventHandler<HTMLDivElement>;
  onTouchEnd?: React.TouchEventHandler<HTMLDivElement>;
}

export function classeTipoPergaminho(tipo: TipoPergaminho): string {
  if (tipo === "intermediaria" || tipo === "tridiaria") return "t-tridiaria";
  if (tipo === "avancada" || tipo === "semanal") return "t-semanal";
  return "t-diaria";
}

export function tituloTipoPergaminho(tipo: TipoPergaminho): string {
  if (tipo === "intermediaria") return "Missão intermediária";
  if (tipo === "tridiaria") return "Missão tridiária";
  if (tipo === "avancada") return "Missão avançada";
  if (tipo === "semanal") return "Missão semanal";
  return "Missão diária";
}

/**
 * Peça única do rolo do pergaminho (§2 PROMPT_PERGAMINHO_MISSAO.md).
 * Usada tanto nos cards quanto no pergaminho aberto para garantir aparência idêntica:
 * pontas de madeira marrom, barra colorida com faixas laterais e placa creme com NarutoText.
 */
export function RoloPergaminho({
  tipo,
  posicao,
  titulo,
  tamanho = "card",
  children,
  onTouchStart,
  onTouchEnd,
}: RoloPergaminhoProps) {
  const rotulo = titulo ?? tituloTipoPergaminho(tipo);

  if (posicao === "baixo") {
    return (
      <div
        className={`perg-rolo baixo perg-tam-${tamanho}`}
        aria-hidden="true"
      >
        <div className="perg-rolo-barra" />
      </div>
    );
  }

  return (
    <div
      className={`perg-rolo cima perg-tam-${tamanho}`}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="perg-rolo-barra">
        <span className="perg-placa" aria-hidden="true">
          <NarutoText>{rotulo}</NarutoText>
        </span>
      </div>
      {children}
    </div>
  );
}
