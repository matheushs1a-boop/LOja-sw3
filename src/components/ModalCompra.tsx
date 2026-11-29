"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { useApp } from "@/context/AppContext";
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
  const { autenticado, modoSupabase, cupomAtivo, executarCompra } = useApp();
  const [confirmado, setConfirmado] = useState<"real" | "preview" | null>(null);
  const [comprando, setComprando] = useState(false);
  const [erroCompra, setErroCompra] = useState<string | null>(null);
  const chaveIdempotenciaRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (aberto) {
      chaveIdempotenciaRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : undefined;
    } else {
      setConfirmado(null);
      setComprando(false);
      setErroCompra(null);
      chaveIdempotenciaRef.current = undefined;
    }
  }, [aberto, item?.id]);

  if (!item) return null;

  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const saldoDepois = saldo - precoFinal;
  const ilimitado = item.estoque === null;
  const esgotado = !ilimitado && item.estoque === 0;
  const saldoInsuficiente = autenticado && saldoDepois < 0;

  const handleConfirmar = async () => {
    if (comprando) return;
    setErroCompra(null);
    setComprando(true);
    try {
      onConfirmarCompra?.(item);
      const res = await executarCompra(item, 1, chaveIdempotenciaRef.current);
      if (!res.ok) {
        setErroCompra(res.mensagem ?? "Não foi possível concluir a compra.");
        return;
      }
      setConfirmado(res.modoPreview ? "preview" : "real");
    } finally {
      setComprando(false);
    }
  };

  return (
    <BottomSheet aberto={aberto} tituloId="modalCompraTitulo" onFechar={onFechar}>
      {confirmado ? (
        <div className="done">
          <div className="stamp" aria-hidden="true">
            済
          </div>
          <h2 id="modalCompraTitulo">
            <NarutoText>
              {confirmado === "real"
                ? "Compra concluída"
                : "Solicitação visual registrada"}
            </NarutoText>
          </h2>
          <p>
            {confirmado === "real" ? (
              <>
                <strong>{item.nome}</strong> já está no seu inventário. A staff
                recebeu a nota pendente para entregar no RP.
              </>
            ) : (
              <>
                Prévia da confirmação de <strong>{item.nome}</strong>. Com o
                Supabase configurado no <code>.env.local</code>, este botão
                executa a RPC transacional <code>comprar_item</code>.
              </>
            )}
          </p>
          <div className="acts">
            <button
              type="button"
              className="btn sec"
              data-focus=""
              onClick={onFechar}
            >
              <NarutoText>Continuar na loja</NarutoText>
            </button>
            <Link href="/perfil" className="btn" onClick={onFechar}>
              <NarutoText>Ver inventário</NarutoText>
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
              <h2 id="modalCompraTitulo">
                <NarutoText>{item.nome}</NarutoText>
              </h2>
              <p
                className="rar"
                style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
              >
                <i aria-hidden="true" />
                <NarutoText>
                  {`${RARIDADE_LABEL[item.raridade]}, ${item.categoria.toLowerCase()}`}
                </NarutoText>
              </p>
            </div>
          </div>

          <p className="sh-desc">{item.descricao}</p>

          <dl className="ledger recibo">
            <div className="recibo-total">
              <dt>Total</dt>
              <dd>
                {precoFinal !== item.preco ? (
                  <s
                    style={{
                      color: "var(--txt-3)",
                      fontWeight: 400,
                      marginRight: 6,
                      fontFamily: "var(--ui)",
                      fontSize: "0.9rem",
                    }}
                  >
                    {formatarRyo(item.preco)}
                  </s>
                ) : null}
                両 {formatarRyo(precoFinal)}
              </dd>
            </div>
            {autenticado ? (
              <>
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
              </>
            ) : null}
            <div>
              <dt>Estoque</dt>
              <dd>
                {ilimitado ? "Ilimitado" : esgotado ? "Esgotado" : item.estoque}
              </dd>
            </div>
            {item.limitePorJogador ? (
              <div>
                <dt>Limite</dt>
                <dd>{item.limitePorJogador} por ninja</dd>
              </div>
            ) : null}
          </dl>

          {descontoCupom > 0 ? (
            <div className="recibo-canhoto">
              <span>Cupom {cupomAtivo || "ativo"} (vale nesta compra)</span>
              <strong>−{descontoCupom}%</strong>
            </div>
          ) : null}

          {erroCompra ? (
            <p
              className="field-err"
              role="alert"
              style={{ marginBottom: 12, textAlign: "center" }}
            >
              {erroCompra}
            </p>
          ) : null}

          <div className="acts">
            <button type="button" className="btn sec" onClick={onFechar}>
              <NarutoText>Voltar</NarutoText>
            </button>
            {modoSupabase && !autenticado ? (
              <a href="/auth/login" className="btn" data-focus="">
                <NarutoText>Entrar com Discord</NarutoText>
              </a>
            ) : (
              <button
                type="button"
                className="btn"
                data-focus=""
                disabled={esgotado || saldoInsuficiente || comprando}
                onClick={handleConfirmar}
              >
                <NarutoText>
                  {comprando
                    ? "Comprando..."
                    : esgotado
                      ? "Esgotado"
                      : saldoInsuficiente
                        ? `Faltam 両 ${formatarRyo(-saldoDepois)}`
                        : `Comprar por 両 ${formatarRyo(precoFinal)}`}
                </NarutoText>
              </button>
            )}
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
              href={`/loja/${item.slug || item.id}`}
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
