"use client";

import { useEffect, useRef, useState } from "react";
import type { Raridade } from "@/types";

interface TentaculoSpec {
  id: string;
  /** Origem na caixa expandida (viewBox 0 0 340 420, card ocupa 40..300 x 40..380). */
  path: string;
  origin: string;
  dur: number;
  delay: number;
  angMin: number;
  angMax: number;
  /** Direção de estiramento ao reagir ao ponteiro. */
  dx: number;
  dy: number;
}

const TENTACULOS_BASE: readonly TentaculoSpec[] = [
  // 4 cantos (comum já tem estes 4)
  {
    id: "c-tl",
    path: "M48 54 C28 38 14 26 4 6 C22 14 38 22 58 44 Z",
    origin: "52px 48px",
    dur: 5.8,
    delay: 0,
    angMin: -7,
    angMax: 6,
    dx: -1,
    dy: -1,
  },
  {
    id: "c-tr",
    path: "M292 54 C312 36 326 24 336 6 C318 16 302 24 282 44 Z",
    origin: "288px 48px",
    dur: 6.4,
    delay: -1.7,
    angMin: -6,
    angMax: 8,
    dx: 1,
    dy: -1,
  },
  {
    id: "c-bl",
    path: "M48 366 C26 382 14 396 4 414 C24 404 38 394 58 376 Z",
    origin: "52px 372px",
    dur: 6.9,
    delay: -2.8,
    angMin: -8,
    angMax: 5,
    dx: -1,
    dy: 1,
  },
  {
    id: "c-br",
    path: "M292 366 C314 382 326 396 336 414 C316 404 302 394 282 376 Z",
    origin: "288px 372px",
    dur: 5.4,
    delay: -0.9,
    angMin: -5,
    angMax: 8,
    dx: 1,
    dy: 1,
  },
  // +2 laterais (raro = 6)
  {
    id: "s-l1",
    path: "M42 186 C20 174 8 158 0 138 C16 152 28 160 44 170 Z",
    origin: "42px 178px",
    dur: 7.2,
    delay: -3.4,
    angMin: -9,
    angMax: 7,
    dx: -1,
    dy: -0.2,
  },
  {
    id: "s-r1",
    path: "M298 232 C320 220 332 204 340 184 C324 198 312 208 296 218 Z",
    origin: "298px 224px",
    dur: 6.1,
    delay: -4.1,
    angMin: -7,
    angMax: 9,
    dx: 1,
    dy: -0.2,
  },
  // +2 topo e base longos (epico = 8)
  {
    id: "e-top",
    path: "M154 42 C142 22 152 8 168 0 C162 16 164 26 174 42 Z",
    origin: "164px 42px",
    dur: 5.1,
    delay: -2.2,
    angMin: -10,
    angMax: 9,
    dx: 0,
    dy: -1,
  },
  {
    id: "e-bot",
    path: "M186 378 C198 398 188 412 172 420 C178 404 176 394 166 378 Z",
    origin: "176px 378px",
    dur: 5.9,
    delay: -1.1,
    angMin: -9,
    angMax: 10,
    dx: 0,
    dy: 1,
  },
  // +2 sinistros extras nas bordas (lendario = 10)
  {
    id: "l-l2",
    path: "M42 286 C18 298 8 318 0 342 C18 326 30 314 44 300 Z",
    origin: "42px 292px",
    dur: 4.8,
    delay: -3.0,
    angMin: -11,
    angMax: 9,
    dx: -1,
    dy: 0.4,
  },
  {
    id: "l-r2",
    path: "M298 124 C322 112 332 92 340 68 C322 84 310 96 296 110 Z",
    origin: "298px 116px",
    dur: 5.3,
    delay: -0.5,
    angMin: -9,
    angMax: 11,
    dx: 1,
    dy: -0.4,
  },
];

function quantidadePorRaridade(raridade: Raridade): number {
  if (raridade === "lendario") return 10;
  if (raridade === "epico") return 8;
  if (raridade === "raro") return 6;
  return 4;
}

function escalaPorRaridade(raridade: Raridade): number {
  if (raridade === "lendario") return 1.18;
  if (raridade === "epico") return 1.1;
  if (raridade === "raro") return 1.02;
  return 0.92;
}

export interface TentaculosCardTesteProps {
  raridade: Raridade;
  /** Ponteiro relativo ao card (-1..1), ou null quando longe. */
  ponteiro?: { x: number; y: number; perto: boolean } | null;
  /** Estado ao comprar: aperta o card e se recolhe. */
  faseCompra?: "normal" | "apertando" | "recolhendo";
}

/**
 * Tentáculos de sombra animados em SVG saindo das bordas/cantos de CADA card do Mercado Negro.
 * - Preto puro com leve brilho cinza na borda.
 * - Anima somente transform; pausa fora da tela (IntersectionObserver) e respeita prefers-reduced-motion.
 * - Reage ao mouse/dedo e varia quantidade/comprimento conforme a raridade.
 */
export function TentaculosCardTeste({
  raridade,
  ponteiro = null,
  faseCompra = "normal",
}: TentaculosCardTesteProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [visivel, setVisivel] = useState(true);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setVisivel(entry.isIntersecting);
      },
      { rootMargin: "80px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const qtd = quantidadePorRaridade(raridade);
  const escalaBase = escalaPorRaridade(raridade);
  const ativos = TENTACULOS_BASE.slice(0, qtd);

  return (
    <div
      ref={wrapRef}
      className={`ggt-tent-svg-wrap ggt-tent-rar-${raridade}${!visivel ? " is-offscreen" : ""}${faseCompra === "apertando" ? " is-apertando" : ""}${faseCompra === "recolhendo" ? " is-recolhendo" : ""}`}
      aria-hidden="true"
    >
      <svg
        className="ggt-tent-svg"
        viewBox="0 0 340 420"
        preserveAspectRatio="none"
        fill="none"
      >
        {ativos.map((t) => {
          // Reação orgânica ao ponteiro: estica na direção do mouse/dedo ou contrai no lado oposto
          let reactX = 0;
          let reactY = 0;
          let reactScale = escalaBase;
          if (ponteiro?.perto && faseCompra === "normal") {
            const alinhamento = t.dx * ponteiro.x + t.dy * ponteiro.y;
            if (alinhamento > 0) {
              reactX = ponteiro.x * 7 * alinhamento;
              reactY = ponteiro.y * 7 * alinhamento;
              reactScale = escalaBase * (1 + 0.14 * alinhamento);
            } else {
              reactScale = escalaBase * (1 + 0.08 * alinhamento);
            }
          }

          return (
            <g
              key={t.id}
              className="ggt-tent-react"
              style={
                {
                  transformOrigin: t.origin,
                  transform:
                    faseCompra === "apertando"
                      ? `translate(${(-t.dx * 10).toFixed(1)}px, ${(-t.dy * 10).toFixed(1)}px) scale(0.92)`
                      : faseCompra === "recolhendo"
                        ? `translate(${(-t.dx * 22).toFixed(1)}px, ${(-t.dy * 22).toFixed(1)}px) scale(0.18)`
                        : `translate(${reactX.toFixed(1)}px, ${reactY.toFixed(1)}px) scale(${reactScale.toFixed(3)})`,
                } as React.CSSProperties
              }
            >
              <g
                className="ggt-tent-sway"
                style={
                  {
                    transformOrigin: t.origin,
                    "--tt-a": `${t.angMin}deg`,
                    "--tt-b": `${t.angMax}deg`,
                    animationDuration: `${t.dur}s`,
                    animationDelay: `${t.delay}s`,
                  } as React.CSSProperties
                }
              >
                <path
                  d={t.path}
                  fill="#000000"
                  stroke="rgba(188, 194, 202, 0.52)"
                  strokeWidth="1.25"
                  strokeLinejoin="round"
                />
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
