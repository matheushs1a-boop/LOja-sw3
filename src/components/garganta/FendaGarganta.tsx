"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { estaGargantaAtiva } from "@/lib/garganta";

/**
 * A rachadura negra da Garganta (Bleach) escondida em uma aba do site.
 * Só aparece na aba sorteada/configurada pela staff enquanto estiver ativa.
 * Ao clicar, rasga a tela e leva o jogador direto para a Loja Negra P&B.
 */
export function FendaGarganta() {
  const pathname = usePathname();
  const { gargantaConfig, dentroDaGarganta, transicaoGarganta, entrarNaGarganta } = useApp();
  const [agoraMs, setAgoraMs] = useState(() => Date.now());

  useEffect(() => {
    if (!gargantaConfig.expiraEm) return;
    const id = setInterval(() => setAgoraMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, [gargantaConfig.expiraEm]);

  if (dentroDaGarganta || transicaoGarganta !== "idle") return null;
  if (!pathname || pathname.startsWith("/admin")) return null;
  if (!estaGargantaAtiva(gargantaConfig, agoraMs)) return null;

  // Confere se a rota atual corresponde à aba escolhida pela staff
  const rotaCorresponde =
    pathname === gargantaConfig.abaAlvo ||
    (gargantaConfig.abaAlvo === "/loja" && pathname === "/");

  if (!rotaCorresponde) return null;

  const leftPct = Math.max(4, Math.min(94, gargantaConfig.posX));
  const topPct = Math.max(14, Math.min(88, gargantaConfig.posY));

  return (
    <button
      type="button"
      className={`gg-fenda gg-fenda-${gargantaConfig.discrecao}`}
      style={
        {
          left: `${leftPct}%`,
          // O CSS usa --gg-top e, no celular, limita a altura para não cobrir a barra de abas.
          "--gg-top": `${topPct}%`,
        } as CSSProperties
      }
      onClick={() => entrarNaGarganta()}
      aria-label="Uma rachadura negra rasga o espaço. Entrar na Garganta."
      title="...algo está olhando através da fenda..."
    >
      {/* Aura sombria pulsante da Garganta */}
      <span className="gg-fenda-aura" aria-hidden="true" />

      {/* Rasgo dimensional estilo Garganta de Bleach */}
      <svg
        className="gg-fenda-svg"
        viewBox="0 0 120 220"
        fill="none"
        aria-hidden="true"
      >
        {/* Fraturas finas irradiando ao redor da fenda */}
        <path
          className="gg-fenda-trincas"
          d="M60 6 L49 34 M60 6 L72 28 M36 52 L14 44 M84 58 L108 46 M30 112 L6 122 M90 108 L115 118 M38 164 L16 180 M82 168 L106 186 M60 214 L48 192 M60 214 L73 190"
          stroke="#050505"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          className="gg-fenda-trincas-brilho"
          d="M36 52 L14 44 M84 58 L108 46 M30 112 L6 122 M90 108 L115 118 M38 164 L16 180 M82 168 L106 186"
          stroke="#ffffff"
          strokeWidth="0.9"
          strokeOpacity="0.55"
        />

        {/* Contorno rasgado branco fantasmagórico da ruptura do espaço */}
        <path
          className="gg-fenda-borda"
          d="M60 4 L71 30 L64 46 L86 64 L75 88 L95 112 L79 138 L88 166 L68 188 L60 216 L51 186 L33 162 L44 136 L24 110 L43 86 L35 58 L55 42 L49 26 Z"
          fill="#000000"
          stroke="#f5f5f5"
          strokeWidth="2.6"
          strokeLinejoin="miter"
        />

        {/* Interior abissal com dentes/farpas internas */}
        <path
          d="M60 18 L66 44 L76 68 L68 92 L82 114 L70 138 L77 162 L62 186 L60 202 L55 182 L43 160 L51 136 L37 112 L50 88 L45 64 L56 44 Z"
          fill="#000000"
        />

        {/* Linhas de pressão interna */}
        <path
          className="gg-fenda-linhas"
          d="M60 24 L58 196 M52 54 L67 66 M68 84 L50 98 M47 120 L73 132 M71 154 L51 168"
          stroke="#ffffff"
          strokeWidth="0.9"
          strokeOpacity="0.28"
          strokeDasharray="3 5"
        />

        {/* Olho oculto que se entreabre dentro da fenda */}
        <g className="gg-fenda-olho">
          <path
            d="M42 110 Q60 95 78 110 Q60 125 42 110 Z"
            fill="#f2f2f2"
            stroke="#000000"
            strokeWidth="1.6"
          />
          <circle cx="60" cy="110" r="6.5" fill="#050505" />
          <circle cx="60" cy="110" r="2.2" fill="#ffffff" />
          <circle cx="57.5" cy="108" r="1" fill="#ffffff" opacity="0.85" />
        </g>
      </svg>

      {/* Sussurro mínimo ao passar o mouse */}
      <span className="gg-fenda-dica" aria-hidden="true">
        ENTRAR
      </span>
    </button>
  );
}
