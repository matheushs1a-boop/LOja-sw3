"use client";

import type { CSSProperties } from "react";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import {
  calcularPrecoExibicao,
  formatarRyo,
  RARIDADE_LABEL,
} from "@/lib/format";
import type { ItemLoja } from "@/types";

export interface ItemCardProps {
  item: ItemLoja;
  descontoCupom?: number;
  onSelecionar: (item: ItemLoja) => void;
}

export function ItemCard({
  item,
  descontoCupom = 0,
  onSelecionar,
}: ItemCardProps) {
  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const ilimitado = item.estoque === null;
  const esgotado = !ilimitado && item.estoque === 0;
  const estoqueBaixo = !ilimitado && !esgotado && (item.estoque ?? 0) <= 3;

  return (
    <button
      type="button"
      className={`ofuda r-${item.raridade}${esgotado ? " out" : ""}`}
      style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
      onClick={() => onSelecionar(item)}
      aria-label={`${item.nome}, ${RARIDADE_LABEL[item.raridade]}, ${formatarRyo(precoFinal)} Ryō${esgotado ? ", esgotado" : ""}`}
    >
      {item.descontoEvento ? (
        <span className="off">−{item.descontoEvento}%</span>
      ) : null}

      <span className="glyph">
        <SwIcon name={item.icone} className="" />
      </span>

      <span className="bd">
        <span className="rar">
          <i aria-hidden="true" />
          <NarutoText>{RARIDADE_LABEL[item.raridade]}</NarutoText>
        </span>
        <h3>
          <NarutoText>{item.nome}</NarutoText>
        </h3>
        <span className="ft">
          <span className="pr">
            {precoFinal !== item.preco ? (
              <s>{formatarRyo(item.preco)}</s>
            ) : null}
            両 {formatarRyo(precoFinal)}
          </span>
          <span className={`stk${estoqueBaixo ? " low" : ""}`}>
            {ilimitado
              ? "Disponível"
              : esgotado
                ? "Esgotado"
                : estoqueBaixo
                  ? `Restam ${item.estoque}`
                  : `${item.estoque} em estoque`}
          </span>
        </span>
      </span>
    </button>
  );
}
