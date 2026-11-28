"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/context/StoreContext";
import { SwIcon } from "@/components/Icons";
import { EventCountdown } from "@/components/Countdown";
import { OfudaCard } from "@/components/OfudaCard";
import { PurchaseSheet } from "@/components/PurchaseSheet";
import {
  calcItemPrice,
  CATEGORY_FILTERS,
  RARITY_LABEL,
  RARITY_ORDER,
} from "@/lib/format";
import type { CategoryFilter, Rarity, SortOrder } from "@/types/sw3";

const RARITY_FILTERS: [Rarity | "", string][] = [
  ["", "Todas as raridades"],
  ...(Object.entries(RARITY_LABEL) as [Rarity, string][]),
];

export function ShopView() {
  const { items, desconto } = useStore();
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState<SortOrder>("");
  const [categoria, setCategoria] = useState<CategoryFilter>("Todos");
  const [raridade, setRaridade] = useState<Rarity | "">("");
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);

  const filteredItems = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const list = items.filter(
      (item) =>
        (categoria === "Todos" || item.categoria === categoria) &&
        (!raridade || item.raridade === raridade) &&
        item.nome.toLowerCase().includes(q),
    );

    if (ordenacao === "asc") {
      return [...list].sort(
        (a, b) => calcItemPrice(a, desconto) - calcItemPrice(b, desconto),
      );
    }
    if (ordenacao === "desc") {
      return [...list].sort(
        (a, b) => calcItemPrice(b, desconto) - calcItemPrice(a, desconto),
      );
    }
    if (ordenacao === "rar") {
      return [...list].sort(
        (a, b) => RARITY_ORDER[b.raridade] - RARITY_ORDER[a.raridade],
      );
    }
    return list;
  }, [busca, categoria, desconto, items, ordenacao, raridade]);

  const clearFilters = () => {
    setCategoria("Todos");
    setRaridade("");
    setBusca("");
    setOrdenacao("");
  };

  return (
    <section aria-labelledby="h-loja">
      <h1 id="h-loja" className="sr">
        Loja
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
            <EventCountdown prefix="Termina em " />
          </span>
          <Link href="/eventos" className="btn sec sm">
            Ver evento
          </Link>
        </div>
      </div>

      <div className="tools">
        <div className="search">
          <label className="field">
            <span className="sr">Buscar item</span>
            <SwIcon name="i-search" />
            <input
              type="search"
              placeholder="Buscar item"
              autoComplete="off"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <label>
            <span className="sr">Ordenar</span>
            <select
              value={ordenacao}
              onChange={(e) => setOrdenacao(e.target.value as SortOrder)}
            >
              <option value="">Relevância</option>
              <option value="asc">Menor preço</option>
              <option value="desc">Maior preço</option>
              <option value="rar">Raridade</option>
            </select>
          </label>
        </div>

        <div className="chips" role="group" aria-label="Categorias">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat}
              type="button"
              className="chip"
              aria-pressed={categoria === cat}
              onClick={() => setCategoria(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="chips" role="group" aria-label="Raridade">
          {RARITY_FILTERS.map(([key, label]) => (
            <button
              key={key || "todas"}
              type="button"
              className="chip"
              aria-pressed={raridade === key}
              onClick={() => setRaridade(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="result" aria-live="polite">
        {filteredItems.length} {filteredItems.length === 1 ? "item" : "itens"}
        {desconto ? `, cupom de ${desconto}% aplicado` : ""}
      </p>

      <div className="sw-grid">
        {filteredItems.length > 0 ? (
          filteredItems.map((item) => (
            <OfudaCard
              key={item.id}
              item={item}
              couponDiscount={desconto}
              onSelect={setSelectedItemId}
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
              onClick={clearFilters}
            >
              Limpar filtros
            </button>
          </div>
        )}
      </div>

      <PurchaseSheet
        itemId={selectedItemId}
        onClose={() => setSelectedItemId(null)}
      />
    </section>
  );
}
