"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { gerarFrameFrenetico, type CaractereCorrompido } from "@/lib/garganta";
import type { GargantaEfeitoTexto } from "@/types";

function assinarMovimentoReduzido(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function lerMovimentoReduzido(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface TextoCorrompidoProps {
  texto: string;
  modo: GargantaEfeitoTexto;
  className?: string;
  velocidadeMs?: number;
}

/**
 * Renderiza texto com corrupção visual da Garganta:
 * - normal: texto padrão na estética P&B
 * - borrado: texto borrado, tremendo e falhando com fantasma duplo
 * - frenetico: letras invertendo, trocando de posição e mutando freneticamente
 *   (ex.: "Pão" -> "pA0" -> "B4O" -> "ãPo")
 */
export function TextoCorrompido({
  texto,
  modo,
  className = "",
  velocidadeMs = 95,
}: TextoCorrompidoProps) {
  const [frame, setFrame] = useState<CaractereCorrompido[]>(() =>
    Array.from(texto).map((ch) => ({
      ch,
      flipX: false,
      flipY: false,
      shiftY: 0,
      blur: false,
      dim: false,
    })),
  );

  const reduzido = useSyncExternalStore(assinarMovimentoReduzido, lerMovimentoReduzido, () => false);

  useEffect(() => {
    if (modo !== "frenetico" || reduzido) return;
    let ativo = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = () => {
      if (!ativo) return;
      if (!document.hidden) {
        setFrame(gerarFrameFrenetico(texto));
      }
      const jitter = Math.max(55, velocidadeMs + Math.floor((Math.random() - 0.5) * 65));
      timer = setTimeout(tick, jitter);
    };

    tick();
    return () => {
      ativo = false;
      if (timer) clearTimeout(timer);
    };
  }, [modo, texto, velocidadeMs, reduzido]);

  if (modo === "normal") {
    return <span className={className}>{texto}</span>;
  }

  if (modo === "borrado") {
    return (
      <span className={`gg-txt-borrado ${className}`} data-txt={texto}>
        <span className="sr">{texto}</span>
        <span aria-hidden="true" className="gg-txt-borrado-vis">
          {texto}
        </span>
      </span>
    );
  }

  // Movimento reduzido: sem o loop de letras mutando, só o texto parado.
  if (reduzido) {
    return <span className={`gg-txt-frenetico ${className}`}>{texto}</span>;
  }

  return (
    <span className={`gg-txt-frenetico ${className}`}>
      <span className="sr">{texto}</span>
      <span aria-hidden="true" className="gg-txt-frenetico-vis">
        {frame.map((c, idx) => {
          const transforms: string[] = [];
          if (c.flipX) transforms.push("scaleX(-1)");
          if (c.flipY) transforms.push("scaleY(-1)");
          if (Math.abs(c.shiftY) > 0.2) transforms.push(`translateY(${c.shiftY.toFixed(1)}px)`);
          return (
            <span
              key={idx}
              className={`gg-ch${c.blur ? " is-blur" : ""}${c.dim ? " is-dim" : ""}`}
              style={transforms.length ? { transform: transforms.join(" ") } : undefined}
            >
              {c.ch}
            </span>
          );
        })}
      </span>
    </span>
  );
}
