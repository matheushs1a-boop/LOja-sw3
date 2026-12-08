"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { Sons } from "@/lib/sons";

export interface BottomSheetProps {
  aberto: boolean;
  tituloId: string;
  onFechar: () => void;
  children: React.ReactNode;
  /** "gaveta" abre como painel lateral; "modal" abre centralizado amplo. */
  variante?: "sheet" | "gaveta" | "modal";
  /** Classe extra no painel (ex.: largura maior). */
  className?: string;
  /** false: o conteúdo tem sons próprios (ex.: pergaminho, lootbox) e o "puf"/dobra não tocam. */
  som?: boolean;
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
  variante = "sheet",
  className,
  som = true,
}: BottomSheetProps) {
  const { registrarSheetAberta } = useApp();
  const [montado, setMontado] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const ultimoFocoRef = useRef<HTMLElement | null>(null);
  const onFecharRef = useRef(onFechar);
  const somRef = useRef(som);

  useEffect(() => {
    somRef.current = som;
  }, [som]);

  useEffect(() => {
    onFecharRef.current = onFechar;
  }, [onFechar]);

  useEffect(() => {
    setMontado(true);
  }, []);

  useEffect(() => {
    if (!aberto) return;

    const liberarInerte = registrarSheetAberta();
    if (somRef.current) Sons.tocar("ui_modal_abrir");
    ultimoFocoRef.current = document.activeElement as HTMLElement | null;

    const jaTravado = document.body.style.position === "fixed";
    const scrollAntes = window.scrollY || window.pageYOffset || 0;
    const prevPos = document.body.style.position;
    const prevTop = document.body.style.top;
    const prevLeft = document.body.style.left;
    const prevRight = document.body.style.right;
    const prevOverflow = document.body.style.overflow;

    if (!jaTravado) {
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollAntes}px`;
      document.body.style.left = "0";
      document.body.style.right = "0";
    }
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
        onFecharRef.current();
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
      if (!jaTravado) {
        document.body.style.position = prevPos;
        document.body.style.top = prevTop;
        document.body.style.left = prevLeft;
        document.body.style.right = prevRight;
        window.scrollTo(0, scrollAntes);
      }
      liberarInerte();
      // Fechou: a dobra de papel cala se a ação deu certo e já tocou o som dela.
      if (somRef.current) Sons.tocar("ui_modal_fechar", { secundario: true });
      ultimoFocoRef.current?.focus({ preventScroll: true });
    };
  }, [aberto, registrarSheetAberta]);

  if (!aberto || !montado) return null;

  const scrimClasse =
    variante === "gaveta"
      ? "scrim stf-scrim-lado"
      : variante === "modal"
        ? "scrim pj-scrim"
        : "scrim";
  const painelClasse =
    variante === "gaveta"
      ? "stf-gaveta"
      : variante === "modal"
        ? "pj-modal"
        : "sheet";

  return createPortal(
    <div
      className={scrimClasse}
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div
        ref={sheetRef}
        className={[painelClasse, className].filter(Boolean).join(" ")}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
      >
        {variante === "sheet" ? <div className="grab" aria-hidden="true" /> : null}
        {children}
      </div>
    </div>,
    document.body,
  );
}
