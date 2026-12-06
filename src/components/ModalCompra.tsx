"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { ThumbItem } from "@/components/ThumbItem";
import { NarutoText } from "@/components/NarutoText";
import { useApp } from "@/context/AppContext";
import {
  calcularPrecoExibicao,
  formatarResumoItem,
  formatarRyo,
  RARIDADE_LABEL,
} from "@/lib/format";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import { LIMITES } from "@/lib/limites";
import { tipoGiroDoItem } from "@/lib/giros";
import type { ItemLoja, MoedaCompra } from "@/types";
import { MoedaRyo } from "@/components/MoedaRyo";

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
  const { autenticado, cupomAtivo, executarCompra, usuarioAtual } = useApp();
  const [confirmado, setConfirmado] = useState<{ quantidade: number; total: number; moeda: MoedaCompra } | null>(null);
  const [moeda, setMoeda] = useState<MoedaCompra>("sryo");
  const [quantidade, setQuantidade] = useState(1);
  const [comprando, setComprando] = useState(false);
  const [compraPendente, setCompraPendente] = useState(false);
  const [erroCompra, setErroCompra] = useState<string | null>(null);
  const chaveIdempotenciaRef = useRef<string | undefined>(undefined);
  const enviando = useRef(false);

  useEffect(() => {
    if (!aberto) {
      setConfirmado(null);
      setQuantidade(1);
      setMoeda("sryo");
      setComprando(false);
      setCompraPendente(false);
      setErroCompra(null);
      chaveIdempotenciaRef.current = undefined;
    }
  }, [aberto, item?.id]);

  if (!item) return null;

  const tipoGiro = tipoGiroDoItem(item.lethItemId);
  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const total = precoFinal * quantidade;
  const maximo = Math.min(LIMITES.QUANTIDADE_COMPRA.max,
    item.estoque ?? Infinity, item.limitePorJogador ?? Infinity);
  const quantidadeInvalida = quantidade < 1 || quantidade > maximo;
  const indisponivel = item.ativo === false || precoFinal <= 0;
  const saldoStoken = usuarioAtual?.stoken ?? 0;
  const usaToken = moeda === "stoken";
  const moedaLabel = usaToken ? "S Token" : "S Ryō";
  const pagoSryo = usaToken ? 0 : total;
  const pagoStoken = usaToken ? total : 0;
  const saldoDepois = saldo - pagoSryo;
  const stokenDepois = saldoStoken - pagoStoken;
  const ilimitado = item.estoque === null;
  const esgotado = item.estoque === 0;
  const faltam = Math.max(0, total - Math.max(Math.trunc(usaToken ? saldoStoken : saldo), 0));
  const saldoInsuficiente = autenticado && faltam > 0;
  const bloqueado = !compraPendente && (indisponivel || quantidadeInvalida || saldoInsuficiente);
  const fechar = () => { if (!enviando.current && !compraPendente) onFechar(); };

  const escolherMoeda = (novaMoeda: MoedaCompra) => {
    if (novaMoeda === moeda || enviando.current || compraPendente) return;
    setMoeda(novaMoeda);
    setErroCompra(null);
    chaveIdempotenciaRef.current = undefined;
  };

  const alterarQuantidade = (valor: number) => {
    setQuantidade(valor);
    setErroCompra(null);
    chaveIdempotenciaRef.current = undefined;
  };

  const ajustarQuantidade = (delta: number) => {
    const limite = Number.isFinite(maximo) ? maximo : LIMITES.QUANTIDADE_COMPRA.max;
    alterarQuantidade(Math.min(limite, Math.max(1, (quantidade || 0) + delta)));
  };

  const handleConfirmar = async () => {
    if (enviando.current || bloqueado) return;
    enviando.current = true;
    setErroCompra(null);
    setComprando(true);
    try {
      chaveIdempotenciaRef.current ??= criarChaveIdempotencia();
      onConfirmarCompra?.(item);
      const res = await executarCompra(item, quantidade, chaveIdempotenciaRef.current, moeda);
      setCompraPendente(false);
      if (!res.ok) {
        setErroCompra(res.mensagem ?? "Não foi possível concluir a compra.");
        return;
      }
      setConfirmado({
        quantidade,
        total: res.compra?.total ?? total,
        moeda: res.compra ? (res.compra.pago_stoken > 0 ? "stoken" : "sryo") : moeda,
      });
    } catch {
      setCompraPendente(Boolean(chaveIdempotenciaRef.current));
      setErroCompra(chaveIdempotenciaRef.current
        ? "Não foi possível confirmar o pedido. Tente novamente para consultar a mesma compra."
        : "Não foi possível iniciar a compra. Tente novamente.");
    } finally {
      enviando.current = false;
      setComprando(false);
    }
  };

  return (
    <BottomSheet aberto={aberto} tituloId="modalCompraTitulo" onFechar={fechar}>
      {confirmado ? (
        <div className="done">
          <div className="stamp" aria-hidden="true">
            済
          </div>
          <h2 id="modalCompraTitulo">
            <NarutoText>
              Compra concluída
            </NarutoText>
          </h2>
          <p>
            <strong>{confirmado.quantidade} × {item.nome}</strong> no inventário.
            {" "}Total pago: <MoedaRyo token={confirmado.moeda === "stoken"} /> {formatarRyo(confirmado.total)} {confirmado.moeda === "stoken" ? "S Token" : "S Ryō"}.
            {" "}{tipoGiro ? "Gostaria de girar agora ou guardar no inventário?" : "A staff recebeu a nota de entrega no RP."}
          </p>
          <div className="acts">
            <button
              type="button"
              className="btn sec"
              data-focus=""
              onClick={onFechar}
            >
              <NarutoText>{tipoGiro ? "Guardar no inventário" : "Continuar na loja"}</NarutoText>
            </button>
            <Link href={tipoGiro ? `/perfil?girar=${tipoGiro}` : "/perfil"} className="btn" onClick={onFechar}>
              <NarutoText>{tipoGiro ? "Girar agora" : "Ver inventário"}</NarutoText>
            </Link>
          </div>
        </div>
      ) : (
        <>
          {autenticado ? (
            <div className="pg-saldos" role="group" aria-labelledby="compraMoeda">
              <p id="compraMoeda" className="pg-saldos-label">Pagar com</p>
              <button
                type="button"
                aria-pressed={!usaToken}
                disabled={comprando || compraPendente}
                onClick={() => escolherMoeda("sryo")}
              >
                <MoedaRyo />
                <span>{formatarRyo(saldo)} <small>S Ryō</small></span>
              </button>
              <button
                type="button"
                aria-pressed={usaToken}
                disabled={comprando || compraPendente}
                onClick={() => escolherMoeda("stoken")}
              >
                <MoedaRyo token />
                <span>{formatarRyo(saldoStoken)} <small>S Token</small></span>
              </button>
            </div>
          ) : null}

          <div className="sh-head">
            <div
              className="sh-art tbs"
              style={{ "--rc": item.cor || `var(--${item.raridade})` } as CSSProperties}
            >
              <ThumbItem src={item.imagemUrl} alt={item.nome} size={98} moldura />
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
                {RARIDADE_LABEL[item.raridade]}, {item.categoria.toLowerCase()}
              </p>
            </div>
          </div>

          <p className="sh-desc">{formatarResumoItem(item)}</p>

          <div className="compra-quantidade">
            <label htmlFor="compraQuantidade">Quantidade</label>
            <div className="compra-quantidade-controles" role="group" aria-label="Quantidade de itens">
              <button
                type="button"
                className="compra-quantidade-ajuste"
                aria-label="Diminuir quantidade"
                disabled={comprando || compraPendente || indisponivel || quantidade <= 1}
                onClick={() => ajustarQuantidade(-1)}
              >
                −
              </button>
              <input
                id="compraQuantidade"
                type="number"
                inputMode="numeric"
                min={1}
                max={Number.isFinite(maximo) ? maximo : LIMITES.QUANTIDADE_COMPRA.max}
                step={1}
                value={quantidade || ""}
                disabled={comprando || compraPendente || indisponivel || maximo <= 1}
                onChange={(event) => alterarQuantidade(event.target.value === "" ? 0 : Number(event.target.value))}
                onBlur={() => {
                  const limite = Number.isFinite(maximo) ? maximo : LIMITES.QUANTIDADE_COMPRA.max;
                  alterarQuantidade(Math.min(limite, Math.max(1, quantidade || 1)));
                }}
              />
              <button
                type="button"
                className="compra-quantidade-ajuste"
                aria-label="Aumentar quantidade"
                disabled={comprando || compraPendente || indisponivel || quantidade >= maximo}
                onClick={() => ajustarQuantidade(1)}
              >
                +
              </button>
            </div>
          </div>

          <dl className="ledger recibo" aria-live="polite">
            <div>
              <dt>Preço por unidade</dt>
              <dd><MoedaRyo token={usaToken} /> {formatarRyo(precoFinal)} {moedaLabel}</dd>
            </div>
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
                    {formatarRyo(item.preco * quantidade)}
                  </s>
                ) : null}
                <MoedaRyo token={usaToken} /> {formatarRyo(total)} {moedaLabel}
              </dd>
            </div>
            {autenticado ? (
              <>
                <div>
                  <dt>Seu saldo</dt>
                  <dd>
                    <MoedaRyo /> {formatarRyo(saldo)} S Ryō · <MoedaRyo token /> {formatarRyo(saldoStoken)} S Token
                  </dd>
                </div>
                <div>
                  <dt>Saldo depois da compra</dt>
                  <dd className={saldoInsuficiente ? "neg" : "ok"}>
                    {saldoInsuficiente ? (
                      <>
                        Faltam <MoedaRyo token={usaToken} /> {formatarRyo(faltam)} {moedaLabel}
                      </>
                    ) : (
                      <>
                        <MoedaRyo /> {formatarRyo(saldoDepois)} S Ryō · <MoedaRyo token /> {formatarRyo(stokenDepois)} S Token
                      </>
                    )}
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
            <button type="button" className="btn sec" onClick={fechar} disabled={comprando || compraPendente}>
              <NarutoText>Voltar</NarutoText>
            </button>
            {!autenticado ? (
              <a href="/auth/discord" className="btn" data-focus="">
                <NarutoText>Entrar com Discord</NarutoText>
              </a>
            ) : (
              <button
                type="button"
                className="btn"
                data-focus=""
                disabled={bloqueado || comprando}
                onClick={handleConfirmar}
              >
                {comprando ? (
                  <NarutoText>Comprando...</NarutoText>
                ) : compraPendente ? (
                  <NarutoText>Confirmar pedido</NarutoText>
                ) : esgotado ? (
                  <NarutoText>Esgotado</NarutoText>
                ) : saldoInsuficiente ? (
                  <>
                    <NarutoText>Faltam</NarutoText> <MoedaRyo token={usaToken} /> {formatarRyo(faltam)} {moedaLabel}
                  </>
                ) : quantidadeInvalida ? (
                  <NarutoText>Ajuste a quantidade</NarutoText>
                ) : (
                  <>
                    <NarutoText>Comprar por</NarutoText> <MoedaRyo token={usaToken} /> {formatarRyo(total)} {moedaLabel}
                  </>
                )}
              </button>
            )}
          </div>

          <p className="hint">
            {esgotado
              ? "Este item voltará quando a staff repor o estoque."
              : saldoInsuficiente
                ? "Escolha outra moeda se você tiver saldo suficiente."
                : tipoGiro ? "Use os giros no inventário." : "A staff entrega o item no RP depois da compra."}
          </p>

          {!comprando && !compraPendente ? <p className="hint" style={{ marginTop: 8 }}>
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
          </p> : null}
        </>
      )}
    </BottomSheet>
  );
}
