"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";

export interface ColunaStaff<T> {
  chave: string;
  titulo: string;
  alinhamento?: "left" | "right";
  /** Largura fixa (ex.: "8rem") para alinhar números perto do nome. */
  largura?: string;
  renderizar: (linha: T) => ReactNode;
  /** Se presente, o cabeçalho vira botão de ordenação. */
  ordenar?: (a: T, b: T) => number;
  /** Esconde a coluna em telas estreitas. */
  ocultarNoCelular?: boolean;
}

export interface TabelaStaffProps<T> {
  legenda: string;
  colunas: ColunaStaff<T>[];
  linhas: T[];
  chave: (linha: T) => string | number;
  aoAbrir?: (linha: T) => void;
  /** Rótulo acessível da ação de abrir a linha (ex.: "Abrir jogador"). */
  rotuloAbrir?: (linha: T) => string;
  ordemInicial?: { chave: string; direcao: "asc" | "desc" };
  vazio: ReactNode;
  /** Quantas linhas mostrar por vez antes do botão "Carregar mais" (padrão: 50). */
  porPagina?: number;
}

export function TabelaStaff<T>({
  legenda,
  colunas,
  linhas,
  chave,
  aoAbrir,
  rotuloAbrir,
  ordemInicial,
  vazio,
  porPagina = 50,
}: TabelaStaffProps<T>) {
  const [ordem, setOrdem] = useState(ordemInicial ?? null);
  const [limite, setLimite] = useState(porPagina);

  const ordenadas = useMemo(() => {
    if (!ordem) return linhas;
    const col = colunas.find((c) => c.chave === ordem.chave);
    if (!col?.ordenar) return linhas;
    const copia = [...linhas].sort(col.ordenar);
    return ordem.direcao === "desc" ? copia.reverse() : copia;
  }, [colunas, linhas, ordem]);

  if (linhas.length === 0) return <>{vazio}</>;

  const visiveis = ordenadas.slice(0, limite);
  const faltam = ordenadas.length - visiveis.length;

  return (
    <div className="stf-tabela-wrap" role="region" aria-label={legenda} tabIndex={0}>
      <table className="stf-tabela">
        <caption className="sr">{legenda}</caption>
        <colgroup>
          {colunas.map((c) => (
            <col
              key={c.chave}
              className={c.ocultarNoCelular ? "so-largo" : undefined}
              style={c.largura ? { width: c.largura } : undefined}
            />
          ))}
        </colgroup>
        <thead>
          <tr>
            {colunas.map((c) => {
              const ativa = ordem?.chave === c.chave;
              const ariaSort = ativa ? (ordem?.direcao === "asc" ? "ascending" : "descending") : undefined;
              return (
                <th
                  key={c.chave}
                  scope="col"
                  aria-sort={c.ordenar ? (ariaSort ?? "none") : undefined}
                  className={[c.alinhamento === "right" ? "dir" : "", c.ocultarNoCelular ? "so-largo" : ""].join(" ")}
                >
                  {c.ordenar ? (
                    <button
                      type="button"
                      className="stf-th-ordenar"
                      onClick={() =>
                        setOrdem((o) =>
                          o?.chave === c.chave
                            ? { chave: c.chave, direcao: o.direcao === "asc" ? "desc" : "asc" }
                            : { chave: c.chave, direcao: c.alinhamento === "right" ? "desc" : "asc" },
                        )
                      }
                    >
                      {c.titulo}
                      <span aria-hidden="true" className="stf-seta">
                        {ativa ? (ordem?.direcao === "asc" ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  ) : (
                    c.titulo
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {visiveis.map((linha) => (
            <tr
              key={chave(linha)}
              className={aoAbrir ? "abrivel" : undefined}
              onClick={
                aoAbrir
                  ? (e) => {
                      if ((e.target as HTMLElement).closest("button,a,input,select,label")) return;
                      aoAbrir(linha);
                    }
                  : undefined
              }
            >
              {colunas.map((c, i) => (
                <td
                  key={c.chave}
                  className={[c.alinhamento === "right" ? "dir num" : "", c.ocultarNoCelular ? "so-largo" : ""].join(" ")}
                >
                  <span className="stf-celula-rotulo" aria-hidden="true">{c.titulo}</span>
                  {i === 0 && aoAbrir ? (
                    <button
                      type="button"
                      className="stf-linha-abrir"
                      aria-label={rotuloAbrir?.(linha)}
                      onClick={() => aoAbrir(linha)}
                    >
                      {c.renderizar(linha)}
                    </button>
                  ) : (
                    c.renderizar(linha)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {faltam > 0 ? (
        <div className="stf-acoes" style={{ justifyContent: "center", padding: "12px 0 4px" }}>
          <button
            type="button"
            className="stf-btn sec sm"
            onClick={() => setLimite((n) => n + porPagina)}
          >
            Mostrar mais ({Math.min(faltam, porPagina)} de {faltam} restantes)
          </button>
        </div>
      ) : null}
    </div>
  );
}
