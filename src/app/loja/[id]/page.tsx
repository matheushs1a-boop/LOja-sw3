"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";
import { useApp } from "@/context/AppContext";
import { SwIcon } from "@/components/Icons";
import { ModalCompra } from "@/components/ModalCompra";
import {
  calcularPrecoExibicao,
  formatarRyo,
  RARIDADE_LABEL,
} from "@/lib/format";

export default function LojaItemDetalhePage({
  params,
}: {
  params: { id: string };
}) {
  const { itens, saldo, descontoCupom } = useApp();
  const [modalAberto, setModalAberto] = useState(false);

  const itemId = Number(params.id);
  const item = itens.find((x) => x.id === itemId) ?? null;

  if (!item) {
    return (
      <section>
        <div className="ph">
          <h1>Item não encontrado</h1>
          <p>Este item pode ter sido removido ou o endereço está incorreto.</p>
        </div>
        <Link href="/loja" className="btn sm">
          Voltar para a loja
        </Link>
      </section>
    );
  }

  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const saldoDepois = saldo - precoFinal;
  const esgotado = item.estoque === 0;
  const saldoInsuficiente = saldoDepois < 0;

  return (
    <section>
      <div style={{ marginBottom: 16 }}>
        <Link href="/loja" className="btn sec sm">
          ← Voltar para a loja
        </Link>
      </div>

      <div className="panel" style={{ maxWidth: 560 }}>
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
              {RARIDADE_LABEL[item.raridade]}, {item.categoria.toLowerCase()}
            </p>
          </div>
        </div>

        <p className="sh-desc">{item.descricao}</p>

        <dl className="ledger">
          <div>
            <dt>Preço</dt>
            <dd>
              {precoFinal !== item.preco ? (
                <s
                  style={{
                    color: "var(--txt-3)",
                    fontWeight: 400,
                    marginRight: 6,
                  }}
                >
                  {formatarRyo(item.preco)}
                </s>
              ) : null}
              両 {formatarRyo(precoFinal)}
            </dd>
          </div>
          <div>
            <dt>Seu saldo</dt>
            <dd>両 {formatarRyo(saldo)}</dd>
          </div>
          <div>
            <dt>Saldo depois da compra</dt>
            <dd className={saldoInsuficiente ? "neg" : "ok"}>
              両 {formatarRyo(saldoDepois)}
            </dd>
          </div>
          <div>
            <dt>Estoque</dt>
            <dd>{esgotado ? "Esgotado" : item.estoque}</dd>
          </div>
        </dl>

        <div className="acts">
          <Link href="/loja" className="btn sec">
            Voltar
          </Link>
          <button
            type="button"
            className="btn"
            disabled={esgotado || saldoInsuficiente}
            onClick={() => setModalAberto(true)}
          >
            {esgotado
              ? "Esgotado"
              : saldoInsuficiente
                ? `Faltam 両 ${formatarRyo(-saldoDepois)}`
                : `Revisar compra · 両 ${formatarRyo(precoFinal)}`}
          </button>
        </div>

        <p className="hint">
          {esgotado
            ? "Este item voltará quando a staff repor o estoque."
            : saldoInsuficiente
              ? "Ganhe Ryō em missões e eventos do servidor."
              : "A staff entrega o item no RP depois da compra."}
        </p>
      </div>

      <ModalCompra
        aberto={modalAberto}
        item={item}
        saldo={saldo}
        descontoCupom={descontoCupom}
        onFechar={() => setModalAberto(false)}
      />
    </section>
  );
}
