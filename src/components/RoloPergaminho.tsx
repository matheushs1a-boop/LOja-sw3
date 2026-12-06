"use client";

import type { ReactNode } from "react";
import { NarutoText } from "@/components/NarutoText";
import type { MissaoRank, MissaoTipo } from "@/types";

export type TipoPergaminho = MissaoTipo | "tridiaria" | "semanal";

export const COR_RANK_MISSAO: Record<MissaoRank, string> = {
  D: "#0A64C3",
  C: "#4F6D63",
  B: "#C98A12",
  A: "#F4641E",
  S: "#DB241C",
};

export const COR_TXT_RANK_MISSAO: Record<MissaoRank, string> = {
  D: "#FFFFFF",
  C: "#FFFFFF",
  B: "#2B1505",
  A: "#2B1505",
  S: "#FFFFFF",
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
  if (tipo === "intermediaria" || tipo === "tridiaria") return "Missão Tridiária";
  if (tipo === "avancada" || tipo === "semanal") return "Missão Semanal";
  return "Missão Diária";
}

/**
 * Peça única do rolo do pergaminho (igual ao protótipo loja-sw3.html).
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
