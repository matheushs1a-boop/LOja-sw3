"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { tocar } from "@/lib/sons-teste";
import { type ExpressaoSombra } from "@/lib/garganta-eventos";

const FALAS_CICLO = [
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

const PARTICULAS = [
  { id: 1, left: "14%", top: "78%", size: 2.5, dur: 6.4, delay: 0 },
  { id: 2, left: "24%", top: "68%", size: 1.8, dur: 7.8, delay: 1.2 },
  { id: 3, left: "34%", top: "84%", size: 2.2, dur: 5.9, delay: 2.6 },
  { id: 4, left: "46%", top: "76%", size: 1.6, dur: 8.4, delay: 0.7 },
  { id: 5, left: "58%", top: "82%", size: 2.6, dur: 6.8, delay: 3.1 },
  { id: 6, left: "69%", top: "72%", size: 2.0, dur: 7.2, delay: 1.8 },
  { id: 7, left: "81%", top: "79%", size: 2.4, dur: 6.1, delay: 4.0 },
  { id: 8, left: "29%", top: "48%", size: 1.7, dur: 9.1, delay: 2.1 },
  { id: 9, left: "73%", top: "44%", size: 2.1, dur: 8.6, delay: 0.4 },
  { id: 10, left: "51%", top: "32%", size: 1.5, dur: 7.5, delay: 3.7 },
  { id: 11, left: "19%", top: "34%", size: 2.0, dur: 8.0, delay: 5.1 },
  { id: 12, left: "85%", top: "58%", size: 1.8, dur: 6.9, delay: 2.9 },
];

interface SombraEntidadeTesteProps {
  /** Fala externa temporária (hover em card, compra, etc.). */
  reacaoExterna?: { expressao: ExpressaoSombra; fala: string; seq: number } | null;
}

/**
 * Criatura central original do Mercado Negro ("A Garganta · SW3") — MODO TESTE.
 *
 * - Entidade original feita de sombra em SVG/CSS (cabeça/máscara escura + 12 fios/tentáculos
 *   de sombra ondulando em volta como cabelo/fumaça).
 * - Olhos em fendas/listras de luz branca intensa com bloom/halo suave que ilumina a sombra ao redor
 *   e pulsa lentamente como respiração.
 * - Fundo com névoa cinza e partículas brancas flutuantes.
 * - Olhos seguem levemente mouse/dedo; piscada rara/irregular; se o player ficar parado tempo demais,
 *   a criatura se aproxima lentamente ("não fique parado no escuro...").
 * - Leve (transform/opacity), pausa quando document.hidden e estática em prefers-reduced-motion.
 */
export function SombraEntidadeTeste({ reacaoExterna = null }: SombraEntidadeTesteProps) {
  const [expressao, setExpressao] = useState<ExpressaoSombra>("normal");
  const [falaAlvo, setFalaAlvo] = useState<string>("ah... você encontrou a rachadura.");
  const [falaVisivel, setFalaVisivel] = useState<string>("");
  const [prioridadeExterna, setPrioridadeExterna] = useState(false);
  const [toqueIdx, setToqueIdx] = useState(0);
  const [aproximando, setAproximando] = useState(false);
  const [pausado, setPausado] = useState(false);

  const cicloIdxRef = useRef(0);
  const olhosRef = useRef<SVGGElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Pausa animações quando a aba está oculta
  useEffect(() => {
    const onVis = () => setPausado(document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Reage a eventos externos (hover em card, compra, etc.)
  useEffect(() => {
    if (!reacaoExterna) return;
    const tInicio = window.setTimeout(() => {
      setExpressao(reacaoExterna.expressao);
      setFalaAlvo(reacaoExterna.fala);
      setPrioridadeExterna(true);
    }, 0);
    const tFim = window.setTimeout(() => {
      setExpressao("normal");
      setPrioridadeExterna(false);
      cicloIdxRef.current = (cicloIdxRef.current + 1) % FALAS_CICLO.length;
      setFalaAlvo(FALAS_CICLO[cicloIdxRef.current]);
    }, 3800);
    return () => {
      window.clearTimeout(tInicio);
      window.clearTimeout(tFim);
    };
  }, [reacaoExterna]);

  // Typewriter da fala
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const tRed = window.setTimeout(() => setFalaVisivel(falaAlvo), 0);
      return () => window.clearTimeout(tRed);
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
          timer = setTimeout(passo, 42 + Math.random() * 24);
        } else if (!prioridadeExterna) {
          timer = setTimeout(() => {
            apagando = true;
            passo();
          }, 3600);
        }
      } else {
        pos -= 1;
        setFalaVisivel(falaAlvo.slice(0, Math.max(0, pos)));
        if (pos > 0) {
          timer = setTimeout(passo, 22);
        } else {
          cicloIdxRef.current = (cicloIdxRef.current + 1) % FALAS_CICLO.length;
          setFalaAlvo(FALAS_CICLO[cicloIdxRef.current]);
        }
      }
    };

    timer = setTimeout(() => {
      setFalaVisivel("");
      timer = setTimeout(passo, 80);
    }, 0);
    return () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
    };
  }, [falaAlvo, prioridadeExterna]);

  // Piscada rara e irregular
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;

    const agendarPiscada = () => {
      const espera = 4600 + Math.random() * 5800;
      t1 = setTimeout(() => {
        if (!document.hidden) {
          setExpressao((atual) => {
            if (atual !== "normal") return atual;
            const r = Math.random();
            if (r < 0.72) {
              t2 = setTimeout(() => setExpressao("normal"), 155);
              return "piscando";
            }
            t2 = setTimeout(() => setExpressao("normal"), 950);
            return "cerrado";
          });
        }
        agendarPiscada();
      }, espera);
    };

    agendarPiscada();
    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, []);

  // Olhos seguem levemente o mouse/dedo + criatura se aproxima se ficar parado tempo demais
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let raf = 0;
    let alvoX = 0;
    let alvoY = 0;
    let curX = 0;
    let curY = 0;

    const resetarIdle = () => {
      setAproximando(false);
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (!document.hidden) {
          setAproximando(true);
          setFalaAlvo("não fique parado no escuro...");
        }
      }, 11500);
    };

    const atualizarAlvo = (clientX: number, clientY: number) => {
      const el = wrapRef.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const nx = Math.max(-1, Math.min(1, (clientX - cx) / Math.max(220, window.innerWidth * 0.45)));
        const ny = Math.max(-1, Math.min(1, (clientY - cy) / Math.max(180, window.innerHeight * 0.45)));
        alvoX = nx * 8.5;
        alvoY = ny * 5.2;
      }
      resetarIdle();
    };

    const onPointer = (e: PointerEvent) => atualizarAlvo(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) atualizarAlvo(t.clientX, t.clientY);
    };
    const onScroll = () => resetarIdle();

    const loop = () => {
      if (!document.hidden && olhosRef.current) {
        curX += (alvoX - curX) * 0.12;
        curY += (alvoY - curY) * 0.12;
        olhosRef.current.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0)`;
      }
      raf = requestAnimationFrame(loop);
    };

    resetarIdle();
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("touchstart", onTouch, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      if (idleTimer) clearTimeout(idleTimer);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const handleCutucar = useCallback(() => {
    const prox = FALAS_TOQUE[toqueIdx % FALAS_TOQUE.length];
    setToqueIdx((i) => i + 1);
    setExpressao(prox.expressao);
    setFalaAlvo(prox.fala);
    setPrioridadeExterna(true);
    setAproximando(false);
    tocar("garganta-sussurro", { volume: 1.05 });
  }, [toqueIdx]);

  return (
    <div
      ref={wrapRef}
      className={`ggt-entidade ggt-exp-${expressao}${aproximando ? " is-aproximando" : ""}${pausado ? " is-pausado" : ""}`}
    >
      <div className="ggt-entidade-palco">
        {/* Névoa cinza atrás da entidade */}
        <div className="ggt-ent-nevoa ggt-ent-nevoa-a" aria-hidden="true" />
        <div className="ggt-ent-nevoa ggt-ent-nevoa-b" aria-hidden="true" />

        {/* Partículas brancas flutuantes */}
        <div className="ggt-ent-particulas" aria-hidden="true">
          {PARTICULAS.map((pt) => (
            <span
              key={pt.id}
              className="ggt-ent-part"
              style={
                {
                  left: pt.left,
                  top: pt.top,
                  width: `${pt.size}px`,
                  height: `${pt.size}px`,
                  animationDuration: `${pt.dur}s`,
                  animationDelay: `${pt.delay}s`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Entidade de sombra original */}
        <button
          type="button"
          className="ggt-entidade-btn"
          onClick={handleCutucar}
          aria-label="Entidade de sombra com olhos de fenda luminosos observando no escuro. Clique para interagir."
          title="...ela está olhando para você..."
        >
          <svg
            className="ggt-entidade-svg"
            viewBox="0 0 360 220"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              {/* Halo luminoso suave que ilumina a sombra ao redor dos olhos */}
              <radialGradient id="ggtHaloRosto" cx="50%" cy="46%" r="44%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
                <stop offset="32%" stopColor="#d8dde4" stopOpacity="0.16" />
                <stop offset="68%" stopColor="#8a919b" stopOpacity="0.05" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </radialGradient>

              {/* Gradiente escuro profundo para o manto/máscara */}
              <linearGradient id="ggtManto" x1="180" y1="30" x2="180" y2="220" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#090a0c" />
                <stop offset="48%" stopColor="#030304" />
                <stop offset="100%" stopColor="#000000" />
              </linearGradient>

              {/* Bloom intenso para as fendas brancas dos olhos */}
              <filter id="ggtBloomOlho" x="-60%" y="-80%" width="220%" height="260%">
                <feGaussianBlur stdDeviation="5.5" result="blurLargo" />
                <feGaussianBlur stdDeviation="1.8" result="blurFino" />
                <feMerge>
                  <feMergeNode in="blurLargo" />
                  <feMergeNode in="blurFino" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Camada traseira de tentáculos/fios de sombra ondulando como cabelo e fumaça */}
            <g className="ggt-ent-fios-tras">
              <g className="ggt-fio ggt-fio-1">
                <path d="M138 74 C98 52 62 66 28 42 C56 78 88 76 122 92 Z" fill="#030304" stroke="rgba(180,186,194,0.22)" strokeWidth="1" />
              </g>
              <g className="ggt-fio ggt-fio-2">
                <path d="M222 74 C262 52 298 66 332 42 C304 78 272 76 238 92 Z" fill="#030304" stroke="rgba(180,186,194,0.22)" strokeWidth="1" />
              </g>
              <g className="ggt-fio ggt-fio-3">
                <path d="M130 102 C82 96 46 126 16 116 C48 140 86 122 126 124 Z" fill="#020203" stroke="rgba(165,172,182,0.18)" strokeWidth="0.9" />
              </g>
              <g className="ggt-fio ggt-fio-4">
                <path d="M230 102 C278 96 314 126 344 116 C312 140 274 122 234 124 Z" fill="#020203" stroke="rgba(165,172,182,0.18)" strokeWidth="0.9" />
              </g>
              <g className="ggt-fio ggt-fio-5">
                <path d="M150 48 C126 18 96 24 72 8 C96 34 120 38 142 62 Z" fill="#040405" stroke="rgba(185,190,198,0.2)" strokeWidth="0.9" />
              </g>
              <g className="ggt-fio ggt-fio-6">
                <path d="M210 48 C234 18 264 24 288 8 C264 34 240 38 218 62 Z" fill="#040405" stroke="rgba(185,190,198,0.2)" strokeWidth="0.9" />
              </g>
              <g className="ggt-fio ggt-fio-7">
                <path d="M168 38 C164 12 146 8 134 2 C154 18 158 28 164 46 Z" fill="#040405" stroke="rgba(195,200,208,0.2)" strokeWidth="0.8" />
              </g>
              <g className="ggt-fio ggt-fio-8">
                <path d="M192 38 C196 12 214 8 226 2 C206 18 202 28 196 46 Z" fill="#040405" stroke="rgba(195,200,208,0.2)" strokeWidth="0.8" />
              </g>
              <g className="ggt-fio ggt-fio-9">
                <path d="M118 140 C78 150 48 182 20 186 C60 196 90 170 122 162 Z" fill="#010102" stroke="rgba(160,166,174,0.16)" strokeWidth="0.9" />
              </g>
              <g className="ggt-fio ggt-fio-10">
                <path d="M242 140 C282 150 312 182 340 186 C300 196 270 170 238 162 Z" fill="#010102" stroke="rgba(160,166,174,0.16)" strokeWidth="0.9" />
              </g>
            </g>

            {/* Corpo / manto de sombra central que respira */}
            <g className="ggt-ent-corpo">
              <path
                d="M72 220 C76 168 98 134 122 118 C118 76 142 38 180 36 C218 38 242 76 238 118 C262 134 284 168 288 220 Z"
                fill="url(#ggtManto)"
                stroke="rgba(210,215,222,0.24)"
                strokeWidth="1.2"
              />

              {/* Cabeça / máscara escura recortada */}
              <path
                d="M180 42 C146 42 124 68 126 102 C128 130 148 156 180 162 C212 156 232 130 234 102 C236 68 214 42 180 42 Z"
                fill="#020203"
                stroke="rgba(220,225,232,0.18)"
                strokeWidth="1.1"
              />

              {/* Fios dianteiros sutis abraçando a lateral do rosto */}
              <g className="ggt-fio ggt-fio-11">
                <path d="M132 78 C116 104 120 132 104 156 C126 142 132 118 140 94 Z" fill="#000000" stroke="rgba(195,200,208,0.22)" strokeWidth="0.8" />
              </g>
              <g className="ggt-fio ggt-fio-12">
                <path d="M228 78 C244 104 240 132 256 156 C234 142 228 118 220 94 Z" fill="#000000" stroke="rgba(195,200,208,0.22)" strokeWidth="0.8" />
              </g>

              {/* Halo/bloom suave iluminando a máscara escura em volta dos olhos */}
              <ellipse
                className="ggt-ent-halo"
                cx="180"
                cy="102"
                rx="78"
                ry="48"
                fill="url(#ggtHaloRosto)"
              />

              {/* Olhos em fendas / listras de luz branca intensa que seguem o cursor */}
              <g ref={olhosRef} className="ggt-ent-olhos-track">
                {/* Fenda ocular esquerda (principal + listra fina auxiliar) */}
                <g className="ggt-ent-olho ggt-ent-olho-e" filter="url(#ggtBloomOlho)">
                  <path
                    d="M136 96 L166 102 L169 107 L139 103 Z"
                    fill="#ffffff"
                  />
                  <path
                    d="M144 110 L164 112 L162 115 L142 113 Z"
                    fill="#ffffff"
                    opacity="0.82"
                  />
                  <path
                    d="M142 89 L161 93 L160 95 L141 91 Z"
                    fill="#ffffff"
                    opacity="0.55"
                  />
                </g>

                {/* Fenda ocular direita (principal + listra fina auxiliar) */}
                <g className="ggt-ent-olho ggt-ent-olho-d" filter="url(#ggtBloomOlho)">
                  <path
                    d="M224 96 L194 102 L191 107 L221 103 Z"
                    fill="#ffffff"
                  />
                  <path
                    d="M216 110 L196 112 L198 115 L218 113 Z"
                    fill="#ffffff"
                    opacity="0.82"
                  />
                  <path
                    d="M218 89 L199 93 L200 95 L219 91 Z"
                    fill="#ffffff"
                    opacity="0.55"
                  />
                </g>

                {/* Micro-fenda vertical sutil no centro da testa */}
                <path
                  className="ggt-ent-fenda-centro"
                  d="M180 78 L181.6 88 L180 94 L178.4 88 Z"
                  fill="#ffffff"
                  opacity="0.65"
                  filter="url(#ggtBloomOlho)"
                />
              </g>
            </g>
          </svg>
        </button>
      </div>

      <p className="ggt-entidade-fala" role="status" aria-live="polite">
        “{falaVisivel}”
        <span className="ggt-cursor-dig" aria-hidden="true">
          _
        </span>
      </p>
    </div>
  );
}
