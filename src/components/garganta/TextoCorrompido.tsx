"use client";

import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  gerarFrameFreneticoDetalhado,
  gerarFrameFreneticoEstatico,
  type CaractereCorrompido,
  type IntensidadeFrenetico,
} from "@/lib/garganta";
import type { GargantaEfeitoTexto } from "@/types";

function assinarMovimentoReduzido(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function lerMovimentoReduzido(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function criarFrameLimpo(texto: string): CaractereCorrompido[] {
  return Array.from(texto).map((ch) => ({
    ch,
    flipX: false,
    flipY: false,
    rot: 0,
    shiftX: 0,
    shiftY: 0,
    scale: 1,
    blur: false,
    dim: false,
    fantasma: false,
    inverso: false,
  }));
}

type SegmentoVisual =
  | { tipo: "espaco"; ch: string }
  | { tipo: "palavra"; itens: CaractereCorrompido[] };

/** Agrupa em palavras (máx. 16 chars por bloco) para quebrar linha só entre palavras. */
function agruparSegmentos(chars: CaractereCorrompido[]): SegmentoVisual[] {
  const segs: SegmentoVisual[] = [];
  let atual: CaractereCorrompido[] = [];

  const fecharPalavra = () => {
    if (atual.length > 0) {
      segs.push({ tipo: "palavra", itens: atual });
      atual = [];
    }
  };

  for (const c of chars) {
    if (c.ch === " " || c.ch === "\n" || c.ch === "\t") {
      fecharPalavra();
      segs.push({ tipo: "espaco", ch: c.ch });
    } else {
      atual.push(c);
      if (atual.length >= 16) fecharPalavra();
    }
  }
  fecharPalavra();
  return segs;
}

function montarTransform(c: CaractereCorrompido): string | undefined {
  const partes: string[] = [];
  if (Math.abs(c.shiftX) > 0.15 || Math.abs(c.shiftY) > 0.15) {
    partes.push(`translate(${c.shiftX.toFixed(1)}px, ${c.shiftY.toFixed(1)}px)`);
  }
  if (Math.abs(c.rot) > 0.4) {
    partes.push(`rotate(${c.rot.toFixed(1)}deg)`);
  }
  if (c.flipX || c.flipY || Math.abs(c.scale - 1) > 0.02) {
    const sx = (c.flipX ? -1 : 1) * c.scale;
    const sy = (c.flipY ? -1 : 1) * c.scale;
    partes.push(`scale(${sx.toFixed(2)}, ${sy.toFixed(2)})`);
  }
  return partes.length > 0 ? partes.join(" ") : undefined;
}

export interface TextoCorrompidoProps {
  texto: string;
  modo: GargantaEfeitoTexto;
  className?: string;
  velocidadeMs?: number;
  intensidade?: IntensidadeFrenetico;
}

/**
 * Renderiza texto com corrupção visual da Garganta:
 * - normal: texto padrão na estética P&B
 * - borrado: texto borrado, tremendo e falhando com fantasma duplo
 * - frenetico: letras bagunçadas, girando, invertendo, trocando de lugar e mutando
 *   (ex.: "Pão" -> "pA0" -> "B4O" -> "ãPo")
 */
export function TextoCorrompido({
  texto,
  modo,
  className = "",
  velocidadeMs = 115,
  intensidade = "forte",
}: TextoCorrompidoProps) {
  const [estado, setEstado] = useState<{ origem: string; chars: CaractereCorrompido[] }>(() => ({
    origem: texto,
    chars: criarFrameLimpo(texto),
  }));

  const reduzido = useSyncExternalStore(assinarMovimentoReduzido, lerMovimentoReduzido, () => false);

  useEffect(() => {
    if (modo !== "frenetico" || reduzido) return;
    let ativo = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = () => {
      if (!ativo) return;
      let proximo = velocidadeMs;
      if (!document.hidden) {
        const res = gerarFrameFreneticoDetalhado(texto, intensidade, velocidadeMs);
        setEstado({ origem: texto, chars: res.chars });
        proximo = res.proximoMs;
      } else {
        proximo = 350;
      }
      timer = setTimeout(tick, proximo);
    };

    tick();
    return () => {
      ativo = false;
      if (timer) clearTimeout(timer);
    };
  }, [modo, texto, velocidadeMs, intensidade, reduzido]);

  const frameEstatico = useMemo(
    () => (modo === "frenetico" && reduzido ? gerarFrameFreneticoEstatico(texto, intensidade) : null),
    [modo, reduzido, texto, intensidade],
  );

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

  const charsAtuais = frameEstatico
    ? frameEstatico
    : estado.origem === texto
      ? estado.chars
      : criarFrameLimpo(texto);

  const segmentos = agruparSegmentos(charsAtuais);

  return (
    <span className={`gg-txt-frenetico${intensidade === "sutil" ? " is-sutil" : ""} ${className}`}>
      <span className="sr">{texto}</span>
      <span aria-hidden="true" className="gg-txt-frenetico-vis">
        {segmentos.map((seg, sIdx) => {
          if (seg.tipo === "espaco") {
            return <Fragment key={`e-${sIdx}`}>{seg.ch === "\n" ? <br /> : " "}</Fragment>;
          }
          return (
            <span key={`p-${sIdx}`} className="gg-palavra">
              {seg.itens.map((c, idx) => {
                const transform = montarTransform(c);
                const cls =
                  `gg-ch${c.blur ? " is-blur" : ""}${c.dim ? " is-dim" : ""}` +
                  `${c.fantasma ? " is-fantasma" : ""}${c.inverso ? " is-inverso" : ""}`;
                return (
                  <span key={idx} className={cls} style={transform ? { transform } : undefined}>
                    {c.ch}
                  </span>
                );
              })}
            </span>
          );
        })}
      </span>
    </span>
  );
}
