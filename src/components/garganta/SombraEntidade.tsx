"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import "./entidade.css";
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


// ---------- Desenho da entidade (original, em SVG; gerado uma vez) ----------

/** Fio de sombra afinando até a ponta, com a base em (0,0) apontando para cima. */
function fio(len: number, curva: number, largura: number): string {
  const c1 = [-curva * len * 0.28, -len * 0.33];
  const c2 = [curva * len * 0.62, -len * 0.68];
  const fim = [curva * len * 0.5, -len];
  const ponto = (t: number) => {
    const u = 1 - t;
    return [
      3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * fim[0],
      3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * fim[1],
    ];
  };
  const esq: string[] = [];
  const dir: string[] = [];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const [x, y] = ponto(t);
    const [x2, y2] = ponto(Math.min(1, t + 0.01));
    const dx = x2 - x || 0.0001;
    const dy = y2 - y;
    const n = Math.hypot(dx, dy) || 1;
    const w = largura * Math.pow(1 - t, 0.85) + 0.35;
    esq.push(`${(x - (dy / n) * w).toFixed(1)} ${(y + (dx / n) * w).toFixed(1)}`);
    dir.push(`${(x + (dy / n) * w).toFixed(1)} ${(y - (dx / n) * w).toFixed(1)}`);
  }
  return `M${esq.join(" L")} L${dir.reverse().join(" L")} Z`;
}

function sementeAleatoria(semente: number) {
  let x = semente;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

interface Fio {
  x: number;
  y: number;
  a: number;
  d: string;
  dur: number;
  del: number;
}

function gerarFios(qtd: number, semente: number, frente: boolean): Fio[] {
  const r = sementeAleatoria(semente);
  const lista: Fio[] = [];
  for (let i = 0; i < qtd; i++) {
    // Espalha da crista às têmporas, espelhando lados alternados (de frente, simétrica).
    const lado = i % 2 === 0 ? -1 : 1;
    const k = Math.floor(i / 2) / Math.max(1, Math.ceil(qtd / 2) - 1);
    const ang = lado * (frente ? 30 + k * 125 : 8 + k * 112) + (r() - 0.5) * 16;
    const raio = frente ? 0.92 : 0.8;
    const rad = ((ang - 90) * Math.PI) / 180;
    const x = 160 + Math.cos(rad) * 62 * raio;
    const y = 128 + Math.sin(rad) * 96 * raio;
    const len = frente ? 46 + r() * 52 : 80 + r() * 70;
    const curva = lado * (0.35 + r() * 0.55) * (r() < 0.25 ? -1 : 1);
    lista.push({
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      a: Number(ang.toFixed(1)),
      d: fio(len, curva, frente ? 5 + r() * 3 : 7 + r() * 5),
      dur: Number((3.2 + r() * 3.6).toFixed(2)),
      del: Number((-r() * 6).toFixed(2)),
    });
  }
  return lista;
}

const FIOS_TRAS = gerarFios(16, 4242, false);
const FIOS_FRENTE = gerarFios(10, 777, true);

const PARTICULAS = Array.from({ length: 14 }, (_, i) => {
  const r = sementeAleatoria(31 + i * 97);
  return {
    x: Number((18 + r() * 284).toFixed(1)),
    y: Number((30 + r() * 230).toFixed(1)),
    r: Number((0.8 + r() * 1.6).toFixed(2)),
    d: Number((5 + r() * 7).toFixed(2)),
    dl: Number((-r() * 10).toFixed(2)),
  };
});

/** Fendas de luz no lugar dos olhos: quatro listras curvas de cada lado, espelhadas. */
const FENDAS = [
  "M110 112 C125 100 145 100 157 108 C145 112 128 117 112 122 Z",
  "M115 130 C128 121 145 121 155 127 C144 131 130 135 117 139 Z",
  "M121 147 C131 140 145 140 153 145 C144 148 133 152 123 154 Z",
  "M128 163 C136 158 145 158 151 162 C144 164 136 167 130 169 Z",
];

function Fendas() {
  return (
    <>
      {FENDAS.map((d, i) => (
        <path key={`e${i}`} d={d} />
      ))}
      <g transform="translate(320 0) scale(-1 1)">
        {FENDAS.map((d, i) => (
          <path key={`d${i}`} d={d} />
        ))}
      </g>
    </>
  );
}

/** Parado no escuro por muito tempo, ela se aproxima (nível 1 e 2). */
const PERTO_MS: [number, number] = [9000, 22000];

/**
 * Entidade de sombra do Hero, de frente: máscara escura, fios de sombra ondulando
 * como cabelo/fumaça e fendas de luz branca no lugar dos olhos (que seguem o ponteiro
 * pela GargantaHorrorLayer). Também: piscada rara, respiração da luz e, se o player
 * fica parado, ela chega mais perto. Antes: sombra com dois olhos brancos expressivos (respiração sutil, olhos
 * apertando/sumindo/encolhendo e frases digitadas/apagadas letra por letra).
 */
export function SombraEntidade() {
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
        <svg className="gg-entidade-svg gg-ent2" viewBox="0 0 320 280" fill="none" aria-hidden="true">
          <defs>
            <radialGradient id="ggEntNevoa" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#8a8a8a" stopOpacity="0.55" />
              <stop offset="60%" stopColor="#3a3a3a" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#000" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="ggEntLuzRosto" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.32" />
              <stop offset="55%" stopColor="#fff" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="ggEntPele" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0b0b0c" />
              <stop offset="70%" stopColor="#020202" />
              <stop offset="100%" stopColor="#000" />
            </linearGradient>
            <filter id="ggEntBloom" x="-40%" y="-60%" width="180%" height="220%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
          </defs>

          {/* Névoa cinza e partículas de luz flutuando */}
          <ellipse className="gg-ent-nevoa n1" cx="160" cy="150" rx="168" ry="118" fill="url(#ggEntNevoa)" />
          <ellipse className="gg-ent-nevoa n2" cx="120" cy="200" rx="120" ry="70" fill="url(#ggEntNevoa)" />
          <g className="gg-ent-particulas">
            {PARTICULAS.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={p.r} style={{ ["--d" as string]: `${p.d}s`, ["--dl" as string]: `${p.dl}s` }} />
            ))}
          </g>

          {/* Fios de sombra de trás (mais apagados) */}
          <g className="gg-ent-fios tras">
            {FIOS_TRAS.map((f, i) => (
              <g key={i} transform={`translate(${f.x} ${f.y}) rotate(${f.a})`}>
                <path d={f.d} style={{ ["--d" as string]: `${f.dur}s`, ["--dl" as string]: `${f.del}s` }} />
              </g>
            ))}
          </g>

          <g className="gg-ent-cabeca">
            {/* Máscara de sombra, de frente */}
            <path
              className="gg-ent-mascara"
              d="M160 34 C190 38 216 60 224 96 C232 130 224 164 208 190 C194 214 178 232 160 244 C142 232 126 214 112 190 C96 164 88 130 96 96 C104 60 130 38 160 34 Z"
              fill="url(#ggEntPele)"
            />
            {/* Sobrancelha/crista: duas pontas de sombra subindo da testa */}
            <path d="M160 44 C150 30 136 20 118 8 C134 26 144 40 148 58 Z M160 44 C170 30 184 20 202 8 C186 26 176 40 172 58 Z" fill="#000" />

            {/* Luz das fendas iluminando a sombra em volta */}
            <ellipse className="gg-ent-luz" cx="160" cy="138" rx="86" ry="58" fill="url(#ggEntLuzRosto)" />

            <g id="ggEntOlhosReact">
              <g className="gg-ent-fendas">
                <g className="gg-ent-bloom" filter="url(#ggEntBloom)">
                  <Fendas />
                </g>
                <g className="gg-ent-nucleo">
                  <Fendas />
                </g>
              </g>
            </g>
            {/* Sorriso: uma fenda fina que só abre quando ela gosta do negócio */}
            <path className="gg-ent-boca" d="M128 200 C146 214 174 214 192 200 C174 208 146 208 128 200 Z" fill="#fff" />
          </g>

          {/* Fios de sombra da frente, ondulando como cabelo/fumaça */}
          <g className="gg-ent-fios frente">
            {FIOS_FRENTE.map((f, i) => (
              <g key={i} transform={`translate(${f.x} ${f.y}) rotate(${f.a})`}>
                <path d={f.d} style={{ ["--d" as string]: `${f.dur}s`, ["--dl" as string]: `${f.del}s` }} />
              </g>
            ))}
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
