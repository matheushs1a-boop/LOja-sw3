"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";
import { ArteItemRyo, corCategoriaRyo } from "@/components/ArteItemRyo";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { ThumbItem } from "@/components/ThumbItem";
import { MoedaRyoBot } from "@/components/MoedaRyo";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import { Sons } from "@/lib/sons";
import { dadosGrupo, grupoRyo, rotuloCategoria, textoRequisito, usosTexto } from "@/lib/loja-ryo";
import { comprarItemRyo, type ContaRyo, type ItemRyo } from "@/app/loja/ryo-actions";
import "./loja-ryo.css";

/** Moeda Ryō do bot (nota verde). Não usa o ícone do S Ryō, para as moedas não se confundirem. */
const Ryo = MoedaRyoBot;

/** Thumb do item: a imagem cadastrada no bot ou, sem ela, a ilustração gerada pelo nome e pela descrição. */
export function ThumbRyo({ item, size }: { item: ItemRyo; size: number }) {
  return (
    <ThumbItem
      src={item.imagem}
      alt={item.nome}
      size={size}
      moldura
      fallback={<ArteItemRyo nome={item.nome} descricao={item.descricao} categoria={item.categoria} />}
    />
  );
}

export function CompraRyo({
  item,
  conta,
  autenticado,
  fechar,
  concluida,
  naPaginaDoItem = false,
}: {
  item: ItemRyo;
  conta: ContaRyo | null;
  autenticado: boolean;
  fechar: () => void;
  concluida: (saldoRyo: number) => void;
  /** Aberto pela página do item: não mostra o "Ver mais" (a página já tem tudo). */
  naPaginaDoItem?: boolean;
}) {
  const [quantidade, setQuantidade] = useState(1);
  const [comprando, setComprando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ quantidade: number; total: number; codigo: string } | null>(null);
  const chave = useRef<string | undefined>(undefined);
  const enviando = useRef(false);

  const esgotado = item.quantidade <= 0;
  const maximo = Math.max(1, Math.min(99, item.infinito ? 99 : item.quantidade));
  const total = item.valor * quantidade;
  const saldo = conta?.ryo ?? 0;
  // Sem conta (visitante) não há saldo para comparar: o botão já pede o login.
  const falta = conta ? Math.max(0, total - saldo) : 0;
  const quantidadeInvalida = !Number.isInteger(quantidade) || quantidade < 1 || quantidade > maximo;
  const bloqueado = !item.a_venda || esgotado || quantidadeInvalida || falta > 0 || !conta;

  const mudarQuantidade = (q: number) => {
    setQuantidade(q);
    setErro(null);
    chave.current = undefined;
  };

  const confirmar = async () => {
    if (enviando.current || bloqueado) return;
    enviando.current = true;
    setComprando(true);
    setErro(null);
    Sons.tocar("ui_clique");
    try {
      chave.current ??= criarChaveIdempotencia();
      const r = await comprarItemRyo({ item_id: item.id, quantidade, chave: chave.current });
      if (!r.ok) {
        Sons.tocar(/insuficiente/i.test(r.mensagem ?? "") ? "loja_saldo_insuficiente" : "ui_erro");
        setErro(r.mensagem ?? "Não foi possível concluir a compra.");
        return;
      }
      Sons.tocar("loja_comprar");
      setFeito({ quantidade: r.data.quantidade, total: r.data.total, codigo: r.data.codigo });
      concluida(r.data.saldo_ryo);
    } catch {
      Sons.tocar("ui_erro");
      setErro("Não foi possível confirmar o pedido. Tente de novo: a mesma compra não é cobrada duas vezes.");
    } finally {
      enviando.current = false;
      setComprando(false);
    }
  };

  return (
    <BottomSheet aberto tituloId="compraRyoTitulo" onFechar={fechar}>
      {feito ? (
        <div className="done">
          <div className="stamp" aria-hidden="true">
            済
          </div>
          <h2 id="compraRyoTitulo">
            <NarutoText>Compra concluída</NarutoText>
          </h2>
          <p>
            <strong>
              {feito.quantidade} × {item.nome}
            </strong>{" "}
            no seu inventário do bot. Total pago: <Ryo /> {formatarRyo(feito.total)} Ryō · código{" "}
            <code>{feito.codigo}</code>.
          </p>
          <div className="acts">
            <button type="button" className="btn" data-focus="" onClick={fechar}>
              <NarutoText>Continuar na loja</NarutoText>
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="sh-head">
            <div className="sh-art tbs" style={{ "--rc": corCategoriaRyo(rotuloCategoria(item.categoria)) } as CSSProperties}>
              <ThumbRyo item={item} size={98} />
            </div>
            <div>
              <h2 id="compraRyoTitulo">
                <NarutoText>{item.nome}</NarutoText>
              </h2>
              <p className="rar" style={{ "--rc": corCategoriaRyo(rotuloCategoria(item.categoria)) } as CSSProperties}>
                <i aria-hidden="true" />
                Loja de Ryō · {dadosGrupo(grupoRyo(item.categoria)).nome} · {rotuloCategoria(item.categoria)} · ID {item.id}
              </p>
            </div>
          </div>

          {item.descricao ? (
            <div className="ryo-desc-box">
              <p className="sh-desc ryo-desc fechada">{item.descricao}</p>
              {naPaginaDoItem ? null : (
                <Link href={`/loja/ryo/${encodeURIComponent(item.id)}`} className="ryo-desc-mais" onClick={fechar}>
                  Ver mais
                </Link>
              )}
            </div>
          ) : null}

          <div className="compra-quantidade">
            <label htmlFor="compraRyoQtd">Quantidade</label>
            <div className="compra-quantidade-controles" role="group" aria-label="Quantidade de itens">
              <button
                type="button"
                className="compra-quantidade-ajuste"
                aria-label="Diminuir quantidade"
                disabled={comprando || quantidade <= 1}
                onClick={() => mudarQuantidade(Math.max(1, quantidade - 1))}
              >
                <span aria-hidden="true">↓</span>
              </button>
              <input
                id="compraRyoQtd"
                type="number"
                inputMode="numeric"
                min={1}
                max={maximo}
                step={1}
                value={quantidade || ""}
                disabled={comprando || maximo <= 1}
                onChange={(e) => mudarQuantidade(e.target.value === "" ? 0 : Number(e.target.value))}
                onBlur={() => {
                  if (quantidadeInvalida) mudarQuantidade(Math.min(maximo, Math.max(1, Math.trunc(quantidade) || 1)));
                }}
              />
              <button
                type="button"
                className="compra-quantidade-ajuste"
                aria-label="Aumentar quantidade"
                disabled={comprando || quantidade >= maximo}
                onClick={() => mudarQuantidade(Math.min(maximo, quantidade + 1))}
              >
                <span aria-hidden="true">↑</span>
              </button>
            </div>
          </div>

          <dl className="ledger recibo" aria-live="polite">
            <div>
              <dt>Preço por unidade</dt>
              <dd>
                <Ryo /> {formatarRyo(item.valor)} Ryō
              </dd>
            </div>
            <div className="recibo-total">
              <dt>Total</dt>
              <dd>
                <Ryo /> {formatarRyo(total)} Ryō
              </dd>
            </div>
            {conta ? (
              <>
                <div>
                  <dt>Seu saldo</dt>
                  <dd>
                    <Ryo /> {formatarRyo(saldo)} Ryō
                  </dd>
                </div>
                <div>
                  <dt>Saldo depois da compra</dt>
                  <dd className={falta > 0 ? "neg" : "ok"}>
                    <Ryo /> {falta > 0 ? `Faltam ${formatarRyo(falta)} Ryō` : `${formatarRyo(saldo - total)} Ryō`}
                  </dd>
                </div>
              </>
            ) : null}
            <div>
              <dt>Uso</dt>
              <dd>{usosTexto(item.usos)}</dd>
            </div>
            <div>
              <dt>Estoque</dt>
              <dd>{item.infinito ? "∞" : esgotado ? "Esgotado" : item.quantidade}</dd>
            </div>
            {item.requisitos.length > 0 ? (
              <div>
                <dt>Requisitos</dt>
                <dd>{item.requisitos.map(textoRequisito).join(" · ")}</dd>
              </div>
            ) : null}
            {item.disponivel_ate ? (
              <div>
                <dt>À venda até</dt>
                <dd>{formatarDataBrasilia(item.disponivel_ate)}</dd>
              </div>
            ) : null}
          </dl>

          {erro ? (
            <p className="field-err" role="alert" style={{ marginBottom: 12, textAlign: "center" }}>
              {erro}
            </p>
          ) : null}

          <div className="acts">
            <button type="button" className="btn sec" onClick={fechar} disabled={comprando}>
              <NarutoText>Voltar</NarutoText>
            </button>
            {!autenticado ? (
              <a href={`/auth/discord?next=${encodeURIComponent(naPaginaDoItem ? `/loja/ryo/${item.id}` : "/loja?loja=ryo")}`} className="btn" data-focus="">
                <NarutoText>Entrar com Discord</NarutoText>
              </a>
            ) : (
              <button type="button" className="btn" data-focus="" disabled={bloqueado || comprando} onClick={confirmar}>
                {comprando ? (
                  <NarutoText>Comprando...</NarutoText>
                ) : !item.a_venda ? (
                  <NarutoText>Indisponível</NarutoText>
                ) : esgotado ? (
                  <NarutoText>Esgotado</NarutoText>
                ) : !conta ? (
                  <NarutoText>Conta sem Discord</NarutoText>
                ) : falta > 0 ? (
                  <>
                    <NarutoText>Faltam</NarutoText> <Ryo /> {formatarRyo(falta)}
                  </>
                ) : quantidadeInvalida ? (
                  <NarutoText>Ajuste a quantidade</NarutoText>
                ) : (
                  <>
                    <NarutoText>Comprar por</NarutoText> <Ryo /> {formatarRyo(total)}
                  </>
                )}
              </button>
            )}
          </div>

          <p className="hint">
            {falta > 0
              ? "Converta S Ryō em Ryō no Discord com !converter (1 S Ryō = 100 Ryō)."
              : "O item vai para o inventário do bot. Use-o pelos comandos do RP."}
          </p>
        </>
      )}
    </BottomSheet>
  );
}
