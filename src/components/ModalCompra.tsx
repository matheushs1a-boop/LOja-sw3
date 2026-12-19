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
  estoqueIlimitado,
  formatarResumoItem,
  formatarRyo,
  RARIDADE_LABEL,
} from "@/lib/format";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import { LIMITES } from "@/lib/limites";
import { tipoGiroDoItem } from "@/lib/giros";
import { ITEM_TUBO_CELULAS } from "@/lib/spin-clas";
import type { ItemLoja, MoedaCompra } from "@/types";
import "./pagamento-misto.css";
import { MoedaRyo } from "@/components/MoedaRyo";
import { Sons } from "@/lib/sons";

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
  const [confirmado, setConfirmado] = useState<{ quantidade: number; pagoSryo: number; pagoStoken: number } | null>(null);
  const [moeda, setMoeda] = useState<MoedaCompra>("sryo");
  // Pagamento misto: parte do total em S Token; o resto sai em S Ryō.
  const [parteToken, setParteToken] = useState(0);
  const [quantidade, setQuantidade] = useState(1);
  const [comprando, setComprando] = useState(false);
  const [compraPendente, setCompraPendente] = useState(false);
  const [erroCompra, setErroCompra] = useState<string | null>(null);
  const chaveIdempotenciaRef = useRef<string | undefined>(undefined);
  const enviando = useRef(false);
  const avisouSemSaldo = useRef(false);

  useEffect(() => {
    if (!aberto) {
      setConfirmado(null);
      setQuantidade(1);
      setMoeda("sryo");
      setParteToken(0);
      setComprando(false);
      setCompraPendente(false);
      setErroCompra(null);
      chaveIdempotenciaRef.current = undefined;
    }
  }, [aberto, item?.id]);

  // Tentou comprar sem saldo (o botão fica bloqueado): a bolsa vazia toca uma vez por abertura.
  const semSaldoAgora = Boolean(
    aberto && item && autenticado && (() => {
      const p = calcularPrecoExibicao(item, descontoCupom) * quantidade;
      const tok = Math.max(Math.trunc(usuarioAtual?.stoken ?? 0), 0);
      const sry = Math.max(Math.trunc(saldo), 0);
      if (moeda === "stoken") return p > tok;
      if (moeda === "misto") return p > tok + sry;
      return p > sry;
    })(),
  );
  useEffect(() => {
    if (!aberto) {
      avisouSemSaldo.current = false;
      return;
    }
    if (semSaldoAgora && !avisouSemSaldo.current) {
      avisouSemSaldo.current = true;
      Sons.tocar("loja_saldo_insuficiente");
    }
  }, [aberto, semSaldoAgora]);

  if (!item) return null;

  const tipoGiro = tipoGiroDoItem(item.lethItemId);
  const ehFanmade = tipoGiro === "fanmade";
  const ehClaEscolha = tipoGiro === "cla";
  const ehEscolha = ehFanmade || ehClaEscolha;
  const tuboCelulas = item.lethItemId === ITEM_TUBO_CELULAS;
  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const total = precoFinal * quantidade;
  const maximo = Math.min(LIMITES.QUANTIDADE_COMPRA.max,
    estoqueIlimitado(item.estoque) ? Infinity : (item.estoque ?? Infinity), item.limitePorJogador ?? Infinity);
  const quantidadeInvalida = !Number.isInteger(quantidade) || quantidade < 1 || quantidade > maximo;
  const indisponivel = item.ativo === false || precoFinal <= 0;
  const saldoStoken = usuarioAtual?.stoken ?? 0;
  const usaToken = moeda === "stoken";
  const misto = moeda === "misto";
  const moedaLabel = misto ? "S Ryō ou S Token" : usaToken ? "S Token" : "S Ryō";
  const saldoSryoUtil = Math.max(Math.trunc(saldo), 0);
  const saldoStokenUtil = Math.max(Math.trunc(saldoStoken), 0);
  // Teto do controle: não passa do total nem do S Token disponível.
  const maxToken = Math.min(total, saldoStokenUtil);
  const pagoStoken = usaToken ? total : misto ? Math.min(Math.max(0, Math.trunc(parteToken)), maxToken) : 0;
  const pagoSryo = total - pagoStoken;
  const saldoDepois = saldo - pagoSryo;
  const stokenDepois = saldoStoken - pagoStoken;
  const ilimitado = estoqueIlimitado(item.estoque);
  const esgotado = item.estoque === 0;
  const faltaSryo = Math.max(0, pagoSryo - saldoSryoUtil);
  const faltaStoken = Math.max(0, pagoStoken - saldoStokenUtil);
  const saldoInsuficiente = autenticado && (faltaSryo > 0 || faltaStoken > 0);
  /** "100 S Ryō + 50 S Token", só a parte que tem valor. */
  const valores = (sryo: number, stoken: number) =>
    sryo > 0 && stoken > 0 ? (
      <>
        <MoedaRyo /> {formatarRyo(sryo)} S Ryō + <MoedaRyo token /> {formatarRyo(stoken)} S Token
      </>
    ) : stoken > 0 ? (
      <>
        <MoedaRyo token /> {formatarRyo(stoken)} S Token
      </>
    ) : (
      <>
        <MoedaRyo /> {formatarRyo(sryo)} S Ryō
      </>
    );
  const bloqueado = !compraPendente && (indisponivel || quantidadeInvalida || saldoInsuficiente);
  const fechar = () => {
    if (enviando.current) return;
    // Compra sem resposta (rede caiu): fecha e recarrega para mostrar o saldo e o inventário reais.
    const recarregar = compraPendente;
    onFechar();
    if (recarregar) window.location.reload();
  };

  const escolherMoeda = (novaMoeda: MoedaCompra) => {
    if (novaMoeda === moeda || enviando.current || compraPendente) return;
    Sons.tocar("ui_clique");
    if (novaMoeda === "misto") {
      // Começa usando o S Ryō e completa com S Token; se o S Ryō já cobre, divide ao meio.
      const complemento = Math.min(Math.max(0, total - saldoSryoUtil), maxToken);
      setParteToken(complemento > 0 ? complemento : Math.min(maxToken, Math.floor(total / 2)));
    }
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
    const novaQuantidade = Math.min(maximo, Math.max(1, Math.trunc(quantidade) + delta));
    if (novaQuantidade !== quantidade) Sons.tocar("ui_clique");
    alterarQuantidade(novaQuantidade);
  };

  const handleConfirmar = async () => {
    if (enviando.current || bloqueado) return;
    enviando.current = true;
    Sons.tocar("ui_clique");
    setErroCompra(null);
    setComprando(true);
    try {
      chaveIdempotenciaRef.current ??= criarChaveIdempotencia();
      onConfirmarCompra?.(item);
      const res = await executarCompra(item, quantidade, chaveIdempotenciaRef.current, moeda, pagoStoken);
      setCompraPendente(false);
      if (!res.ok) {
        Sons.tocar(/saldo/i.test(res.mensagem ?? "") ? "loja_saldo_insuficiente" : "ui_erro");
        setErroCompra(res.mensagem ?? "Não foi possível concluir a compra.");
        return;
      }
      // Servidor confirmou: moedas no balcão (na Garganta o Sons troca por garganta_comprar).
      Sons.tocar("loja_comprar");
      setConfirmado({
        quantidade,
        pagoSryo: res.compra ? Number(res.compra.pago_sryo) : pagoSryo,
        pagoStoken: res.compra ? Number(res.compra.pago_stoken) : pagoStoken,
      });
    } catch {
      Sons.tocar("ui_erro");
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
            {" "}Total pago: {valores(confirmado.pagoSryo, confirmado.pagoStoken)}.
            {" "}
            {ehFanmade
              ? "Gostaria de escolher sua Kekkei Fanmade agora ou guardar no inventário?"
              : ehClaEscolha
                ? "Gostaria de escolher seu clã agora ou guardar no inventário?"
                : tipoGiro
                  ? "Gostaria de girar agora ou guardar no inventário?"
                  : "A staff recebeu a nota de entrega no RP."}
          </p>
          <div className="acts">
            <button
              type="button"
              className="btn sec"
              data-focus=""
              onClick={fechar}
            >
              <NarutoText>{tipoGiro || tuboCelulas ? "Guardar no inventário" : "Continuar na loja"}</NarutoText>
            </button>
            <a
              href={
                tuboCelulas
                  ? "/perfil?girar=clas"
                  : ehEscolha
                    ? `/perfil?escolher=${tipoGiro}`
                    : tipoGiro
                      ? `/perfil?girar=${tipoGiro}`
                      : "/perfil"
              }
              className="btn"
            >
              <NarutoText>
                {ehEscolha
                  ? "Escolher agora"
                  : tipoGiro || tuboCelulas
                    ? "Girar agora"
                    : "Ver inventário"}
              </NarutoText>
            </a>
          </div>
        </div>
      ) : (
        <>
          {autenticado ? (
            <div className="pg-saldos" role="group" aria-labelledby="compraMoeda">
              <p id="compraMoeda" className="pg-saldos-label">Pagar com</p>
              <button
                type="button"
                aria-pressed={moeda === "sryo"}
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
              <button
                type="button"
                aria-pressed={misto}
                disabled={comprando || compraPendente}
                onClick={() => escolherMoeda("misto")}
              >
                <MoedaRyo />+<MoedaRyo token />
                <span>Juntar</span>
              </button>
            </div>
          ) : null}

          {autenticado && misto ? (
            <div className="pg-misto">
              <label htmlFor="pgMistoToken">
                Quanto pagar em S Token <small>(o resto sai em S Ryō)</small>
              </label>
              <div className="pg-misto-linha">
                <input
                  type="range"
                  min={0}
                  max={maxToken}
                  step={1}
                  value={pagoStoken}
                  disabled={comprando || compraPendente || maxToken === 0}
                  aria-label="Parte em S Token"
                  onChange={(e) => {
                    setParteToken(Number(e.target.value));
                    setErroCompra(null);
                    chaveIdempotenciaRef.current = undefined;
                  }}
                />
                <input
                  id="pgMistoToken"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={maxToken}
                  value={pagoStoken}
                  disabled={comprando || compraPendente}
                  onChange={(e) => {
                    setParteToken(Number(e.target.value) || 0);
                    setErroCompra(null);
                    chaveIdempotenciaRef.current = undefined;
                  }}
                />
              </div>
              <p className="pg-misto-divisao">{valores(pagoSryo, pagoStoken)}</p>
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
                <span aria-hidden="true">↓</span>
              </button>
              <input
                id="compraQuantidade"
                type="number"
                inputMode="numeric"
                min={1}
                max={maximo}
                step={1}
                value={quantidade || ""}
                disabled={comprando || compraPendente || indisponivel || maximo <= 1}
                onChange={(event) => alterarQuantidade(event.target.value === "" ? 0 : Number(event.target.value))}
                onBlur={() => {
                  if (quantidadeInvalida && maximo >= 1) {
                    alterarQuantidade(Math.min(maximo, Math.max(1, Math.trunc(quantidade))));
                  }
                }}
              />
              <button
                type="button"
                className="compra-quantidade-ajuste"
                aria-label="Aumentar quantidade"
                disabled={comprando || compraPendente || indisponivel || quantidade >= maximo}
                onClick={() => ajustarQuantidade(1)}
              >
                <span aria-hidden="true">↑</span>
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
                {misto ? valores(pagoSryo, pagoStoken) : <><MoedaRyo token={usaToken} /> {formatarRyo(total)} {moedaLabel}</>}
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
                        Faltam {valores(faltaSryo, faltaStoken)}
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
            <button type="button" className="btn sec" onClick={fechar} disabled={comprando}>
              <NarutoText>Voltar</NarutoText>
            </button>
            {!autenticado ? (
              <a href={`/auth/discord?next=${encodeURIComponent(`/loja/${item.slug || item.id}`)}`} className="btn" data-focus="">
                <NarutoText>Entrar com Discord</NarutoText>
              </a>
            ) : (
              <button
                type="button"
                className="btn"
                data-focus=""
                data-som-hover="ui_hover"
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
                    <NarutoText>Faltam</NarutoText> {valores(faltaSryo, faltaStoken)}
                  </>
                ) : quantidadeInvalida ? (
                  <NarutoText>Ajuste a quantidade</NarutoText>
                ) : (
                  <>
                    <NarutoText>Comprar por</NarutoText> {valores(pagoSryo, pagoStoken)}
                  </>
                )}
              </button>
            )}
          </div>

          <p className="hint">
            {esgotado
              ? "Este item voltará quando a staff repor o estoque."
              : saldoInsuficiente
                ? "Escolha outra moeda ou use \"Juntar\" para pagar com S Ryō e S Token."
                : ehFanmade
                  ? "Use uma unidade no inventário para escolher sua Kekkei Fanmade."
                  : ehClaEscolha
                    ? "Use uma unidade no inventário para escolher seu clã."
                    : tipoGiro
                      ? "Use os giros no inventário."
                      : "A staff entrega o item no RP depois da compra."}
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
