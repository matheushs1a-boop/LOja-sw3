"use client";

import type { ReactNode } from "react";

export interface ColunaTabelaAdmin<T> {
  chave: string;
  titulo: string;
  alinhamento?: "left" | "right";
  renderizar: (linha: T) => ReactNode;
}

export interface TabelaAdminProps<T> {
  colunas: ColunaTabelaAdmin<T>[];
  linhas: T[];
  getRowKey: (linha: T) => string | number;
  onClickLinha?: (linha: T) => void;
  vazioTitulo?: string;
  vazioDescricao?: string;
  caption?: string;
}

export function TabelaAdmin<T>({
  colunas,
  linhas,
  getRowKey,
  onClickLinha,
  vazioTitulo = "Nenhum registro encontrado",
  vazioDescricao = "Não há itens para exibir no momento.",
  caption,
}: TabelaAdminProps<T>) {
  if (linhas.length === 0) {
    return (
      <div className="empty">
        <b>{vazioTitulo}</b>
        {vazioDescricao}
      </div>
    );
  }

  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        {caption ? <caption className="sr">{caption}</caption> : null}
        <thead>
          <tr>
            {colunas.map((col) => (
              <th
                key={col.chave}
                scope="col"
                style={{ textAlign: col.alinhamento ?? "left" }}
              >
                {col.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => {
            const interativa = Boolean(onClickLinha);
            return (
              <tr
                key={getRowKey(linha)}
                className={interativa ? "clickable" : undefined}
                tabIndex={interativa ? 0 : undefined}
                onClick={interativa ? () => onClickLinha?.(linha) : undefined}
                onKeyDown={
                  interativa
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onClickLinha?.(linha);
                        }
                      }
                    : undefined
                }
              >
                {colunas.map((col) => (
                  <td
                    key={col.chave}
                    style={{ textAlign: col.alinhamento ?? "left" }}
                  >
                    {col.renderizar(linha)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
