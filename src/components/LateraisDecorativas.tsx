"use client";

import { memo } from "react";

/**
 * Laterais decorativas do pacote SW3 (sw3-laterais.html):
 * Lanternas com balanço leve, pergaminhos verticais (kakejiku) e nuvens.
 * - pointer-events: none e aria-hidden="true" (puramente decorativo);
 * - Aparece apenas em telas largas (> 1440px) onde sobra margem lateral;
 * - Adapta-se automaticamente ao tema claro, escuro e cor de destaque do site;
 * - Respeita prefers-reduced-motion.
 */
export const LateraisDecorativas = memo(function LateraisDecorativas() {
  return (
    <>
      <aside className="sw3-lado esq" aria-hidden="true">
        <div className="sw3-corda" />
        <svg className="sw3-lanterna" viewBox="0 0 64 96">
          <rect x="18" y="2" width="28" height="9" rx="2" fill="var(--ol, #2b1a0e)" />
          <ellipse cx="32" cy="48" rx="28" ry="36" fill="var(--acc, #e8561c)" stroke="var(--ol, #2b1a0e)" strokeWidth="3" />
          <path d="M6 32h52M4 48h56M6 64h52" stroke="var(--ol, #2b1a0e)" strokeWidth="1.5" opacity=".35" />
          <ellipse cx="32" cy="48" rx="14" ry="36" fill="none" stroke="var(--ol, #2b1a0e)" strokeWidth="1.5" opacity=".35" />
          <text x="32" y="58" textAnchor="middle" fontSize="26" fontWeight="700" fontFamily="Yu Mincho, Noto Serif JP, serif" fill="var(--on-acc, #fff6e2)">
            忍
          </text>
          <rect x="18" y="83" width="28" height="9" rx="2" fill="var(--ol, #2b1a0e)" />
          <path d="M28 92v4M32 92v4M36 92v4" stroke="var(--bad, #c8281c)" strokeWidth="2" />
        </svg>

        <div className="sw3-pergaminho">
          <div className="sw3-vara" />
          <div className="sw3-papel">
            <span className="sw3-kanji">忍道</span>
            <span className="sw3-legenda">
              Caminho
              <br />
              Ninja
            </span>
            <span className="sw3-selo">影</span>
          </div>
          <div className="sw3-vara" />
        </div>

        <svg className="sw3-nuvem" viewBox="0 0 120 40">
          <path
            d="M10 32c-8 0-8-12 2-12 0-10 14-12 18-4 4-12 22-12 26 0 6-8 20-6 20 4 10-2 14 12 4 12z"
            fill="var(--paper, #fff8e6)"
            stroke="var(--ol, #2b1a0e)"
            strokeWidth="2.5"
          />
          <path d="M40 24c3-4 8-4 10 0M66 22c3-4 8-4 10 0" fill="none" stroke="var(--ol, #2b1a0e)" strokeWidth="1.5" />
        </svg>
      </aside>

      <aside className="sw3-lado dir" aria-hidden="true">
        <div className="sw3-corda" />
        <svg className="sw3-lanterna" viewBox="0 0 64 96">
          <rect x="18" y="2" width="28" height="9" rx="2" fill="var(--ol, #2b1a0e)" />
          <ellipse cx="32" cy="48" rx="28" ry="36" fill="var(--bad, #c8281c)" stroke="var(--ol, #2b1a0e)" strokeWidth="3" />
          <path d="M6 32h52M4 48h56M6 64h52" stroke="var(--ol, #2b1a0e)" strokeWidth="1.5" opacity=".35" />
          <ellipse cx="32" cy="48" rx="14" ry="36" fill="none" stroke="var(--ol, #2b1a0e)" strokeWidth="1.5" opacity=".35" />
          <text x="32" y="58" textAnchor="middle" fontSize="26" fontWeight="700" fontFamily="Yu Mincho, Noto Serif JP, serif" fill="#fff6e2">
            火
          </text>
          <rect x="18" y="83" width="28" height="9" rx="2" fill="var(--ol, #2b1a0e)" />
          <path d="M28 92v4M32 92v4M36 92v4" stroke="var(--acc, #e8561c)" strokeWidth="2" />
        </svg>

        <div className="sw3-pergaminho">
          <div className="sw3-vara" />
          <div className="sw3-papel">
            <span className="sw3-kanji">火意志</span>
            <span className="sw3-legenda">
              Vontade
              <br />
              do Fogo
            </span>
            <span className="sw3-selo">忍</span>
          </div>
          <div className="sw3-vara" />
        </div>

        <svg className="sw3-nuvem" viewBox="0 0 120 40" style={{ transform: "scaleX(-1)" }}>
          <path
            d="M10 32c-8 0-8-12 2-12 0-10 14-12 18-4 4-12 22-12 26 0 6-8 20-6 20 4 10-2 14 12 4 12z"
            fill="var(--paper, #fff8e6)"
            stroke="var(--ol, #2b1a0e)"
            strokeWidth="2.5"
          />
          <path d="M40 24c3-4 8-4 10 0M66 22c3-4 8-4 10 0" fill="none" stroke="var(--ol, #2b1a0e)" strokeWidth="1.5" />
        </svg>
      </aside>
    </>
  );
});
