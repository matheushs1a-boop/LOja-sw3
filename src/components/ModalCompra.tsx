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
  const { autenticado, modoSupabase, cupomAtivo, executarCompra, usuarioAtual } = useApp();
  const [confirmado, setConfirmado] = useState<{ preview: boolean; quantidade: number; total: number } | null>(null);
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
  const pagoSryo = Math.min(Math.max(Math.trunc(saldo), 0), total);
  const pagoStoken = total - pagoSryo;
  const saldoDepois = saldo - pagoSryo;
  const stokenDepois = saldoStoken - pagoStoken;
  const ilimitado = item.estoque === null;
  const esgotado = item.estoque === 0;
  const faltam = Math.max(0, pagoStoken - Math.max(Math.trunc(saldoStoken), 0));
  const saldoInsuficiente = autenticado && faltam > 0;
  const bloqueado = !compraPendente && (indisponivel || quantidadeInvalida || saldoInsuficiente);
  const fechar = () => { if (!enviando.current && !compraPendente) onFechar(); };

  const handleConfirmar = async () => {
    if (enviando.current || bloqueado) return;
    enviando.current = true;
    setErroCompra(null);
    setComprando(true);
    try {
      chaveIdempotenciaRef.current ??= criarChaveIdempotencia();
      onConfirmarCompra?.(item);
      const res = await executarCompra(item, quantidade, chaveIdempotenciaRef.current);
      setCompraPendente(false);
      if (!res.ok) {
        setErroCompra(res.mensagem ?? "Não foi possível concluir a compra.");
        return;
      }
      setConfirmado({ preview: Boolean(res.modoPreview), quantidade, total: res.compra?.total ?? total });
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
              {!confirmado.preview
                ? "Compra concluída"
                : "Solicitação visual registrada"}
            </NarutoText>
          </h2>
          <p>
            {!confirmado.preview ? (
              <>
                <strong>{confirmado.quantidade} × {item.nome}</strong> no inventário.
                {" "}Total pago: 両 {formatarRyo(confirmado.total)}.
                {" "}{tipoGiro ? "Abra o inventário para usar os giros." : "A staff recebeu a nota de entrega no RP."}
              </>
            ) : (
              <>
                Prévia da confirmação de <strong>{confirmado.quantidade} × {item.nome}</strong>. Com o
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
              <NarutoText>{tipoGiro && !confirmado.preview ? "Ver giros no inventário" : "Ver inventário"}</NarutoText>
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
              <ThumbItem src={item.imagemUrl} alt={item.nome} size={64} />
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

          <p className="sh-desc">{formatarResumoItem(item)}</p>

          {autenticado ? (
            <div className="pg-saldos" aria-label="Seus saldos disponíveis">
              <span className={pagoSryo > 0 ? "on" : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/arte/s-ryo.webp" alt="" aria-hidden="true" className="sryo-ic" width={18} height={18} />
                <span>{formatarRyo(saldo)}</span>
                <small>S Ryō</small>
              </span>
              <span className={pagoStoken > 0 ? "on" : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/arte/s-token.webp" alt="" aria-hidden="true" className="sryo-ic" width={18} height={18} />
                <span>{formatarRyo(saldoStoken)}</span>
                <small>S Token</small>
              </span>
            </div>
          ) : null}

          <div className="compra-quantidade">
            <label htmlFor="compraQuantidade">Quantidade</label>
            <select
              id="compraQuantidade"
              value={quantidade}
              disabled={comprando || compraPendente || indisponivel || maximo <= 1}
              onChange={(event) => {
                setQuantidade(Number(event.target.value));
                setErroCompra(null);
                chaveIdempotenciaRef.current = undefined;
              }}
            >
              {Array.from({ length: Math.max(maximo, quantidade) }, (_, indice) => (
                <option key={indice + 1} value={indice + 1} disabled={indice + 1 > maximo}>
                  {indice + 1}
                </option>
              ))}
            </select>
          </div>

          <dl className="ledger recibo" aria-live="polite">
            <div>
              <dt>Preço por unidade</dt>
              <dd>両 {formatarRyo(precoFinal)}</dd>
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
                両 {formatarRyo(total)}
              </dd>
            </div>
            {autenticado ? (
              <>
                <div>
                  <dt>Seu saldo</dt>
                  <dd>
                    両 {formatarRyo(saldo)} S Ryō · {formatarRyo(saldoStoken)} S Token
                  </dd>
                </div>
                {pagoStoken > 0 && !saldoInsuficiente ? (
                  <div>
                    <dt>Pagamento</dt>
                    <dd>
                      {formatarRyo(pagoSryo)} S Ryō + {formatarRyo(pagoStoken)} S Token
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>Saldo depois da compra</dt>
                  <dd className={saldoInsuficiente ? "neg" : "ok"}>
                    {saldoInsuficiente
                      ? `Faltam 両 ${formatarRyo(faltam)}`
                      : `両 ${formatarRyo(saldoDepois)} S Ryō · ${formatarRyo(stokenDepois)} S Token`}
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
            {modoSupabase && !autenticado ? (
              <a href="/auth/login" className="btn" data-focus="">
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
                <NarutoText>
                  {comprando
                    ? "Comprando..."
                    : compraPendente
                      ? "Confirmar pedido"
                      : esgotado
                      ? "Esgotado"
                      : saldoInsuficiente
                        ? `Faltam 両 ${formatarRyo(faltam)}`
                        : quantidadeInvalida
                          ? "Ajuste a quantidade"
                          : `Comprar por 両 ${formatarRyo(total)}`}
                </NarutoText>
              </button>
            )}
          </div>

          <p className="hint">
            {esgotado
              ? "Este item voltará quando a staff repor o estoque."
              : saldoInsuficiente
                ? "Ganhe Ryō em missões e eventos do servidor."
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
