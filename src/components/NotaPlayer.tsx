"use client";

import type { CSSProperties } from "react";
import { STATUS_NOTA_META } from "@/lib/format";
import type { NotaJogador, StatusNota } from "@/types";

export interface NotaPlayerProps {
  nota: NotaJogador;
  onAlterarStatus: (notaId: string, novoStatus: StatusNota) => void;
}

const TODOS_STATUS = Object.entries(STATUS_NOTA_META) as [
  StatusNota,
  { label: string; shortClass: "p" | "f" | "g"; color: string },
][];

export function NotaPlayer({ nota, onAlterarStatus }: NotaPlayerProps) {
  const statusAtual = STATUS_NOTA_META[nota.status];

  return (
    <div
      className="note"
      style={{ "--sc": statusAtual.color } as CSSProperties}
    >
      <p>{nota.texto}</p>
      <small>
        {nota.status === "pendente"
          ? "Criada"
          : `Marcada como ${statusAtual.label.toLowerCase()}`}{" "}
        por {nota.alteradoPor}, {nota.alteradoEm}
      </small>
      <div className="status" role="group" aria-label="Status da nota">
        {TODOS_STATUS.map(([chave, meta]) => (
          <button
            key={chave}
            type="button"
            className={meta.shortClass}
            aria-pressed={nota.status === chave}
            onClick={() => onAlterarStatus(nota.id, chave)}
          >
            {meta.label}
          </button>
        ))}
      </div>
    </div>
  );
}
