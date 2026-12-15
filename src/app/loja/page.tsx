"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BannerFestival } from "@/components/BannerFestival";
import { FiltroCategorias } from "@/components/FiltroCategorias";
import { ItemCard } from "@/components/ItemCard";
import { MissoesAtivasLoja } from "@/components/MissoesAtivasLoja";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { MoedaRyoBot } from "@/components/MoedaRyo";
import "@/components/loja-ryo.css";

const EditorItem = dynamic(
  () => import("@/app/admin/itens/EditorItem").then((m) => m.EditorItem),
  { ssr: false },
);
const LojaRyoView = dynamic(
  () => import("@/components/LojaRyoView").then((m) => m.LojaRyoView),
  { ssr: false },
);
const LojaNegraView = dynamic(
  () => import("@/components/garganta/LojaNegraView").then((m) => m.LojaNegraView),
  { ssr: false },
);
import {
  calcularPrecoExibicao,
  FILTROS_CATEGORIA,
  itemVisivelNaLoja,
  RARIDADE_ORDEM,
} from "@/lib/format";
import type {
  OrdenacaoLoja,
  Raridade,
} from "@/types";

const ITENS_INICIAIS = 9; // 3 fileiras de 3 colunas
const ITENS_PASSO = 6; // +2 fileiras de 3 colunas por clique
const CHAVE_ROLAGEM = "sw3-loja-rolagem";

export default function LojaPage() {
  const router = useRouter();
  const { itens, eventos, descontoCupom, catalogoIndisponivel, dentroDaGarganta, isAdmin, isAdminPainel, mostrarToast } = useApp();
  const [criandoItem, setCriandoItem] = useState(false);
  const eventoAtivo = eventos.find((e) => e.ativo) ?? null;
  const params = useSearchParams();
  const query = params.toString();
  const buscaUrl = params.get("q") ?? "";
  const [busca, setBusca] = useState(buscaUrl);
  const buscaDiferida = useDeferredValue(busca);
  const ordem = params.get("ord");
  const ordenacao: OrdenacaoLoja = ordem === "asc" || ordem === "desc" || ordem === "rar" ? ordem : "";
  const cat = params.get("cat") ?? params.get("categoria");
  const categoria = FILTROS_CATEGORIA.find((filtro) => filtro === cat) ?? "Todos";
  const rar = params.get("rar");
  const raridade = Object.hasOwn(RARIDADE_ORDEM, rar ?? "") ? (rar as Raridade) : "";
  // Duas lojas separadas: S-Ryo (catálogo do site) e Ryo (Loja de Ryo do bot). Os itens nunca se misturam.
  // A Loja de Ryo está liberada só para quem está no Modo Staff (pedido do dono, 14/12/2026);
  // o servidor e o banco conferem o cargo de novo.
  const lojaAtiva: "sryo" | "ryo" = isAdmin && params.get("loja") === "ryo" ? "ryo" : "sryo";
  const paginaParam = Number(params.get("p"));
  const pagina = Number.isSafeInteger(paginaParam) && paginaParam > 0 ? paginaParam : 1;
  const limite = Math.min(itens.length, ITENS_INICIAIS + (pagina - 1) * ITENS_PASSO);

  const atualizarFiltros = (novos: Record<string, string>, manterPagina = false) => {
    const atual = new URL(window.location.href);
    if (!manterPagina) atual.searchParams.delete("p");
    for (const [chave, valor] of Object.entries(novos)) {
      if (valor) atual.searchParams.set(chave, valor);
      else atual.searchParams.delete(chave);
    }
    window.history.replaceState(null, "", atual);
  };

  useEffect(() => {
    const buscaAtual = new URLSearchParams(window.location.search).get("q") ?? "";
    if (buscaUrl === buscaAtual) setBusca(buscaUrl);
  }, [buscaUrl]);

  useEffect(() => {
    try {
      const dados = sessionStorage.getItem(CHAVE_ROLAGEM);
      if (!dados) return;
      const posicao: { query: string; y: number } = JSON.parse(dados);
      if (posicao.query !== query || !Number.isFinite(posicao.y)) return;
      sessionStorage.removeItem(CHAVE_ROLAGEM);
      const frame = requestAnimationFrame(() => window.scrollTo({ top: posicao.y, behavior: "instant" }));
      return () => cancelAnimationFrame(frame);
    } catch {
      // A navegação continua disponível quando o navegador bloqueia sessionStorage.
    }
  }, [query]);

  const guardarRolagem = useCallback(() => {
    try {
      sessionStorage.setItem(CHAVE_ROLAGEM, JSON.stringify({ query, y: window.scrollY }));
    } catch {
      // A URL ainda preserva os filtros.
    }
  }, [query]);

  const itensVisiveis = useMemo(
    () =>
      itens.filter(itemVisivelNaLoja).map((item) => ({
        item,
        textoBusca: [item.nome, item.descricao, item.categoria, ...(item.gatilhos ?? [])]
          .join(" ")
          .toLowerCase(),
      })),
    [itens],
  );

  const itensFiltrados = useMemo(() => {
    const q = buscaDiferida.trim().toLowerCase();
    const lista: typeof itens = [];
    for (const entry of itensVisiveis) {
      const { item, textoBusca } = entry;
      if (categoria !== "Todos" && item.categoria !== categoria) continue;
      if (raridade && item.raridade !== raridade) continue;
      if (q && !textoBusca.includes(q)) continue;
      lista.push(item);
    }

    if (ordenacao === "asc") {
      return lista.sort(
        (a, b) =>
          Number(a.preco <= 0) - Number(b.preco <= 0) ||
          calcularPrecoExibicao(a, descontoCupom) -
          calcularPrecoExibicao(b, descontoCupom),
      );
    }
    if (ordenacao === "desc") {
      return lista.sort(
        (a, b) =>
          Number(a.preco <= 0) - Number(b.preco <= 0) ||
          calcularPrecoExibicao(b, descontoCupom) -
          calcularPrecoExibicao(a, descontoCupom),
      );
    }
    if (ordenacao === "rar") {
      return lista.sort(
        (a, b) => RARIDADE_ORDEM[b.raridade] - RARIDADE_ORDEM[a.raridade],
      );
    }
    return lista;
  }, [buscaDiferida, categoria, descontoCupom, itensVisiveis, ordenacao, raridade]);

  const limparFiltros = () => {
    setBusca("");
    atualizarFiltros({ cat: "", categoria: "", rar: "", q: "", ord: "" });
  };

  if (dentroDaGarganta) {
    return <LojaNegraView />;
  }

  const abas = !isAdmin ? null : (
    <div className="tabs loja-abas" role="tablist" aria-label="Lojas">
      <button
        type="button"
        role="tab"
        aria-selected={lojaAtiva === "sryo"}
        data-som="ui_clique"
        onClick={() => atualizarFiltros({ loja: "" })}
      >
        <NarutoText>Loja de S-Ryo</NarutoText>
        <span className="loja-aba-moeda">S Ryō · S Token</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={lojaAtiva === "ryo"}
        data-som="ui_clique"
        onClick={() => atualizarFiltros({ loja: "ryo" })}
      >
        <NarutoText>Loja de Ryō</NarutoText>
        <span className="loja-aba-moeda"><MoedaRyoBot /> Ryō do bot</span>
      </button>
    </div>
  );

  if (lojaAtiva === "ryo") {
    return (
      <section aria-labelledby="h-loja">
        <h1 id="h-loja" className="sr">
          Loja de Ryō
        </h1>
        {/* Mesmo topo da loja de S-Ryo: banner (agenda e cupons) e missões ativas. */}
        <BannerFestival evento={eventoAtivo} />
        <MissoesAtivasLoja />
        <LojaRyoView abas={abas} />
      </section>
    );
  }

  return (
    <section aria-labelledby="h-loja">
      <h1 id="h-loja" className="sr">
        Loja SW3
      </h1>

      <BannerFestival evento={eventoAtivo} />
      {catalogoIndisponivel ? (
        <div className="empty" role="alert">
          <b>
            <NarutoText>A loja não respondeu</NarutoText>
          </b>
          Não conseguimos ler o catálogo agora. Atualize a página em alguns instantes; se continuar, avise a staff.
        </div>
      ) : !catalogoIndisponivel && itensVisiveis.length === 0 ? (
        <div className="empty" role="status">
          <b>
            <NarutoText>Nenhum item na loja ainda</NarutoText>
          </b>
          Assim que a staff liberar itens no bot Iro, eles aparecem aqui.
        </div>
      ) : null}

      <MissoesAtivasLoja />


      <div className="ev-head-row" style={{ alignItems: "center", marginBottom: 8 }}>
        <div className="sec-h" style={{ flex: 1, marginBottom: 0 }}>
          <h2>
            <NarutoText>Todos os itens</NarutoText>
          </h2>
          <span className="brush" aria-hidden="true" />
        </div>
        {abas}
        {isAdmin ? (
          <div className="acts">
            <button type="button" className="btn sm" onClick={() => setCriandoItem(true)}>
              <SwIcon name="i-plus" />
              <NarutoText>Novo item</NarutoText>
            </button>
            {isAdminPainel ? (
              <Link href="/admin/itens" className="btn sec sm">
                <NarutoText>Gerenciar itens</NarutoText>
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>

      <FiltroCategorias
        busca={busca}
        onBuscaChange={(q) => {
          setBusca(q);
          atualizarFiltros({ q });
        }}
        ordenacao={ordenacao}
        onOrdenacaoChange={(ord) => atualizarFiltros({ ord })}
        categoriaAtiva={categoria}
        onCategoriaChange={(cat) => atualizarFiltros({ cat: cat === "Todos" ? "" : cat, categoria: "" })}
        raridadeAtiva={raridade}
        onRaridadeChange={(rar) => atualizarFiltros({ rar })}
      />

      <p className="result" aria-live="polite">
        Mostrando {Math.min(limite, itensFiltrados.length)} de{" "}
        {itensFiltrados.length}{" "}
        {itensFiltrados.length === 1 ? "item" : "itens"}
        {descontoCupom ? `, cupom de ${descontoCupom}% aplicado` : ""}
      </p>

      <div className="sw-grid">
        {itensFiltrados.length > 0 ? (
          <>
            {itensFiltrados.slice(0, limite).map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                descontoCupom={descontoCupom}
                queryVoltar={query}
                aoAbrir={guardarRolagem}
              />
            ))}
            {isAdminPainel ? (
              <Link
                href="/admin/itens"
                className="ofuda add-tile"
                aria-label="Gerenciar itens da loja (Staff)"
              >
                <span className="add-plus" aria-hidden="true">
                  +
                </span>
                <span className="add-txt">
                  <NarutoText>Gerenciar itens</NarutoText>
                </span>
              </Link>
            ) : isAdmin ? (
              // Mod não entra no /admin: o bloco abre o editor de item do Modo Staff.
              <button
                type="button"
                className="ofuda add-tile"
                aria-label="Criar novo item (Staff)"
                onClick={() => setCriandoItem(true)}
              >
                <span className="add-plus" aria-hidden="true">
                  +
                </span>
                <span className="add-txt">
                  <NarutoText>Novo item</NarutoText>
                </span>
              </button>
            ) : null}
          </>
        ) : (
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
              onClick={limparFiltros}
            >
              <NarutoText>Limpar filtros</NarutoText>
            </button>
          </div>
        )}
      </div>

      {itensFiltrados.length > limite ? (
        <div className="loja-mais-wrap">
          <div className="loja-mais-prog" aria-hidden="true">
            <i
              style={{
                width: `${Math.min(100, Math.round((limite / itensFiltrados.length) * 100))}%`,
              }}
            />
          </div>
          <button
            type="button"
            className="btn-naruto-mais"
            onClick={() => atualizarFiltros({ p: String(pagina + 1) }, true)}
          >
            <span className="nmais-hanko" aria-hidden="true">
              巻
            </span>
            <span className="nmais-txt">
              <NarutoText>
                {`Mostrar mais (+${Math.min(ITENS_PASSO, itensFiltrados.length - limite)})`}
              </NarutoText>
            </span>
            <span className="nmais-seta" aria-hidden="true">
              ↓
            </span>
          </button>
          <span className="loja-mais-info">
            Mostrando <b>{limite}</b> de <b>{itensFiltrados.length}</b> · use os
            filtros acima para achar seu estilo mais rápido
          </span>
        </div>
      ) : null}

      <details className="how" id="howBox">
        <summary>
          <h2 id="h-how">
            <NarutoText>Como funciona</NarutoText>
          </h2>
          <span className="how-chev" aria-hidden="true">
            <SwIcon name="i-down" />
          </span>
        </summary>
        <ol>
          <li>
            <span className="how-k" aria-hidden="true">一</span>
            <b>
              <NarutoText>Escolha seu equipamento</NarutoText>
            </b>
            <span>Explore armas, pergaminhos, jutsus e itens exclusivos de evento com preços em S Ryō.</span>
          </li>
          <li>
            <span className="how-k" aria-hidden="true">二</span>
            <b>
              <NarutoText>Confirme com seu saldo</NarutoText>
            </b>
            <span>Use cupons de evento e confira seu saldo final antes de fechar o pedido.</span>
          </li>
          <li>
            <span className="how-k" aria-hidden="true">三</span>
            <b>
              <NarutoText>Receba no RP pela staff</NarutoText>
            </b>
            <span>O item vai para o seu inventário e a staff recebe uma nota pendente para entregar no servidor.</span>
          </li>
        </ol>
      </details>
      {isAdmin && criandoItem ? (
        <EditorItem
          item={null}
          fechar={() => setCriandoItem(false)}
          concluido={(mensagem) => {
            setCriandoItem(false);
            mostrarToast(mensagem);
            router.refresh();
          }}
        />
      ) : null}
    </section>
  );
}
