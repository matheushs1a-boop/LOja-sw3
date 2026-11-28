"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { Countdown } from "@/components/Countdown";
import { FiltroCategorias } from "@/components/FiltroCategorias";
import { ItemCard } from "@/components/ItemCard";
import { ModalCompra } from "@/components/ModalCompra";
import { calcularPrecoExibicao, RARIDADE_ORDEM } from "@/lib/format";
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

      <div className="event">
        <div>
          <h2>Festival da Lua Rubra</h2>
          <p>
            Itens lendários com até 30% de desconto. Cada ninja pode levar um
            item único.
          </p>
        </div>
        <div className="when">
          <span className="clock">
            <Countdown alvoMs={eventoFimMs} prefixo="Termina em " />
          </span>
          <Link href="/eventos" className="btn sec sm">
            Ver evento
          </Link>
        </div>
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
            <b>Nenhum item encontrado</b>
            Tente outra categoria ou limpe a busca.
            <br />
            <br />
            <button
              type="button"
              className="btn sec sm"
              onClick={limparFiltros}
            >
              Limpar filtros
            </button>
          </div>
        )}
      </div>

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
