"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { invalidarVitrineRyo } from "@/lib/loja-ryo-cache";
import { registrarAberturaNaLoja } from "@/lib/retorno-loja";
import { lerVitrineRyoEmCache, guardarVitrineRyo } from "@/lib/loja-ryo-cache";
import { corCategoriaRyo } from "@/components/ArteItemRyo";
import { CompraRyo, ThumbRyo } from "@/components/CompraRyo";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { formatarRyo } from "@/lib/format";
import { Sons } from "@/lib/sons";
import {
  GRUPOS_RYO,
  dadosGrupo,
  estoqueTexto,
  grupoRyo,
  rotuloCategoria,
  semAcento,
  textoRequisito,
  usosTexto,
} from "@/lib/loja-ryo";
import { lerLojaRyo, type ContaRyo, type ItemRyo } from "@/app/loja/ryo-actions";
import { MoedaRyoBot } from "@/components/MoedaRyo";
import "./loja-ryo.css";

/** Moeda Ryō do bot (nota verde). Não usa o ícone do S Ryō, para as moedas não se confundirem. */
const Ryo = MoedaRyoBot;

type OrdemRyo = "" | "asc" | "desc" | "nome";
const CHAVE_ROLAGEM_RYO = "sw3-loja-ryo-rolagem";
const EditorItemRyo = dynamic(() => import("@/components/staff/EditorItemRyo").then((m) => m.EditorItemRyo), { ssr: false });

/** `abas`: o seletor S-Ryo / Ryo, mostrado ao lado de "Todos os itens" (igual à loja de S-Ryo). */
export function LojaRyoView({ abas }: { abas?: ReactNode }) {
  // Voltando da página do item em menos de 1 min: usa a vitrine já lida (sem outra consulta).
  // Compra e edição da staff apagam esse cache. (Componente só do navegador: ssr false na /loja.)
  const [cacheInicial] = useState(lerVitrineRyoEmCache);
  const [itens, setItens] = useState<ItemRyo[] | null>(cacheInicial?.itens ?? null);
  const [conta, setConta] = useState<ContaRyo | null>(cacheInicial?.conta ?? null);
  const [erro, setErro] = useState<string | null>(null);
  const router = useRouter();
  const { isAdmin, mostrarToast } = useApp();
  const [criando, setCriando] = useState(false);
  // Busca, categoria e ordem ficam na URL (rq, rcat, rord): o "Voltar para a loja" da página do
  // item volta com os mesmos filtros e na mesma rolagem.
  const params = useSearchParams();
  const [busca, setBuscaEstado] = useState(() => params.get("rq") ?? "");
  const [categoria, setCategoriaEstado] = useState(() => {
    const c = params.get("rcat") ?? "";
    return GRUPOS_RYO.some((g) => g.chave === c) ? c : "";
  });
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
          Quando a staff cadastrar itens de Ryō (no bot com <code>!additem</code> ou aqui), eles aparecem aqui.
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
                    <CartaoRyo key={i.id} item={i} />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}

      {criando ? (
        <EditorItemRyo
          item={null}
          categorias={[...new Set((itens ?? []).map((i) => i.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR"))}
          fechar={() => setCriando(false)}
          concluido={(r) => {
            setCriando(false);
            invalidarVitrineRyo();
            if ("mudou" in r) {
              mostrarToast(r.mensagem, { erro: true });
              return;
            }
            mostrarToast("Item criado. Agora dá para completar a descrição, as notas e as técnicas.");
            router.push(`/loja/ryo/${r.id}`);
          }}
        />
      ) : null}
    </div>
  );
}

function CartaoRyo({ item }: { item: ItemRyo }) {
  const esgotado = item.a_venda && item.quantidade <= 0;
  const indisponivel = !item.a_venda;
  const baixo = !item.infinito && !esgotado && item.quantidade <= 3;
  return (
    <Link
      href={`/loja/ryo/${encodeURIComponent(item.id)}`}
      className={`ofuda ryo-card${esgotado || indisponivel ? " out" : ""}`}
      style={{ "--rc": corCategoriaRyo(rotuloCategoria(item.categoria)) } as CSSProperties}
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

