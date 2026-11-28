"use client";

import type { ToastAcao } from "@/types";

export interface ToastProps {
  visivel: boolean;
  mensagem: string;
  erro?: boolean;
  acao?: ToastAcao;
  onFechar?: () => void;
}

export function Toast({
  visivel,
  mensagem,
  erro = false,
  acao,
  onFechar,
}: ToastProps) {
  return (
    <div
      className={`toast${visivel ? " on" : ""}${erro ? " err" : ""}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span>{mensagem}</span>
      {acao ? (
        <button
          type="button"
          className="toast-undo"
          onClick={() => {
            acao.onClick();
            onFechar?.();
          }}
        >
          {acao.label}
        </button>
      ) : null}
    </div>
  );
}
