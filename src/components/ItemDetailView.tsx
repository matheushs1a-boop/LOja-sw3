"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";
import { useStore } from "@/context/StoreContext";
import { SwIcon } from "@/components/Icons";
import { calcItemPrice, formatRyo, RARITY_LABEL } from "@/lib/format";

export function ItemDetailView({ id }: { id: number }) {
  const { items, saldo, desconto, buyItem } = useStore();
  const [purchased, setPurchased] = useState(false);

  const item = items.find((x) => x.id === id);

  if (!item) {
    return (
      <section>
        <div className="ph">
          <h1>Item não encontrado</h1>
          <p>Este item pode ter sido removido ou o link está incorreto.</p>
        </div>
        <Link href="/" className="btn sm">
          Voltar para a loja
        </Link>
      </section>
    );
  }

  const finalPrice = calcItemPrice(item, desconto);
  const after = saldo - finalPrice;
  const out = item.estoque === 0;
  const falta = after < 0;

  const handleBuy = () => {
    if (buyItem(item.id)) {
      setPurchased(true);
    }
  };

  return (
    <section>
      <div style={{ marginBottom: 16 }}>
        <Link href="/" className="btn sec sm">
          ← Voltar para a loja
        </Link>
      </div>

      <div className="panel" style={{ maxWidth: 560 }}>
        {purchased ? (
          <div className="done">
            <div className="stamp" aria-hidden="true">
              済
            </div>
            <h2>Compra concluída</h2>
            <p>
              {item.nome} já está no seu inventário. A staff vai entregar o item
              no RP.
            </p>
            <div className="acts">
              <Link href="/" className="btn sec">
                Continuar comprando
              </Link>
              <Link href="/perfil" className="btn">
                Ver inventário
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="sh-head">
              <div
                className="sh-art"
                style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
              >
                <SwIcon name={item.icone} className="" />
              </div>
              <div>
                <h1 style={{ fontSize: "1.45rem" }}>{item.nome}</h1>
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
              <Link href="/" className="btn sec">
                Voltar
              </Link>
              <button
                type="button"
                className="btn"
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
          </>
        )}
      </div>
    </section>
  );
}
