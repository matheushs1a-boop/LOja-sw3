"use client";

import type { CSSProperties } from "react";
import { SwIcon } from "@/components/Icons";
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
      className={`ofuda ofuda-${item.raridade}${esgotado ? " out" : ""}`}
      style={
        {
          "--rc": `var(--${item.raridade})`,
          "--rc-rgb": `var(--${item.raridade}-rgb)`,
        } as CSSProperties
      }
      onClick={() => onSelecionar(item)}
      aria-label={`${item.nome}, ${RARIDADE_LABEL[item.raridade]}, ${formatarRyo(precoFinal)} Ryō${esgotado ? ", esgotado" : ""}`}
    >
      <span className="ofuda-aura" aria-hidden="true" />
      <span className="ofuda-cat">{item.categoria}</span>

      {item.descontoEvento ? (
        <span className="off">−{item.descontoEvento}%</span>
      ) : null}

      <span className="glyph">
        <span className="glyph-pedestal">
          <SwIcon name={item.icone} className="" />
        </span>
      </span>

      <span className="bd">
        <span className="rar">
          <i aria-hidden="true" />
          {RARIDADE_LABEL[item.raridade]}
        </span>
        <h3>{item.nome}</h3>
        <span className="ft">
          <span className="pr">
            {precoFinal !== item.preco ? (
              <s>{formatarRyo(item.preco)}</s>
            ) : null}
            <span className="pr-sym" aria-hidden="true">
              両
            </span>{" "}
            {formatarRyo(precoFinal)}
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
