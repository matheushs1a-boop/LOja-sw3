"use client";

import "./garganta-global.css";
import { useApp } from "@/context/AppContext";

/**
 * Entrada & Saída cinematográficas da Garganta:
 * - abrindo: tela preta absoluta -> um olho gigante se abre no centro -> lanterna acende falhando.
 * - fechando ("Fechar os olhos e sair"): duas pálpebras negras se fecham até se encontrar.
 */
export function GargantaTransicao() {
  const { transicaoGarganta } = useApp();

  if (transicaoGarganta === "idle") return null;

  if (transicaoGarganta === "fechando") {
    return (
      <div
        className="gg-palpebras-wrap"
        role="status"
        aria-live="assertive"
        aria-label="Fechando os olhos para sair da Garganta..."
      >
        <div className="gg-palpebra gg-palpebra-top" />
        <div className="gg-palpebra gg-palpebra-bot" />
        <p className="gg-palpebra-txt" aria-hidden="true">
          FECHANDO OS OLHOS...
        </p>
      </div>
    );
  }

  return (
    <div
      className="gg-transicao gg-transicao-abrindo"
      role="status"
      aria-live="assertive"
      aria-label="Um olho se abre na escuridão. Entrando na Garganta..."
    >
      <div className="gg-transicao-vazio" />
      <div className="gg-transicao-flash gg-flash-a" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/arte/garganta/criatura-6.webp" alt="" />
      </div>
      <div className="gg-transicao-flash gg-flash-b" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/arte/garganta/criatura-3.webp" alt="" />
      </div>
      {/* Olho gigante abrindo lentamente no centro da tela preta */}
      <svg
        className="gg-abertura-olho"
        viewBox="0 0 320 160"
        fill="none"
        aria-hidden="true"
      >
        <path
          className="gg-abertura-esclera"
          d="M18 80 Q160 6 302 80 Q160 154 18 80 Z"
          fill="#f2efe9"
          stroke="#ffffff"
          strokeWidth="3"
        />
        <circle cx="160" cy="80" r="34" fill="#080808" />
        <circle cx="160" cy="80" r="14" fill="#000000" />
        <circle cx="150" cy="70" r="5" fill="#ffffff" />
      </svg>
      <div className="gg-abertura-lanterna" aria-hidden="true" />
      <p className="gg-transicao-txt" aria-hidden="true">
        ELES ABRIRAM A GARGANTA
      </p>
    </div>
  );
}
