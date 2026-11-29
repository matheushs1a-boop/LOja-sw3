"use client";

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useApp } from "@/context/AppContext";
import { BannerFestival } from "@/components/BannerFestival";
import { FiltroCategorias } from "@/components/FiltroCategorias";
import { ItemCard } from "@/components/ItemCard";
import { ModalCompra } from "@/components/ModalCompra";
import { NarutoText } from "@/components/NarutoText";
import { SwIcon } from "@/components/Icons";
import {
  calcularPrecoExibicao,
  formatarRyo,
  RARIDADE_LABEL,
  RARIDADE_ORDEM,
} from "@/lib/format";
import type {
  FiltroCategoria,
  ItemLoja,
  OrdenacaoLoja,
  Raridade,
} from "@/types";

export default function LojaPage() {
  const { itens, saldo, descontoCupom, eventoFimMs } = useApp();
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState<OrdenacaoLoja>("");
  const [categoria, setCategoria] = useState<FiltroCategoria>("Todos");
  const [raridade, setRaridade] = useState<Raridade | "">("");
  const [itemSelecionado, setItemSelecionado] = useState<ItemLoja | null>(null);

  const destaques = useMemo(() => {
    const comDescontoOuLendario = itens.filter(
      (i) => i.descontoEvento || i.raridade === "lendario",
    );
    return (comDescontoOuLendario.length ? comDescontoOuLendario : itens).slice(
      0,
      3,
    );
  }, [itens]);

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const lista = itens.filter(
      (item) =>
        (categoria === "Todos" || item.categoria === categoria) &&
        (!raridade || item.raridade === raridade) &&
        item.nome.toLowerCase().includes(q),
    );

    if (ordenacao === "asc") {
      return [...lista].sort(
        (a, b) =>
          calcularPrecoExibicao(a, descontoCupom) -
          calcularPrecoExibicao(b, descontoCupom),
      );
    }
    if (ordenacao === "desc") {
      return [...lista].sort(
        (a, b) =>
          calcularPrecoExibicao(b, descontoCupom) -
          calcularPrecoExibicao(a, descontoCupom),
      );
    }
    if (ordenacao === "rar") {
      return [...lista].sort(
        (a, b) => RARIDADE_ORDEM[b.raridade] - RARIDADE_ORDEM[a.raridade],
      );
    }
    return lista;
  }, [busca, categoria, descontoCupom, itens, ordenacao, raridade]);

  const limparFiltros = () => {
    setCategoria("Todos");
    setRaridade("");
    setBusca("");
    setOrdenacao("");
  };

  return (
    <section aria-labelledby="h-loja">
      <h1 id="h-loja" className="sr">
        Loja SW3
      </h1>

      <BannerFestival eventoFimMs={eventoFimMs} />

      <section className="feat-wrap" aria-labelledby="h-feat">
        <div className="sec-h">
          <h2 id="h-feat">
            <NarutoText>Destaques do festival</NarutoText>
          </h2>
          <span className="brush" aria-hidden="true" />
        </div>
        <div className="feats">
          {destaques.map((item) => {
            const p = calcularPrecoExibicao(item, descontoCupom);
            return (
              <button
                key={item.id}
                type="button"
                className={`feat r-${item.raridade}`}
                style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
                onClick={() => setItemSelecionado(item)}
              >
                {item.descontoEvento ? (
                  <span className="off">−{item.descontoEvento}%</span>
                ) : null}
                <span className="fart">
                  <SwIcon name={item.icone} className="" />
                </span>
                <span className="fi">
                  <span className="rar">
                    <i aria-hidden="true" />
                    <NarutoText>{RARIDADE_LABEL[item.raridade]}</NarutoText>
                  </span>
                  <h3>
                    <NarutoText>{item.nome}</NarutoText>
                  </h3>
                  <span className="fd">{item.descricao}</span>
                  <span className="fp">
                    {p !== item.preco ? <s>{formatarRyo(item.preco)}</s> : null}
                    両 {formatarRyo(p)}
                  </span>
                  <span className="cta">Ver item →</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="sec-h" style={{ marginTop: 8 }}>
        <h2>
          <NarutoText>Todos os itens</NarutoText>
        </h2>
        <span className="brush" aria-hidden="true" />
      </div>

      <FiltroCategorias
        busca={busca}
        onBuscaChange={setBusca}
        ordenacao={ordenacao}
        onOrdenacaoChange={setOrdenacao}
        categoriaAtiva={categoria}
        onCategoriaChange={setCategoria}
        raridadeAtiva={raridade}
        onRaridadeChange={setRaridade}
      />

      <p className="result" aria-live="polite">
        {itensFiltrados.length}{" "}
        {itensFiltrados.length === 1 ? "item" : "itens"}
        {descontoCupom ? `, cupom de ${descontoCupom}% aplicado` : ""}
      </p>

      <div className="sw-grid">
        {itensFiltrados.length > 0 ? (
          itensFiltrados.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              descontoCupom={descontoCupom}
              onSelecionar={setItemSelecionado}
            />
          ))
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
              onClick={limparFiltros}
            >
              <NarutoText>Limpar filtros</NarutoText>
            </button>
          </div>
        )}
      </div>

      <section className="how" aria-labelledby="h-how">
        <h2 id="h-how">
          <NarutoText>Como funciona</NarutoText>
        </h2>
        <ol>
          <li>
            <span className="how-k" aria-hidden="true">
              選
            </span>
            <b>
              <NarutoText>Escolha o item</NarutoText>
            </b>
            <span>Filtre por categoria e raridade e veja os detalhes.</span>
          </li>
          <li>
            <span className="how-k" aria-hidden="true">
              両
            </span>
            <b>
              <NarutoText>Pague com Ryō</NarutoText>
            </b>
            <span>
              O valor sai do seu saldo na hora. Ryō vem de missões e eventos.
            </span>
          </li>
          <li>
            <span className="how-k" aria-hidden="true">
              渡
            </span>
            <b>
              <NarutoText>Receba no RP</NarutoText>
            </b>
            <span>A staff é avisada e entrega o item na próxima cena.</span>
          </li>
        </ol>
      </section>

      <ModalCompra
        aberto={itemSelecionado !== null}
        item={itemSelecionado}
        saldo={saldo}
        descontoCupom={descontoCupom}
        onFechar={() => setItemSelecionado(null)}
      />
    </section>
  );
}
