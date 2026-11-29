"use client";

import type { ToastAcao } from "@/types";

export interface ToastProps {
  visivel: boolean;
  mensagem: string;
  erro?: boolean;
  acao?: ToastAcao;
  onFechar?: () => void;
  onPausar?: () => void;
  onRetomar?: () => void;
}

export function Toast({
  visivel,
  mensagem,
  erro = false,
  acao,
  onFechar,
  onPausar,
  onRetomar,
}: ToastProps) {
  return (
    <div
      className={`toast${visivel ? " on" : ""}${erro ? " err" : ""}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onMouseEnter={onPausar}
      onMouseLeave={onRetomar}
      onFocus={onPausar}
      onBlur={onRetomar}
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
