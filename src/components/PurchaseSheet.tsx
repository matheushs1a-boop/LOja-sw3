"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useStore } from "@/context/StoreContext";
import { SwIcon } from "@/components/Icons";
import { calcItemPrice, formatRyo, RARITY_LABEL } from "@/lib/format";

interface PurchaseSheetProps {
  itemId: number | null;
  onClose: () => void;
}

export function PurchaseSheet({ itemId, onClose }: PurchaseSheetProps) {
  const { items, saldo, desconto, buyItem } = useStore();
  const [purchasedName, setPurchasedName] = useState<string | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const item = itemId !== null ? items.find((x) => x.id === itemId) ?? null : null;

  useEffect(() => {
    setPurchasedName(null);
  }, [itemId]);

  useEffect(() => {
    if (itemId === null) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const timer = setTimeout(() => {
      const target =
        sheetRef.current?.querySelector<HTMLElement>("[data-focus]") ??
        sheetRef.current?.querySelector<HTMLElement>("button, a, input");
      target?.focus();
    }, 30);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [itemId, onClose]);

  if (itemId === null || (!item && !purchasedName)) return null;

  const handleBuy = () => {
    if (!item) return;
    const ok = buyItem(item.id);
    if (ok) {
      setPurchasedName(item.nome);
      setTimeout(() => {
        sheetRef.current?.querySelector<HTMLElement>("a.btn, button.btn")?.focus();
      }, 30);
    }
  };

  const finalPrice = item ? calcItemPrice(item, desconto) : 0;
  const after = saldo - finalPrice;
  const out = item ? item.estoque === 0 : false;
  const falta = after < 0;

  return (
    <div
      className="scrim"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shTitle"
      >
        <div className="grab" aria-hidden="true" />

        {purchasedName ? (
          <div className="done">
            <div className="stamp" aria-hidden="true">
              済
            </div>
            <h2 id="shTitle">Compra concluída</h2>
            <p>
              {purchasedName} já está no seu inventário. A staff vai entregar o
              item no RP.
            </p>
            <div className="acts">
              <button type="button" className="btn sec" onClick={onClose}>
                Continuar comprando
              </button>
              <Link href="/perfil" className="btn" onClick={onClose}>
                Ver inventário
              </Link>
            </div>
          </div>
        ) : item ? (
          <>
            <div className="sh-head">
              <div
                className="sh-art"
                style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
              >
                <SwIcon name={item.icone} className="" />
              </div>
              <div>
                <h2 id="shTitle">{item.nome}</h2>
                <p
                  className="rar"
                  style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
                >
                  <i aria-hidden="true" />
                  {RARITY_LABEL[item.raridade]}, {item.categoria.toLowerCase()}
                </p>
              </div>
            </div>

            <p className="sh-desc">{item.descricao}</p>

            <dl className="ledger">
              <div>
                <dt>Preço</dt>
                <dd>
                  {finalPrice !== item.preco ? (
                    <s
                      style={{
                        color: "var(--txt-3)",
                        fontWeight: 400,
                        marginRight: 6,
                      }}
                    >
                      {formatRyo(item.preco)}
                    </s>
                  ) : null}
                  両 {formatRyo(finalPrice)}
                </dd>
              </div>
              <div>
                <dt>Seu saldo</dt>
                <dd>両 {formatRyo(saldo)}</dd>
              </div>
              <div>
                <dt>Saldo depois da compra</dt>
                <dd className={falta ? "neg" : "ok"}>両 {formatRyo(after)}</dd>
              </div>
              <div>
                <dt>Estoque</dt>
                <dd>{out ? "Esgotado" : item.estoque}</dd>
              </div>
            </dl>

            <div className="acts">
              <button type="button" className="btn sec" onClick={onClose}>
                Voltar
              </button>
              <button
                type="button"
                className="btn"
                data-focus=""
                disabled={out || falta}
                onClick={handleBuy}
              >
                {out
                  ? "Esgotado"
                  : falta
                    ? `Faltam 両 ${formatRyo(-after)}`
                    : `Comprar por 両 ${formatRyo(finalPrice)}`}
              </button>
            </div>

            <p className="hint">
              {out
                ? "Este item voltará quando a staff repor o estoque."
                : falta
                  ? "Ganhe Ryō em missões e eventos do servidor."
                  : "A staff entrega o item no RP depois da compra."}
            </p>
            <p className="hint" style={{ marginTop: 6 }}>
              <Link
                href={`/item/${item.id}`}
                onClick={onClose}
                style={{ textDecoration: "underline", color: "var(--txt-2)" }}
              >
                Abrir página completa do item
              </Link>
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
