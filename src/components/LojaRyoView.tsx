"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArteItemRyo, corCategoriaRyo } from "@/components/ArteItemRyo";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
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
import { MoedaRyoBot } from "@/components/MoedaRyo";
import "./loja-ryo.css";

/** Moeda Ryō do bot (nota verde). Não usa o ícone do S Ryō, para as moedas não se confundirem. */
const Ryo = MoedaRyoBot;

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

type OrdemRyo = "" | "asc" | "desc" | "nome";

function semAcento(t: string) {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

/** "Tecnica" e "Tecnicas" são a mesma categoria: junta singular/plural e acento. */
function chaveCategoria(c: string) {
  return semAcento(c).replace(/s$/, "");
}

const NOME_CATEGORIA: Record<string, string> = {
  "arma ninja": "Armas Ninja",
  armadura: "Armaduras",
  consumivel: "Consumíveis",
  taijutsu: "Taijutsu",
  tecnica: "Técnicas",
  upgrade: "Upgrades",
  substancia: "Substâncias",
  suporte: "Suporte",
  item: "Itens",
  outro: "Outros",
};

function rotuloCategoria(c: string) {
  return NOME_CATEGORIA[chaveCategoria(c)] ?? c;
}

/**
 * Seções da Loja de Ryō no site (decisão do dono em 15/12/2026): o bot tem várias categorias,
 * aqui elas se juntam em três. Só muda a exibição; o bot continua com as categorias dele.
 *   Substância = Consumível/Substância · Suporte = Técnica(s)/Suporte · Item = o resto.
 */
type GrupoRyo = "item" | "substancia" | "suporte";
const GRUPOS_RYO: { chave: GrupoRyo; nome: string; cor: string }[] = [
  { chave: "item", nome: "Item", cor: "#D9402B" },
  { chave: "substancia", nome: "Substância", cor: "#2F8F6B" },
  { chave: "suporte", nome: "Suporte", cor: "#6B3FA0" },
];

function grupoRyo(c: string): GrupoRyo {
  const k = chaveCategoria(c);
  if (k === "consumivel" || k === "substancia") return "substancia";
  if (k === "tecnica" || k === "suporte") return "suporte";
  return "item";
}

function dadosGrupo(g: string) {
  return GRUPOS_RYO.find((x) => x.chave === g) ?? GRUPOS_RYO[0];
}

/** `abas`: o seletor S-Ryo / Ryo, mostrado ao lado de "Todos os itens" (igual à loja de S-Ryo). */
export function LojaRyoView({ abas }: { abas?: ReactNode }) {
  const { autenticado } = useApp();
  const [itens, setItens] = useState<ItemRyo[] | null>(null);
  const [conta, setConta] = useState<ContaRyo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("");
  const [ordem, setOrdem] = useState<OrdemRyo>("");
  const [aberto, setAberto] = useState<ItemRyo | null>(null);

  const aplicar = (r: Awaited<ReturnType<typeof lerLojaRyo>>) => {
    if (!r.ok) {
      setErro(r.mensagem ?? "Não conseguimos ler a Loja de Ryō agora.");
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

  // Chips: os grupos que têm itens, na ordem Item → Substância → Suporte.
  const categorias = useMemo(() => {
    const presentes = new Set((itens ?? []).map((i) => grupoRyo(i.categoria)));
    return GRUPOS_RYO.filter((g) => presentes.has(g.chave)).map((g) => [g.chave, g.nome] as [string, string]);
  }, [itens]);

  const filtrados = useMemo(() => {
    const q = semAcento(busca);
    const lista = (itens ?? []).filter((i) => {
      if (categoria && grupoRyo(i.categoria) !== categoria) return false;
      if (q && !semAcento(`${i.nome} ${i.descricao ?? ""} ${i.id}`).includes(q)) return false;
      return true;
    });
    if (ordem === "asc") lista.sort((a, b) => a.valor - b.valor);
    else if (ordem === "desc") lista.sort((a, b) => b.valor - a.valor);
    else if (ordem === "nome") lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return lista;
  }, [busca, categoria, itens, ordem]);

  // Sem filtro de categoria e na ordem padrão: separa em seções por categoria (como "Arma Ninja").
  const grupos = useMemo(() => {
    if (categoria || ordem) return [["", filtrados] as [string, ItemRyo[]]];
    const mapa = new Map<string, ItemRyo[]>();
    for (const i of filtrados) {
      const k = grupoRyo(i.categoria);
      const lista = mapa.get(k) ?? [];
      lista.push(i);
      mapa.set(k, lista);
    }
    return GRUPOS_RYO.filter((g) => mapa.has(g.chave)).map((g) => [g.chave, mapa.get(g.chave)!] as [string, ItemRyo[]]);
  }, [categoria, filtrados, ordem]);

  return (
    <div className="loja-ryo">
      <div className="ev-head-row" style={{ alignItems: "center", marginBottom: 8 }}>
        <div className="sec-h" style={{ flex: 1, marginBottom: 0 }}>
          <h2>
            <NarutoText>Todos os itens</NarutoText>
          </h2>
          <span className="brush" aria-hidden="true" />
        </div>
        {abas}
      </div>

      {erro ? (
        <div className="empty" role="alert">
          <b>
            <NarutoText>A Loja de Ryō não respondeu</NarutoText>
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
          Carregando a Loja de Ryō…
        </p>
      ) : itens.length === 0 ? (
        <div className="empty" role="status">
          <b>
            <NarutoText>Nenhum item à venda por enquanto</NarutoText>
          </b>
          Quando a staff cadastrar itens de Ryō no bot (<code>!additem</code>), eles aparecem aqui.
        </div>
      ) : (
        <>
          <div className="tools">
            <div className="search">
              <label className="field">
                <span className="sr">Buscar na Loja de Ryo</span>
                <SwIcon name="i-search" />
                <input
                  type="search"
                  placeholder="Buscar por nome ou ID"
                  autoComplete="off"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </label>
              <label>
                <span className="sr">Ordenar</span>
                <select value={ordem} onChange={(e) => setOrdem(e.target.value as OrdemRyo)}>
                  <option value="">Por categoria</option>
                  <option value="asc">Menor preço</option>
                  <option value="desc">Maior preço</option>
                  <option value="nome">Nome (A–Z)</option>
                </select>
              </label>
            </div>

            <div className="chips" role="group" aria-label="Categorias da Loja de Ryo">
              <button
                type="button"
                className="chip"
                data-som="ui_clique"
                aria-pressed={categoria === ""}
                onClick={() => setCategoria("")}
              >
                <NarutoText>Todos</NarutoText>
              </button>
              {categorias.map(([k, rotulo]) => (
                <button
                  key={k}
                  type="button"
                  className="chip ryo-chip"
                  data-som="ui_clique"
                  aria-pressed={categoria === k}
                  style={{ "--rc": dadosGrupo(k).cor } as CSSProperties}
                  onClick={() => setCategoria(k)}
                >
                  <i aria-hidden="true" />
                  <NarutoText>{rotulo}</NarutoText>
                </button>
              ))}
            </div>
          </div>

          <div className="ryo-result">
            <p className="result" aria-live="polite">
              Mostrando {filtrados.length} de {itens.length} {itens.length === 1 ? "item" : "itens"} · pagos em Ryō
              (troque S Ryō no Discord com <code>!converter</code>, 1 S Ryō = 100 Ryō)
            </p>
            {conta ? (
              <span className="ryo-saldo-pill" aria-label={`Seu saldo: ${formatarRyo(conta.ryo)} Ryo`}>
                Seu saldo <Ryo /> <b>{formatarRyo(conta.ryo)}</b>
              </span>
            ) : null}
          </div>

          {filtrados.length === 0 ? (
            <div className="empty">
              <b>
                <NarutoText>Nenhum item encontrado</NarutoText>
              </b>
              Tente outra categoria ou limpe a busca.
              <br />
              <br />
              <button
                type="button"
                className="btn sec sm"
                data-som="ui_clique"
                onClick={() => {
                  setBusca("");
                  setCategoria("");
                  setOrdem("");
                }}
              >
                <NarutoText>Limpar filtros</NarutoText>
              </button>
            </div>
          ) : (
            grupos.map(([k, lista]) => (
              <section key={k || "lista"} className="ryo-sec" aria-label={k ? dadosGrupo(k).nome : "Itens"}>
                {k ? (
                  <div className="sec-h ryo-sec-h" style={{ "--rc": dadosGrupo(k).cor } as CSSProperties}>
                    <h3>
                      <NarutoText>{dadosGrupo(k).nome}</NarutoText>
                    </h3>
                    <span className="brush" aria-hidden="true" />
                    <span className="ryo-sec-n">{lista.length}</span>
                  </div>
                ) : null}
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

/** Thumb do item: a imagem cadastrada no bot ou, sem ela, a ilustração gerada pelo nome e pela descrição. */
function ThumbRyo({ item, size }: { item: ItemRyo; size: number }) {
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

function CartaoRyo({ item, onAbrir }: { item: ItemRyo; onAbrir: () => void }) {
  const esgotado = item.a_venda && item.quantidade <= 0;
  const indisponivel = !item.a_venda;
  const baixo = !item.infinito && !esgotado && item.quantidade <= 3;
  return (
    <button
      type="button"
      className={`ofuda ryo-card${esgotado || indisponivel ? " out" : ""}`}
      style={{ "--rc": corCategoriaRyo(rotuloCategoria(item.categoria)) } as CSSProperties}
      onClick={() => {
        Sons.tocar("ui_modal_abrir", { volume: 0.65 });
        onAbrir();
      }}
      aria-label={`${item.nome}, ${rotuloCategoria(item.categoria)}, ${item.a_venda ? `${formatarRyo(item.valor)} Ryō` : "indisponível"}, ${estoqueTexto(item)}`}
    >
      {esgotado ? (
        <span className="hanko-out" aria-hidden="true">
          Esgotado
        </span>
      ) : null}
      <span className="glyph tbg">
        <ThumbRyo item={item} size={94} />
      </span>
      <span className="bd">
        <span className="rar">
          <i aria-hidden="true" />
          <NarutoText>{rotuloCategoria(item.categoria)}</NarutoText>
          <code className="ofuda-cmd">ID {item.id}</code>
        </span>
        <h3>
          <NarutoText>{item.nome}</NarutoText>
        </h3>
        {item.descricao ? <span className="ofuda-desc">{item.descricao}</span> : null}
        <span className="ryo-tags">
          <span className="ryo-tag">{usosTexto(item.usos)}</span>
          {item.requisitos.map((r, n) => (
            <span key={n} className="ryo-tag req">
              {textoRequisito(r)}
            </span>
          ))}
        </span>
        <span className="ft">
          <span className="pr">
            {item.a_venda ? (
              <>
                <Ryo /> {formatarRyo(item.valor)}
              </>
            ) : (
              "Sem preço"
            )}
          </span>
          <span className={`stk${baixo ? " low" : ""}`}>{estoqueTexto(item)}</span>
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
  const [descAberta, setDescAberta] = useState(false);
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
              <p className={`sh-desc ryo-desc${descAberta ? "" : " fechada"}`}>{item.descricao}</p>
              {item.descricao.length > 220 ? (
                <button type="button" className="ryo-desc-mais" onClick={() => setDescAberta((v) => !v)}>
                  {descAberta ? "Mostrar menos" : "Ler tudo"}
                </button>
              ) : null}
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
