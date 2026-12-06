"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GARGANTA_ABISMO_CFG } from "@/lib/garganta-abismo-config";
import { gargantaAudio } from "@/lib/garganta-audio";

export type ExpressaoSombra =
  | "normal"
  | "cerrado"
  | "encolhido"
  | "arregalado"
  | "inclinado"
  | "sorriso"
  | "piscando"
  | "sumido";

export interface EventoEntidade {
  expressao: ExpressaoSombra;
  fala: string;
  duracaoMs?: number;
}

export function avisarEntidadeGarganta(detalhe: EventoEntidade): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<EventoEntidade>("sw3-garganta-entidade", { detail: detalhe }));
}

const FALAS_CICLO_TYPEWRITER = [
  "o preço não é só moeda...",
  "não fique parado no escuro...",
  "ele está vendo você escolher...",
  "a tinta lembra o seu nome...",
  "ninguém sai daqui de mãos vazias...",
  "os olhos das bordas nunca dormem...",
];

const FALAS_TOQUE: { expressao: ExpressaoSombra; fala: string }[] = [
  { expressao: "encolhido", fala: "não toque no escuro..." },
  { expressao: "cerrado", fala: "por que está me encarando tão de perto?" },
  { expressao: "arregalado", fala: "eu consigo ver o seu rosto atrás dessa tela." },
  { expressao: "inclinado", fala: "você ouviu esse estalo atrás da sua cadeira?" },
  { expressao: "sorriso", fala: "compre logo... antes que eu feche a fenda com você aqui dentro." },
  { expressao: "encolhido", fala: "seus olhos piscam demais." },
];

/**
 * Sombra do Hero com dois olhos brancos expressivos (respiração sutil, olhos
 * apertando/sumindo/encolhendo e frases digitadas/apagadas letra por letra).
 */
export function SombraEntidade() {
  const [expressao, setExpressao] = useState<ExpressaoSombra>("arregalado");
  const [falaAlvo, setFalaAlvo] = useState<string>("ah... você encontrou a rachadura.");
  const [falaVisivel, setFalaVisivel] = useState<string>("");
  const [prioridadeExterna, setPrioridadeExterna] = useState<boolean>(false);
  const [toqueIdx, setToqueIdx] = useState(0);
  const cicloIdxRef = useRef(0);

  const aplicarReacao = useCallback((ev: EventoEntidade) => {
    setExpressao(ev.expressao);
    setFalaAlvo(ev.fala);
    setPrioridadeExterna(true);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setExpressao("normal"), 1800);
    return () => clearTimeout(t);
  }, []);

  // Typewriter: digita letra por letra; quando está em modo ambiente, apaga e troca para próxima frase
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setFalaVisivel(falaAlvo);
      return;
    }

    let cancelado = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pos = 0;
    let apagando = false;

    const passo = () => {
      if (cancelado) return;
      if (!apagando) {
        pos += 1;
        setFalaVisivel(falaAlvo.slice(0, pos));
        if (pos < falaAlvo.length) {
          timer = setTimeout(
            passo,
            GARGANTA_ABISMO_CFG.glitch.velocidadeDigitarMs + Math.random() * 24,
          );
        } else if (!prioridadeExterna) {
          timer = setTimeout(() => {
            apagando = true;
            passo();
          }, 3400);
        }
      } else {
        pos -= 1;
        setFalaVisivel(falaAlvo.slice(0, Math.max(0, pos)));
        if (pos > 0) {
          timer = setTimeout(passo, GARGANTA_ABISMO_CFG.glitch.velocidadeApagarMs);
        } else {
          cicloIdxRef.current = (cicloIdxRef.current + 1) % FALAS_CICLO_TYPEWRITER.length;
          setFalaAlvo(FALAS_CICLO_TYPEWRITER[cicloIdxRef.current]);
        }
      }
    };

    setFalaVisivel("");
    timer = setTimeout(passo, 90);
    return () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
    };
  }, [falaAlvo, prioridadeExterna]);

  // Ouve eventos vindos de hover, bloqueio e compra
  useEffect(() => {
    let resetTimer: ReturnType<typeof setTimeout> | null = null;
    const onEvento = (e: Event) => {
      const detail = (e as CustomEvent<EventoEntidade>).detail;
      if (!detail) return;
      aplicarReacao(detail);
      if (resetTimer) clearTimeout(resetTimer);
      if (detail.duracaoMs !== 0) {
        resetTimer = setTimeout(() => {
          setExpressao("normal");
          setPrioridadeExterna(false);
          cicloIdxRef.current = (cicloIdxRef.current + 1) % FALAS_CICLO_TYPEWRITER.length;
          setFalaAlvo(FALAS_CICLO_TYPEWRITER[cicloIdxRef.current]);
        }, detail.duracaoMs ?? 3800);
      }
    };
    window.addEventListener("sw3-garganta-entidade", onEvento);
    return () => {
      window.removeEventListener("sw3-garganta-entidade", onEvento);
      if (resetTimer) clearTimeout(resetTimer);
    };
  }, [aplicarReacao]);

  // Piscadas, olhos se apertando ou sumindo brevemente na escuridão
  useEffect(() => {
    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;
    const ciclo = () => {
      t1 = setTimeout(() => {
        if (!document.hidden) {
          setExpressao((atual) => {
            if (atual !== "normal") return atual;
            const r = Math.random();
            if (r < 0.45) {
              t2 = setTimeout(() => setExpressao("normal"), 180);
              return "piscando";
            }
            if (r < 0.72) {
              t2 = setTimeout(() => setExpressao("normal"), 1200);
              return "cerrado";
            }
            // Olhos somem completamente por um instante assustador
            t2 = setTimeout(() => setExpressao("normal"), 850);
            return "sumido";
          });
        }
        ciclo();
      }, 3600 + Math.random() * 4400);
    };
    ciclo();
    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, []);

  const handleCutucar = () => {
    const prox = FALAS_TOQUE[toqueIdx % FALAS_TOQUE.length];
    setToqueIdx((i) => i + 1);
    aplicarReacao({ expressao: prox.expressao, fala: prox.fala, duracaoMs: 3600 });
    gargantaAudio.tocarEstalador({
      agressivo: prox.expressao === "arregalado" || prox.expressao === "encolhido",
      volume: 0.6,
    });
  };

  return (
    <div className={`gg-entidade gg-exp-${expressao}`}>
      <button
        type="button"
        className="gg-entidade-btn"
        onClick={handleCutucar}
        aria-label="Sombra de dois olhos brancos observando na escuridão. Clique para interagir."
        title="...os olhos brancos estão te encarando..."
      >
        <svg className="gg-entidade-svg" viewBox="0 0 280 150" fill="none">
          <path
            className="gg-entidade-corpo"
            d="M36 150 C34 108 54 78 72 64 C68 38 96 10 140 10 C184 10 212 38 208 64 C226 78 246 108 244 150 Z"
            fill="#000000"
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="1.4"
          />
          <path
            d="M48 148 Q26 116 58 92 M232 148 Q254 116 222 92 M95 20 Q114 4 128 14 M185 20 Q166 4 152 14"
            stroke="#000000"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <g id="ggEntOlhosReact">
            <g className="gg-ent-olho gg-ent-olho-e">
              <path
                className="gg-ent-forma"
                d="M78 72 Q104 48 128 72 Q104 94 78 72 Z"
                fill="#ffffff"
              />
              <circle className="gg-ent-fenda-iris" cx="104" cy="72" r="4.5" fill="#000000" />
            </g>
            <g className="gg-ent-olho gg-ent-olho-d">
              <path
                className="gg-ent-forma"
                d="M152 72 Q176 48 202 72 Q176 94 152 72 Z"
                fill="#ffffff"
              />
              <circle className="gg-ent-fenda-iris" cx="176" cy="72" r="4.5" fill="#000000" />
            </g>
          </g>
        </svg>
      </button>

      <p className="gg-entidade-fala" role="status" aria-live="polite">
        “{falaVisivel}”
        <span className="gg-ent-cursor-txt gg-cursor-dig" aria-hidden="true">
          _
        </span>
      </p>
    </div>
  );
}
