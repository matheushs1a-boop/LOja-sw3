"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RasgoHorizontal } from "./RasgoHorizontal";
import "./rasgo-horizontal.css";
import { GARGANTA_ABISMO_CFG } from "@/lib/garganta-abismo-config";
import { gargantaAudio } from "@/lib/garganta-audio";
import {
  avisarEntidadeGarganta,
  type EventoEntidade,
  type ExpressaoSombra,
} from "@/lib/garganta-eventos";

export { avisarEntidadeGarganta, type EventoEntidade, type ExpressaoSombra };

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


/** Parado no escuro por muito tempo, ela se aproxima (nível 1 e 2). */
const PERTO_MS: [number, number] = [9000, 22000];

export function SombraEntidade({ titulo }: { titulo: string }) {
  const [expressao, setExpressao] = useState<ExpressaoSombra>("arregalado");
  const [falaAlvo, setFalaAlvo] = useState<string>("ah... você encontrou a rachadura.");
  const [falaVisivel, setFalaVisivel] = useState<string>("");
  const [prioridadeExterna, setPrioridadeExterna] = useState<boolean>(false);
  const [toqueIdx, setToqueIdx] = useState(0);
  const [perto, setPerto] = useState<0 | 1 | 2>(0);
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pos = 0;
    let apagando = false;

    const passo = () => {
      if (cancelado) return;
      if (document.hidden) {
        timer = undefined;
        return;
      }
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
    const retomar = () => {
      if (!document.hidden && timer === undefined) passo();
    };
    document.addEventListener("visibilitychange", retomar);
    timer = setTimeout(passo, 90);
    return () => {
      cancelado = true;
      document.removeEventListener("visibilitychange", retomar);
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
            if (r < 0.55) {
              // piscada irregular: às vezes dupla
              const dupla = Math.random() < 0.3;
              t2 = setTimeout(() => setExpressao("normal"), dupla ? 420 : 150 + Math.random() * 120);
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
      }, 6500 + Math.random() * 11000);
    };
    ciclo();
    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, []);

  // "não fique parado no escuro": sem mexer por um tempo, ela se aproxima; qualquer gesto afasta.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;
    const armar = () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
      setPerto((p) => (p === 0 ? p : 0));
      t1 = setTimeout(() => !document.hidden && setPerto(1), PERTO_MS[0]);
      t2 = setTimeout(() => !document.hidden && setPerto(2), PERTO_MS[1]);
    };
    const eventos = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    let ultimo = 0;
    const aoMexer = () => {
      const agora = performance.now();
      if (agora - ultimo < 400) return; // não re-arma a cada pixel
      ultimo = agora;
      armar();
    };
    eventos.forEach((ev) => window.addEventListener(ev, aoMexer, { passive: true }));
    document.addEventListener("visibilitychange", armar);
    armar();
    return () => {
      eventos.forEach((ev) => window.removeEventListener(ev, aoMexer));
      document.removeEventListener("visibilitychange", armar);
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
    <div className={`gg-entidade gg-exp-${expressao}${perto ? ` is-perto-${perto}` : ""}`}>
      <button
        type="button"
        className="gg-entidade-btn"
        onClick={handleCutucar}
        aria-label="Entidade de sombra com fendas de luz no rosto, observando. Toque para interagir."
        title="...ela está te encarando..."
      >
        <RasgoHorizontal />
      </button>

      <h1 id="gg-titulo" className="gg-titulo">
        <span className="gg-titulo-original">{titulo}</span>
        <span className="gg-titulo-falha" aria-hidden="true" />
      </h1>

      <p className="gg-entidade-fala" role="status" aria-live="polite">
        “{falaVisivel}”
        <span className="gg-ent-cursor-txt gg-cursor-dig" aria-hidden="true">
          _
        </span>
      </p>
    </div>
  );
}
