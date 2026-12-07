"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ZONAS_PAREDE_SEGURAS,
  criarFraseEmZona,
  montarPoolFrases,
  sortearFrasesVisita,
  type FraseParedeAtiva,
} from "@/lib/garganta-frases-teste";

interface ParedesFrasesTesteProps {
  frasesExtras?: readonly string[];
  /** Se true, fica contido no container pai (position: absolute) em vez de fixed. */
  escopoLocal?: boolean;
}

/**
 * Camada de frases sussurradas nas paredes do Mercado Negro.
 * - Sorteia frases diferentes a cada visita (sem repetir a anterior).
 * - Animação sutil de tinta surgindo; periodicamente uma some e outra surge em outro ponto seguro.
 * - Pausa fora de foco e respeita prefers-reduced-motion.
 */
export function ParedesFrasesTeste({ frasesExtras = [], escopoLocal = false }: ParedesFrasesTesteProps) {
  const pool = useMemo(() => montarPoolFrases(frasesExtras), [frasesExtras]);
  const [frases, setFrases] = useState<FraseParedeAtiva[]>([]);
  const seqRef = useRef(20);
  const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const movel = typeof window !== "undefined" && window.innerWidth < 720;
    const qtd = movel ? 4 : 7;
    const t = window.setTimeout(() => setFrases(sortearFrasesVisita(pool, qtd)), 0);
    return () => window.clearTimeout(t);
  }, [pool]);

  // De vez em quando, uma frase desaparece como tinta secando e outra surge em outra zona segura
  useEffect(() => {
    if (typeof window === "undefined" || pool.length < 6) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let cicloTimer: ReturnType<typeof setTimeout> | null = null;
    const timers = timersRef.current;

    const agendarTroca = () => {
      const espera = 6800 + Math.random() * 5200;
      cicloTimer = setTimeout(() => {
        if (!document.hidden) {
          setFrases((atual) => {
            if (atual.length === 0) return atual;
            const idxTroca = Math.floor(Math.random() * atual.length);
            const alvo = atual[idxTroca];
            if (!alvo || alvo.saindo) return atual;

            const tSubst = setTimeout(() => {
              timers.delete(tSubst);
              setFrases((agora) => {
                const emUsoTextos = new Set(agora.map((x) => x.texto));
                const emUsoZonas = new Set(agora.filter((x) => x.chave !== alvo.chave).map((x) => x.zonaId));
                const candidatasTxt = pool.filter((f) => !emUsoTextos.has(f));
                const textoNovo =
                  candidatasTxt[Math.floor(Math.random() * candidatasTxt.length)] ??
                  pool[Math.floor(Math.random() * pool.length)];
                const zonasLivres = ZONAS_PAREDE_SEGURAS.filter((z) => !emUsoZonas.has(z.id));
                const zonaNova =
                  zonasLivres[Math.floor(Math.random() * zonasLivres.length)] ??
                  ZONAS_PAREDE_SEGURAS[Math.floor(Math.random() * ZONAS_PAREDE_SEGURAS.length)];
                const nova = criarFraseEmZona(zonaNova, textoNovo, ++seqRef.current, 0);
                return agora.map((item) => (item.chave === alvo.chave ? nova : item));
              });
            }, 1350);
            timers.add(tSubst);

            return atual.map((item) => (item.chave === alvo.chave ? { ...item, saindo: true } : item));
          });
        }
        agendarTroca();
      }, espera);
    };

    agendarTroca();
    return () => {
      if (cicloTimer) clearTimeout(cicloTimer);
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, [pool]);

  return (
    <div
      className={`ggt-paredes-camada${escopoLocal ? " is-local" : ""}`}
      aria-hidden="true"
    >
      {frases.map((f) => (
        <span
          key={f.chave}
          className={`ggt-parede-frase${f.saindo ? " is-saindo" : ""}`}
          style={
            {
              top: `${f.topPct}%`,
              left: f.leftPct !== undefined ? `${f.leftPct}%` : undefined,
              right: f.rightPct !== undefined ? `${f.rightPct}%` : undefined,
              textAlign: f.alinhar,
              "--fp-rot": `${f.rotDeg}deg`,
              "--fp-op": f.opacidade,
              animationDelay: `${f.atrasoMs}ms`,
            } as React.CSSProperties
          }
        >
          {f.texto}
        </span>
      ))}
    </div>
  );
}
