"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import {
  calcularPrecoExibicao,
  formatarRyo,
  RARIDADE_LABEL,
} from "@/lib/format";
import type { ItemLoja } from "@/types";

export interface ModalCompraProps {
  aberto: boolean;
  item: ItemLoja | null;
  saldo: number;
  descontoCupom?: number;
  onFechar: () => void;
  /**
   * Gancho para o backend (Codex) acionar a RPC transacional `comprar_item`.
   * O frontend NÃO executa lógica de compra nem altera saldo/estoque no banco.
   */
  onConfirmarCompra?: (item: ItemLoja) => void;
}

export function ModalCompra({
  aberto,
  item,
  saldo,
  descontoCupom = 0,
  onFechar,
  onConfirmarCompra,
}: ModalCompraProps) {
  const [confirmadoPreview, setConfirmadoPreview] = useState(false);

  useEffect(() => {
    if (!aberto) {
      setConfirmadoPreview(false);
    }
  }, [aberto, item?.id]);

  if (!item) return null;

  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const saldoDepois = saldo - precoFinal;
  const esgotado = item.estoque === 0;
  const saldoInsuficiente = saldoDepois < 0;

  const handleConfirmar = () => {
    onConfirmarCompra?.(item);
    setConfirmadoPreview(true);
  };

  return (
    <BottomSheet aberto={aberto} tituloId="modalCompraTitulo" onFechar={onFechar}>
      {confirmadoPreview ? (
        <div className="done">
          <div className="stamp" aria-hidden="true">
            済
          </div>
          <h2 id="modalCompraTitulo">Solicitação visual registrada</h2>
          <p>
            Prévia da tela de confirmação de <strong>{item.nome}</strong>. A
            transação real (cobrança de Ryō, baixa de estoque e entrega no
            inventário) será conectada via RPC pelo backend.
          </p>
          <div className="acts">
            <button
              type="button"
              className="btn sec"
              data-focus=""
              onClick={onFechar}
            >
              Continuar na loja
            </button>
            <Link href="/perfil" className="btn" onClick={onFechar}>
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
              <h2 id="modalCompraTitulo">{item.nome}</h2>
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
            <button type="button" className="btn sec" onClick={onFechar}>
              Voltar
            </button>
            <button
              type="button"
              className="btn"
              data-focus=""
              disabled={esgotado || saldoInsuficiente}
              onClick={handleConfirmar}
            >
              {esgotado
                ? "Esgotado"
                : saldoInsuficiente
                  ? `Faltam 両 ${formatarRyo(-saldoDepois)}`
                  : `Comprar por 両 ${formatarRyo(precoFinal)}`}
            </button>
          </div>

          <p className="hint">
            {esgotado
              ? "Este item voltará quando a staff repor o estoque."
              : saldoInsuficiente
                ? "Ganhe Ryō em missões e eventos do servidor."
                : "A staff entrega o item no RP depois da compra."}
          </p>

          <p className="hint" style={{ marginTop: 8 }}>
            <Link
              href={`/loja/${item.slug}`}
              onClick={onFechar}
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: 44,
                padding: "0 8px",
                textDecoration: "underline",
                color: "var(--txt-2)",
              }}
            >
              Ver página completa do item
            </Link>
          </p>
        </>
      )}
    </BottomSheet>
  );
}
