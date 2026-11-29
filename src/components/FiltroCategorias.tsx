"use client";

import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { FILTROS_CATEGORIA, RARIDADE_LABEL } from "@/lib/format";
import type { FiltroCategoria, OrdenacaoLoja, Raridade } from "@/types";

export interface FiltroCategoriasProps {
  busca: string;
  onBuscaChange: (valor: string) => void;
  ordenacao: OrdenacaoLoja;
  onOrdenacaoChange: (valor: OrdenacaoLoja) => void;
  categoriaAtiva: FiltroCategoria;
  onCategoriaChange: (categoria: FiltroCategoria) => void;
  raridadeAtiva: Raridade | "";
  onRaridadeChange: (raridade: Raridade | "") => void;
}

const OPCOES_RARIDADE: [Raridade | "", string][] = [
  ["", "Todas as raridades"],
  ...(Object.entries(RARIDADE_LABEL) as [Raridade, string][]),
];

export function FiltroCategorias({
  busca,
  onBuscaChange,
  ordenacao,
  onOrdenacaoChange,
  categoriaAtiva,
  onCategoriaChange,
  raridadeAtiva,
  onRaridadeChange,
}: FiltroCategoriasProps) {
  return (
    <>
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
              onChange={(e) => onBuscaChange(e.target.value)}
            />
          </label>

          <label>
            <span className="sr">Ordenar</span>
            <select
              value={ordenacao}
              onChange={(e) =>
                onOrdenacaoChange(e.target.value as OrdenacaoLoja)
              }
            >
              <option value="">Relevância</option>
              <option value="asc">Menor preço</option>
              <option value="desc">Maior preço</option>
              <option value="rar">Raridade</option>
            </select>
          </label>
        </div>
      </div>

      <div className="chips" role="group" aria-label="Categorias">
        {FILTROS_CATEGORIA.map((cat) => (
          <button
            key={cat}
            type="button"
            className="chip"
            aria-pressed={categoriaAtiva === cat}
            onClick={() => onCategoriaChange(cat)}
          >
            <NarutoText>{cat}</NarutoText>
          </button>
        ))}
      </div>

      <div className="chips" role="group" aria-label="Raridade">
        {OPCOES_RARIDADE.map(([key, label]) => (
          <button
            key={key || "todas"}
            type="button"
            className="chip"
            aria-pressed={raridadeAtiva === key}
            onClick={() => onRaridadeChange(key)}
          >
            <NarutoText>{label}</NarutoText>
          </button>
        ))}
      </div>
    </>
  );
}
