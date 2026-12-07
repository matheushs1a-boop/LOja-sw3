"use client";

import { memo, useMemo } from "react";
import type { CSSProperties } from "react";
import type { Raridade } from "@/types";
import "./tentaculos-card.css";

/**
 * Tentáculos de sombra saindo das bordas e cantos de um card do Mercado Negro
 * (regra da loja SW3: todo item tem tentáculos).
 *
 * Só CSS transform: cada tentáculo balança no próprio ritmo. A reação ao ponteiro
 * vem de variáveis no card (--gg-px, --gg-py, --gg-perto), escritas pelo loop único
 * da GargantaHorrorLayer: perto do ponteiro eles esticam na direção dele e encolhem
 * do lado oposto. A classe .gg-tent-aperta (compra) aperta o card e recolhe.
 * Fora da tela a animação pausa (.gg-tent-fora, via IntersectionObserver da vitrine).
 */

const QTD: Record<Raridade, number> = { comum: 4, raro: 6, epico: 8, lendario: 11 };
const ALCANCE: Record<Raridade, number> = { comum: 0.72, raro: 0.86, epico: 1, lendario: 1.22 };

// Três silhuetas afinando até a ponta (base embaixo, em y = 80).
const FORMAS = [
  "M7 80 C6 62 3 52 8 40 C13 28 6 18 11 4 C12 2 14 2 14 5 C12 18 18 28 14 42 C11 54 15 64 17 80 Z",
  "M7 80 C9 64 15 56 13 44 C11 32 17 22 12 6 C11 3 13 2 14 4 C19 20 15 32 17 44 C19 56 16 66 17 80 Z",
  "M7 80 C5 60 10 48 9 36 C8 24 14 14 19 12 C22 11 22 15 19 16 C15 18 13 26 14 38 C15 50 14 64 17 80 Z",
];

interface Tentaculo {
  x: number; // % da largura
  y: number; // % da altura
  ang: number; // graus; 0 = para cima
  len: number;
  dur: number;
  del: number;
  forma: number;
}

function aleatorio(semente: number) {
  let s = (semente * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
}

function gerar(raridade: Raridade, semente: number): Tentaculo[] {
  const r = aleatorio(semente + 7);
  const n = QTD[raridade];
  const base = ALCANCE[raridade];
  const lista: Tentaculo[] = [];
  // Cantos primeiro (diagonais), depois pontos soltos nas bordas.
  const cantos: [number, number, number][] = [
    [2, 2, -45],
    [98, 2, 45],
    [98, 98, 135],
    [2, 98, -135],
  ];
  for (let i = 0; i < n; i++) {
    let x: number;
    let y: number;
    let ang: number;
    if (i < 4) {
      [x, y, ang] = cantos[(i + Math.floor(r() * 4)) % 4];
      ang += (r() - 0.5) * 30;
    } else {
      const lado = Math.floor(r() * 4);
      const t = 12 + r() * 76;
      if (lado === 0) [x, y, ang] = [t, 0, 0];
      else if (lado === 1) [x, y, ang] = [100, t, 90];
      else if (lado === 2) [x, y, ang] = [t, 100, 180];
      else [x, y, ang] = [0, t, -90];
      ang += (r() - 0.5) * 50;
    }
    lista.push({
      x,
      y,
      ang,
      len: base * (0.7 + r() * 0.55),
      dur: 2.4 + r() * 2.8,
      del: -r() * 5,
      forma: Math.floor(r() * FORMAS.length),
    });
  }
  return lista;
}

export const TentaculosCard = memo(function TentaculosCard({
  raridade,
  semente,
}: {
  raridade: Raridade;
  semente: number;
}) {
  const lista = useMemo(() => gerar(raridade, semente), [raridade, semente]);
  return (
    <span className="gg-tents" aria-hidden="true">
      {lista.map((t, i) => {
        const rad = (t.ang * Math.PI) / 180;
        const estilo = {
          left: `${t.x}%`,
          top: `${t.y}%`,
          "--ang": `${t.ang.toFixed(1)}deg`,
          "--dx": Math.sin(rad).toFixed(3),
          "--dy": (-Math.cos(rad)).toFixed(3),
          "--len": t.len.toFixed(2),
          "--dur": `${t.dur.toFixed(2)}s`,
          "--del": `${t.del.toFixed(2)}s`,
        } as CSSProperties;
        return (
          <span key={i} className="gg-tent" style={estilo}>
            <span className="gg-tent-alcance">
              <svg className="gg-tent-svg" viewBox="0 0 24 80" preserveAspectRatio="none">
                <path d={FORMAS[t.forma]} />
              </svg>
            </span>
          </span>
        );
      })}
    </span>
  );
});
