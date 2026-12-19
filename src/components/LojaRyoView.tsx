"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { invalidarVitrineRyo } from "@/lib/loja-ryo-cache";
import { registrarAberturaNaLoja } from "@/lib/retorno-loja";
import { lerVitrineRyoEmCache, guardarVitrineRyo } from "@/lib/loja-ryo-cache";
import { CompraRyo, ThumbRyo } from "@/components/CompraRyo";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { formatarRyo } from "@/lib/format";
import { Sons } from "@/lib/sons";
import {
  estoqueTexto,
  rotuloCategoria,
  secaoDoItem,
  SECAO_OUTROS,
  SECOES_RYO_INICIAIS,
  type SecaoRyo,
  semAcento,
  textoRequisito,
  usosTexto,
} from "@/lib/loja-ryo";
import { lerLojaRyo, type ContaRyo, type ItemRyo } from "@/app/loja/ryo-actions";
import { MoedaRyoBot } from "@/components/MoedaRyo";
import "./loja-ryo.css";

/** Moeda Ryō do bot. Não usa o ícone do S Ryō, para as moedas não se confundirem. */
const Ryo = MoedaRyoBot;

type OrdemRyo = "" | "asc" | "desc" | "nome";
const CHAVE_ROLAGEM_RYO = "sw3-loja-ryo-rolagem";
const EditorItemRyo = dynamic(() => import("@/components/staff/EditorItemRyo").then((m) => m.EditorItemRyo), { ssr: false });
const EditorMoedaRyo = dynamic(() => import("@/components/staff/EditorMoedaRyo").then((m) => m.EditorMoedaRyo), { ssr: false });
const SecoesRyoStaff = dynamic(() => import("@/components/staff/SecoesRyoStaff").then((m) => m.SecoesRyoStaff), { ssr: false });

/** `abas`: o seletor S-Ryo / Ryo, mostrado ao lado de "Todos os itens" (igual à loja de S-Ryo). */
export function LojaRyoView({ abas }: { abas?: ReactNode }) {
  // Voltando da página do item em menos de 1 min: usa a vitrine já lida (sem outra consulta).
  // Compra e edição da staff apagam esse cache. (Componente só do navegador: ssr false na /loja.)
  const [cacheInicial] = useState(lerVitrineRyoEmCache);
  const [itens, setItens] = useState<ItemRyo[] | null>(cacheInicial?.itens ?? null);
  const [conta, setConta] = useState<ContaRyo | null>(cacheInicial?.conta ?? null);
  const [secoesBanco, setSecoes] = useState<SecaoRyo[] | null>(cacheInicial?.secoes ?? null);
  const secoes = secoesBanco ?? SECOES_RYO_INICIAIS;
  const [editandoSecoes, setEditandoSecoes] = useState(false);
  const [editandoMoeda, setEditandoMoeda] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const router = useRouter();
  const { isAdmin, mostrarToast } = useApp();
  const [criando, setCriando] = useState(false);
  // Busca, categoria e ordem ficam na URL (rq, rcat, rord): o "Voltar para a loja" da página do
  // item volta com os mesmos filtros e na mesma rolagem.
  const params = useSearchParams();
  const [busca, setBuscaEstado] = useState(() => params.get("rq") ?? "");
  // rcat = id da seção (seção que não existe mais simplesmente não filtra nada útil; o chip "Todos" limpa)
  const [categoria, setCategoriaEstado] = useState(() => (/^-?[0-9]{1,9}$/.test(params.get("rcat") ?? "") ? params.get("rcat")! : ""));
  const [ordem, setOrdemEstado] = useState<OrdemRyo>(() => {
    const o = params.get("rord");
    return o === "asc" || o === "desc" || o === "nome" ? o : "";
  });
  const gravarNaUrl = (chave: string, valor: string) => {
    const url = new URL(window.location.href);
    if (valor) url.searchParams.set(chave, valor);
    else url.searchParams.delete(chave);
    window.history.replaceState(window.history.state, "", url);
  };
  const setBusca = (v: string) => { setBuscaEstado(v); gravarNaUrl("rq", v.trim()); };
  const setCategoria = (v: string) => { setCategoriaEstado(v); gravarNaUrl("rcat", v); };
  const setOrdem = (v: OrdemRyo) => { setOrdemEstado(v); gravarNaUrl("rord", v); };

  const aplicar = (r: Awaited<ReturnType<typeof lerLojaRyo>>) => {
    if (!r.ok) {
      setErro(r.mensagem ?? "Não conseguimos ler a Loja de Ryō agora.");
      return;
    }
    setErro(null);
    setItens(r.data.itens);
    setConta(r.data.conta);
    setSecoes(r.data.secoes);
    guardarVitrineRyo(r.data);
  };
  const carregar = () => lerLojaRyo().then(aplicar);

  useEffect(() => {
    if (cacheInicial) return;
    let vivo = true;
    lerLojaRyo().then((r) => {
      if (vivo) aplicar(r);
    });
    return () => {
      vivo = false;
    };
  }, [cacheInicial]);

  // Rolagem guardada ao abrir um item: restaurada quando a lista aparece.
  const carregada = itens !== null;
  useEffect(() => {
    if (!carregada) return;
    try {
      const dados = sessionStorage.getItem(CHAVE_ROLAGEM_RYO);
      if (!dados) return;
      const pos: { query: string; y: number } = JSON.parse(dados);
      if (pos.query !== window.location.search || !Number.isFinite(pos.y)) return;
      // Ao voltar pelo histórico, o roteador ainda mexe na rolagem logo depois: reaplica por
      // ~1 s, e para assim que a pessoa rolar por conta própria.
      let parar = false;
      const esquecer = () => {
        try {
          sessionStorage.removeItem(CHAVE_ROLAGEM_RYO);
        } catch {
          // ignora
        }
      };
      const pararAoMexer = () => { parar = true; esquecer(); };
      const opcoes = { passive: true, once: true } as const;
      window.addEventListener("wheel", pararAoMexer, opcoes);
      window.addEventListener("touchstart", pararAoMexer, opcoes);
      window.addEventListener("keydown", pararAoMexer, opcoes);
      const aplicar = () => {
        if (!parar && Math.abs(window.scrollY - pos.y) > 2) window.scrollTo({ top: pos.y, behavior: "instant" });
      };
      const frame = requestAnimationFrame(aplicar);
      const timers = [120, 300, 600, 1000].map((ms) => window.setTimeout(aplicar, ms));
      // Só esquece a posição depois de aplicada (o modo estrito do React roda o efeito duas vezes).
      timers.push(window.setTimeout(esquecer, 1100));
      return () => {
        cancelAnimationFrame(frame);
        timers.forEach((t) => window.clearTimeout(t));
        window.removeEventListener("wheel", pararAoMexer);
        window.removeEventListener("touchstart", pararAoMexer);
        window.removeEventListener("keydown", pararAoMexer);
      };
    } catch {
      // sem sessionStorage: os filtros continuam na URL
    }
  }, [carregada]);

  // Seção de cada item (pela categoria do bot; sem seção = seção padrão ou "Outros").
  const secaoDe = useMemo(() => {
    const mapa = new Map<string, SecaoRyo>();
    for (const i of itens ?? []) mapa.set(i.id, secaoDoItem(i.categoria, secoes));
    return mapa;
  }, [itens, secoes]);

  // Chips e seções: só as que têm itens, na ordem escolhida pela staff.
  const secoesComItens = useMemo(() => {
    const ids = new Set([...secaoDe.values()].map((s) => s.id));
    return [...secoes, SECAO_OUTROS].filter((s) => ids.has(s.id));
  }, [secaoDe, secoes]);

  const filtrados = useMemo(() => {
    const q = semAcento(busca);
    const lista = (itens ?? []).filter((i) => {
      if (categoria && String(secaoDe.get(i.id)?.id) !== categoria) return false;
      if (q && !semAcento(`${i.nome} ${i.descricao ?? ""} ${i.id}`).includes(q)) return false;
      return true;
    });
    if (ordem === "asc") lista.sort((a, b) => a.valor - b.valor);
    else if (ordem === "desc") lista.sort((a, b) => b.valor - a.valor);
    else if (ordem === "nome") lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return lista;
  }, [busca, categoria, itens, ordem, secaoDe]);

  const grupos = useMemo((): [SecaoRyo | null, ItemRyo[]][] => {
    if (categoria || ordem) return [[null, filtrados]];
    return secoesComItens
      .map((s) => [s, filtrados.filter((i) => secaoDe.get(i.id)?.id === s.id)] as [SecaoRyo, ItemRyo[]])
      .filter(([, l]) => l.length > 0);
  }, [categoria, filtrados, ordem, secaoDe, secoesComItens]);

  const categoriasDoBot = useMemo(
    () => [...new Set((itens ?? []).map((i) => i.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [itens],
  );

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
          Nenhum item cadastrado.
          {isAdmin ? (
            <>
              <br />
              <br />
              <button type="button" className="btn sm" onClick={() => setCriando(true)}>
                <NarutoText>Novo item</NarutoText>
              </button>
            </>
          ) : null}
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
              {secoesComItens.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  className="chip ryo-chip"
                  data-som="ui_clique"
                  aria-pressed={categoria === String(sec.id)}
                  style={{ "--rc": sec.cor } as CSSProperties}
                  onClick={() => setCategoria(String(sec.id))}
                >
                  <i aria-hidden="true" />
                  <NarutoText>{sec.nome}</NarutoText>
                </button>
              ))}
              {isAdmin ? (
                <>
                  <button type="button" className="chip ryo-chip-editar" onClick={() => setEditandoSecoes(true)}>
                    <SwIcon name="i-edit" />
                    <NarutoText>Seções</NarutoText>
                  </button>
                  <button type="button" className="chip ryo-chip-editar" onClick={() => setEditandoMoeda(true)}>
                    <Ryo />
                    <NarutoText>Moeda</NarutoText>
                  </button>
                </>
              ) : null}
            </div>
          </div>

          <div className="ryo-result">
            <p className="result" aria-live="polite">
              {filtrados.length} de {itens.length} {itens.length === 1 ? "item" : "itens"}
            </p>
            <span style={{ display: "inline-flex", gap: 10, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
            {isAdmin ? (
              <button type="button" className="btn sm" onClick={() => setCriando(true)}>
                <SwIcon name="i-plus" />
                <NarutoText>Novo item</NarutoText>
              </button>
            ) : null}
            {conta ? (
              <span className="ryo-saldo-pill" aria-label={`Seu saldo: ${formatarRyo(conta.ryo)} Ryo`}>
                Seu saldo <Ryo /> <b>{formatarRyo(conta.ryo)}</b>
              </span>
            ) : null}
            </span>
          </div>

          {filtrados.length === 0 ? (
            <div className="empty">
              <b>
                <NarutoText>Nenhum item encontrado</NarutoText>
              </b>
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
            grupos.map(([sec, lista]) => (
              <section key={sec?.id ?? "lista"} className="ryo-sec" aria-label={sec ? sec.nome : "Itens"}>
                {sec ? (
                  <div className="sec-h ryo-sec-h" style={{ "--rc": sec.cor } as CSSProperties}>
                    <h3>
                      <NarutoText>{sec.nome}</NarutoText>
                    </h3>
                    <span className="brush" aria-hidden="true" />
                    <span className="ryo-sec-n">{lista.length}</span>
                  </div>
                ) : null}
                <div className="sw-grid">
                  {lista.map((i) => (
                    <CartaoRyo key={i.id} item={i} cor={secaoDe.get(i.id)?.cor ?? SECAO_OUTROS.cor} />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}

      {editandoMoeda ? <EditorMoedaRyo fechar={() => setEditandoMoeda(false)} /> : null}
      {editandoSecoes ? (
        <SecoesRyoStaff
          secoes={secoesBanco ?? []}
          categoriasDoBot={categoriasDoBot}
          fechar={() => setEditandoSecoes(false)}
          mudou={() => {
            invalidarVitrineRyo();
            void carregar();
          }}
        />
      ) : null}

      {criando ? (
        <EditorItemRyo
          item={null}
          categorias={categoriasDoBot}
          fechar={() => setCriando(false)}
          concluido={(r) => {
            setCriando(false);
            invalidarVitrineRyo();
            if ("mudou" in r) {
              mostrarToast(r.mensagem, { erro: true });
              return;
            }
            mostrarToast("Item criado.");
            router.push(`/loja/ryo/${r.id}`);
          }}
        />
      ) : null}
    </div>
  );
}

function CartaoRyo({ item, cor }: { item: ItemRyo; cor: string }) {
  const esgotado = item.a_venda && item.quantidade <= 0;
  const indisponivel = !item.a_venda;
  const baixo = !item.infinito && !esgotado && item.quantidade <= 3;
  return (
    <Link
      href={`/loja/ryo/${encodeURIComponent(item.id)}`}
      className={`ofuda ryo-card${esgotado || indisponivel ? " out" : ""}`}
      style={{ "--rc": cor } as CSSProperties}
      onClick={(e) => {
        Sons.tocar("ui_modal_abrir", { volume: 0.65 });
        try {
          sessionStorage.setItem(CHAVE_ROLAGEM_RYO, JSON.stringify({ query: window.location.search, y: window.scrollY }));
        } catch {
          // sem sessionStorage: volta ao topo, com os filtros da URL
        }
        registrarAberturaNaLoja(new URL(e.currentTarget.href).pathname);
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
    </Link>
  );
}

