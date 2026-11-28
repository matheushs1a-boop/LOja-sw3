"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";

export interface BottomSheetProps {
  aberto: boolean;
  tituloId: string;
  onFechar: () => void;
  children: React.ReactNode;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export function BottomSheet({
  aberto,
  tituloId,
  onFechar,
  children,
}: BottomSheetProps) {
  const { registrarSheetAberta } = useApp();
  const [montado, setMontado] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const ultimoFocoRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMontado(true);
  }, []);

  useEffect(() => {
    if (!aberto) return;

    const liberarInerte = registrarSheetAberta();
    ultimoFocoRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focoInicialTimer = setTimeout(() => {
      const container = sheetRef.current;
      if (!container) return;
      const preferido = container.querySelector<HTMLElement>("[data-focus]");
      if (preferido && !preferido.hasAttribute("disabled")) {
        preferido.focus();
        return;
      }
      const primeiro = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (primeiro ?? container).focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onFechar();
        return;
      }

      if (e.key === "Tab" && sheetRef.current) {
        const focaveis = Array.from(
          sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null);

        if (focaveis.length === 0) {
          e.preventDefault();
          sheetRef.current.focus();
          return;
        }

        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        const atual = document.activeElement;

        if (e.shiftKey) {
          if (atual === primeiro || !sheetRef.current.contains(atual)) {
            e.preventDefault();
            ultimo.focus();
          }
        } else if (atual === ultimo || !sheetRef.current.contains(atual)) {
          e.preventDefault();
          primeiro.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      clearTimeout(focoInicialTimer);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      liberarInerte();
      ultimoFocoRef.current?.focus();
    };
  }, [aberto, onFechar, registrarSheetAberta]);

  if (!aberto || !montado) return null;

  return createPortal(
    <div
      className="scrim"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div
        ref={sheetRef}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
      >
        <div className="grab" aria-hidden="true" />
        {children}
      </div>
    </div>,
    document.body,
  );
}
