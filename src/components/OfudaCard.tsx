"use client";

import type { CSSProperties } from "react";
import { SwIcon } from "@/components/Icons";
import { calcItemPrice, formatRyo, RARITY_LABEL } from "@/lib/format";
import type { ShopItem } from "@/types/sw3";

interface OfudaCardProps {
  item: ShopItem;
  couponDiscount: number;
  onSelect: (id: number) => void;
}

export function OfudaCard({ item, couponDiscount, onSelect }: OfudaCardProps) {
  const finalPrice = calcItemPrice(item, couponDiscount);
  const out = item.estoque === 0;
  const lowStock = !out && item.estoque <= 3;

  return (
    <button
      type="button"
      className={`ofuda${out ? " out" : ""}`}
      style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
      onClick={() => onSelect(item.id)}
      aria-label={`${item.nome}, ${RARITY_LABEL[item.raridade]}, ${formatRyo(finalPrice)} Ryō${out ? ", esgotado" : ""}`}
    >
      <span className="hole" aria-hidden="true" />
      {item.descontoEvento ? (
        <span className="off">−{item.descontoEvento}%</span>
      ) : null}
      <span className="glyph">
        <SwIcon name={item.icone} className="" />
      </span>
      <span className="bd">
        <span className="rar">
          <i aria-hidden="true" />
          {RARITY_LABEL[item.raridade]}
        </span>
        <h3>{item.nome}</h3>
        <span className="ft">
          <span className="pr">
            {finalPrice !== item.preco ? <s>{formatRyo(item.preco)}</s> : null}
            両 {formatRyo(finalPrice)}
          </span>
          <span className={`stk${lowStock ? " low" : ""}`}>
            {out
              ? "Esgotado"
              : lowStock
                ? `Restam ${item.estoque}`
                : `${item.estoque} em estoque`}
          </span>
        </span>
      </span>
    </button>
  );
}
