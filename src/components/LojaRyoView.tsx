"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { ThumbItem } from "@/components/ThumbItem";
import { useApp } from "@/context/AppContext";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import { Sons } from "@/lib/sons";
import {
  comprarItemRyo,
  lerLojaRyo,
  type ContaRyo,
  type ItemRyo,
  type RequisitoRyo,
} from "@/app/loja/ryo-actions";
import "./loja-ryo.css";

/** Moeda Ryo do bot (emoji RyoJ no Discord). Não usa o ícone do S Ryō, para as moedas não se confundirem. */
function Ryo() {
  return (
    <span className="ryo-ic" aria-hidden="true">
      両
    </span>
  );
}

function textoRequisito(r: RequisitoRyo) {
  if (r.tipo === "level") return `Level ${r.valor}+`;
  return r.nome ? `Cargo ${r.nome}` : "Cargo do Discord";
}

function usosTexto(usos: number) {
  if (usos === 0) return "Usos infinitos";
  return usos === 1 ? "Uso único" : `${usos} usos por unidade`;
}

function estoqueTexto(i: ItemRyo) {
  if (!i.a_venda) return "Indisponível";
  if (i.quantidade <= 0) return "Esgotado";
  if (i.infinito) return "Estoque ∞";
  return i.quantidade <= 3 ? `Restam ${i.quantidade}` : `${i.quantidade} em estoque`;
}

export function LojaRyoView() {
  const { autenticado } = useApp();
  const [itens, setItens] = useState<ItemRyo[] | null>(null);
  const [conta, setConta] = useState<ContaRyo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("Todas");
  const [aberto, setAberto] = useState<ItemRyo | null>(null);

  const aplicar = (r: Awaited<ReturnType<typeof lerLojaRyo>>) => {
    if (!r.ok) {
      setErro(r.mensagem ?? "Não conseguimos ler a Loja de Ryo agora.");
      return;
    }
    setErro(null);
    setItens(r.data.itens);
    setConta(r.data.conta);
  };
  const carregar = () => lerLojaRyo().then(aplicar);

  useEffect(() => {
    let vivo = true;
    lerLojaRyo().then((r) => {
      if (vivo) aplicar(r);
    });
    return () => {
      vivo = false;
    };
  }, []);

  const categorias = useMemo(
    () => ["Todas", ...Array.from(new Set((itens ?? []).map((i) => i.categoria))).sort((a, b) => a.localeCompare(b, "pt-BR"))],
    [itens],
  );

  const grupos = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const mapa = new Map<string, ItemRyo[]>();
    for (const i of itens ?? []) {
      if (categoria !== "Todas" && i.categoria !== categoria) continue;
      if (q && !`${i.nome} ${i.descricao ?? ""} ${i.id}`.toLowerCase().includes(q)) continue;
      const lista = mapa.get(i.categoria) ?? [];
      lista.push(i);
      mapa.set(i.categoria, lista);
    }
    return Array.from(mapa.entries()).sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [busca, categoria, itens]);

  return (
    <div className="loja-ryo">
      <div className="ryo-faixa" role="note">
        <div>
          <b>
            <NarutoText>Loja de Ryo</NarutoText>
          </b>
          <p>
            Itens pagos em <strong>Ryo</strong>, a moeda do bot Iro. Não é o mesmo que S Ryō: troque no Discord com{" "}
            <code>!converter</code> (1 S Ryō = 100 Ryo, sem volta). Os itens vão direto para o seu inventário do bot.
          </p>
        </div>
        {conta ? (
          <div className="ryo-saldo" aria-label={`Seu saldo: ${formatarRyo(conta.ryo)} Ryo`}>
            <small>Seu saldo</small>
            <strong>
              <Ryo /> {formatarRyo(conta.ryo)}
            </strong>
            <small>
              {formatarRyo(conta.sryo)} S Ryō · nível {conta.nivel}
            </small>
          </div>
        ) : null}
      </div>

      {erro ? (
        <div className="empty" role="alert">
          <b>
            <NarutoText>A Loja de Ryo não respondeu</NarutoText>
          </b>
          {erro}
          <br />
          <br />
          <button type="button" className="btn sec sm" onClick={() => void carregar()}>
            <NarutoText>Tentar de novo</NarutoText>
          </button>
        </div>
      ) : itens === null ? (
        <p className="result" role="status">
          Carregando a Loja de Ryo…
        </p>
      ) : itens.length === 0 ? (
        <div className="empty" role="status">
          <b>
            <NarutoText>Nenhum item à venda por enquanto</NarutoText>
          </b>
          Quando a staff cadastrar itens de Ryo no bot (<code>!additem</code>), eles aparecem aqui.
        </div>
      ) : (
        <>
          <div className="ryo-filtros">
            <input
              type="search"
              className="ryo-busca"
              placeholder="Buscar por nome ou ID"
              aria-label="Buscar na Loja de Ryo"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <div className="ryo-cats" role="group" aria-label="Categorias da Loja de Ryo">
              {categorias.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={categoria === c}
                  data-som="ui_clique"
                  onClick={() => setCategoria(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {grupos.length === 0 ? (
            <div className="empty">
              <b>
                <NarutoText>Nenhum item encontrado</NarutoText>
              </b>
              Tente outra categoria ou limpe a busca.
            </div>
          ) : (
            grupos.map(([cat, lista]) => (
              <section key={cat} className="ryo-sec" aria-label={cat}>
                <div className="sec-h">
                  <h2>
                    <NarutoText>{cat}</NarutoText>
                  </h2>
                  <span className="brush" aria-hidden="true" />
                </div>
                <div className="sw-grid">
                  {lista.map((i) => (
                    <CartaoRyo key={i.id} item={i} onAbrir={() => setAberto(i)} />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}

      {aberto ? (
        <CompraRyo
          item={aberto}
          conta={conta}
          autenticado={autenticado}
          fechar={() => setAberto(null)}
          concluida={(saldo) => {
            setConta((c) => (c ? { ...c, ryo: saldo } : c));
            void carregar();
          }}
        />
      ) : null}
    </div>
  );
}

function CartaoRyo({ item, onAbrir }: { item: ItemRyo; onAbrir: () => void }) {
  const esgotado = item.a_venda && item.quantidade <= 0;
  return (
    <button
      type="button"
      className={`ofuda ryo-card${esgotado ? " out" : ""}`}
      style={{ "--rc": "var(--ryo-cor)" } as CSSProperties}
      onClick={() => {
        Sons.tocar("ui_modal_abrir", { volume: 0.65 });
        onAbrir();
      }}
      aria-label={`${item.nome}, ${item.a_venda ? `${formatarRyo(item.valor)} Ryo` : "indisponível"}, ${estoqueTexto(item)}`}
    >
      {esgotado ? (
        <span className="hanko-out" aria-hidden="true">
          Esgotado
        </span>
      ) : null}
      <span className="glyph tbg">
        <ThumbItem src={item.imagem} alt={item.nome} size={94} moldura />
      </span>
      <span className="bd">
        <span className="rar">
          <i aria-hidden="true" />
          <code className="ofuda-cmd">ID {item.id}</code>
          <span className="ryo-usos">{usosTexto(item.usos)}</span>
        </span>
        <h3>
          <NarutoText>{item.nome}</NarutoText>
        </h3>
        {item.descricao ? <span className="ofuda-desc">{item.descricao}</span> : null}
        {item.requisitos.length > 0 ? (
          <small className="ryo-req">Requer: {item.requisitos.map(textoRequisito).join(" · ")}</small>
        ) : null}
        <span className="ft">
          <span className="pr">
            {item.a_venda ? (
              <>
                <Ryo /> {formatarRyo(item.valor)}
              </>
            ) : (
              "Indisponível"
            )}
          </span>
          <span className={`stk${!item.infinito && item.quantidade <= 3 ? " low" : ""}`}>{estoqueTexto(item)}</span>
        </span>
      </span>
    </button>
  );
}

function CompraRyo({
  item,
  conta,
  autenticado,
  fechar,
  concluida,
}: {
  item: ItemRyo;
  conta: ContaRyo | null;
  autenticado: boolean;
  fechar: () => void;
  concluida: (saldoRyo: number) => void;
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
  const falta = Math.max(0, total - saldo);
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
            no seu inventário do bot. Total pago: <Ryo /> {formatarRyo(feito.total)} Ryo · código{" "}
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
            <div className="sh-art tbs" style={{ "--rc": "var(--ryo-cor)" } as CSSProperties}>
              <ThumbItem src={item.imagem} alt={item.nome} size={98} moldura />
            </div>
            <div>
              <h2 id="compraRyoTitulo">
                <NarutoText>{item.nome}</NarutoText>
              </h2>
              <p className="rar" style={{ "--rc": "var(--ryo-cor)" } as CSSProperties}>
                <i aria-hidden="true" />
                Loja de Ryo · {item.categoria} · ID {item.id}
              </p>
            </div>
          </div>

          {item.descricao ? <p className="sh-desc ryo-desc">{item.descricao}</p> : null}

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
                <Ryo /> {formatarRyo(item.valor)} Ryo
              </dd>
            </div>
            <div className="recibo-total">
              <dt>Total</dt>
              <dd>
                <Ryo /> {formatarRyo(total)} Ryo
              </dd>
            </div>
            {conta ? (
              <>
                <div>
                  <dt>Seu saldo</dt>
                  <dd>
                    <Ryo /> {formatarRyo(saldo)} Ryo
                  </dd>
                </div>
                <div>
                  <dt>Saldo depois da compra</dt>
                  <dd className={falta > 0 ? "neg" : "ok"}>
                    {falta > 0 ? `Faltam ${formatarRyo(falta)} Ryo` : `${formatarRyo(saldo - total)} Ryo`}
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
              <a href={`/auth/discord?next=${encodeURIComponent("/loja?loja=ryo")}`} className="btn" data-focus="">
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
                    <NarutoText>Faltam</NarutoText> {formatarRyo(falta)} Ryo
                  </>
                ) : quantidadeInvalida ? (
                  <NarutoText>Ajuste a quantidade</NarutoText>
                ) : (
                  <>
                    <NarutoText>Comprar por</NarutoText> {formatarRyo(total)} Ryo
                  </>
                )}
              </button>
            )}
          </div>

          <p className="hint">
            {falta > 0
              ? "Converta S Ryō em Ryo no Discord com !converter (1 S Ryō = 100 Ryo)."
              : "O item vai para o inventário do bot. Use-o pelos comandos do RP."}
          </p>
        </>
      )}
    </BottomSheet>
  );
}
