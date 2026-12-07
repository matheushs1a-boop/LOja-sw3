"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ehRaro, textoPremio, type PremioSorteado, type ResultadoAbertura } from "@/lib/lootbox";
import type { Raridade } from "@/types";
import "./lootbox.css";

type Resposta = { ok: true; resultado: ResultadoAbertura } | { ok: false; mensagem: string };

export interface CabecalhoLootbox {
  nome: string;
  cor: string;
  raridade: Raridade;
  esferas: number;
}

const ROTULO_RARIDADE: Record<Raridade, string> = { comum: "Comum", raro: "Raro", epico: "Épico", lendario: "Lendário" };
const ICONE: Record<PremioSorteado["tipo"], string> = { sryo: "両", stoken: "札", xp: "経", item: "品", rp: "巻" };

// Posição "orgânica" de cada esfera: deslocamento, tamanho e ritmo de flutuação diferentes.
const DESENHO = [
  { ox: -6, oy: 10, tam: 1, dur: 4.2 },
  { ox: 8, oy: -14, tam: 0.82, dur: 3.4 },
  { ox: -4, oy: 18, tam: 0.9, dur: 4.8 },
  { ox: 10, oy: -6, tam: 0.76, dur: 3.8 },
  { ox: -10, oy: -12, tam: 0.94, dur: 4.5 },
  { ox: 6, oy: 14, tam: 0.8, dur: 3.6 },
  { ox: -8, oy: -4, tam: 0.88, dur: 5 },
  { ox: 4, oy: 8, tam: 0.78, dur: 4 },
];

// Rachaduras (viewBox 0..100). Grupo 1 aparece no 1º toque, grupo 2 no 2º.
const TRINCAS: [string[], string[]] = [
  ["M50 50 L38 30 L41 18", "M50 50 L66 42 L80 44", "M50 50 L47 66"],
  ["M38 30 L26 24", "M66 42 L72 28 L70 16", "M47 66 L36 78 L30 88", "M47 66 L60 80 L64 92", "M41 18 L50 8", "M80 44 L90 56"],
];

// Fragmentos do estouro: direção de cada lasca.
const LASCAS = [
  [-1, -0.8],
  [0.9, -1],
  [1.1, 0.3],
  [0.4, 1.1],
  [-0.7, 0.9],
  [-1.2, 0.1],
];

type Estado = "fechada" | "estourando" | "revelada";

function prefereMenosMovimento() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function AberturaLootbox({
  cabecalho,
  abrir,
  restantes,
  onFechar,
  onAbrirOutra,
}: {
  cabecalho: CabecalhoLootbox;
  /** Chama o servidor (abrir_lootbox). O sorteio já está salvo quando a resposta chega. */
  abrir: () => Promise<Resposta>;
  /** Quantas lootboxes do mesmo tipo sobram além desta (antes da resposta). */
  restantes: number;
  onFechar: () => void;
  onAbrirOutra?: () => void;
}) {
  const [resultado, setResultado] = useState<ResultadoAbertura | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [menosMov] = useState(prefereMenosMovimento);
  const total = resultado?.premios.length ?? Math.max(1, Math.min(8, cabecalho.esferas));
  const toquesNecessarios = menosMov ? 1 : total > 4 ? 2 : 3;
  const [toques, setToques] = useState<number[]>(() => Array(8).fill(0));
  const [estados, setEstados] = useState<Estado[]>(() => Array(8).fill("fechada"));
  // Esferas com o último toque dado antes da resposta do servidor (estouram quando ela chegar).
  const [esperando, setEsperando] = useState<Set<number>>(new Set());
  const esperandoRef = useRef<Set<number>>(new Set());
  const estourarRef = useRef<(i: number, p: PremioSorteado) => void>(() => {});
  const [pausado, setPausado] = useState(false);
  const [resumo, setResumo] = useState(false);
  const [aviso, setAviso] = useState("");
  const chamou = useRef(false);
  const dialogo = useRef<HTMLDivElement>(null);
  const bolas = useRef<(HTMLSpanElement | null)[]>([]);
  const palco = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  const cor = /^#[0-9a-fA-F]{6}$/.test(cabecalho.cor) ? cabecalho.cor : "#f5f1e6";
  const tituloId = "lbx-titulo";

  // Uma chamada só (o StrictMode roda o efeito duas vezes; abrir_lootbox também é idempotente).
  useEffect(() => {
    if (chamou.current) return;
    chamou.current = true;
    abrir()
      .then((r) => {
        if (!r.ok) return setErro(r.mensagem);
        setResultado(r.resultado);
        const fila = [...esperandoRef.current];
        esperandoRef.current = new Set();
        setEsperando(new Set());
        fila.forEach((i, k) => {
          const p = r.resultado.premios[i];
          if (p) timers.current.push(window.setTimeout(() => estourarRef.current(i, p), k * 140));
        });
      })
      .catch(() => setErro("Falha de conexão. Sua lootbox continua guardada: tente de novo."));
  }, [abrir]);

  // Trava a rolagem da página, foca o diálogo e pausa tudo com a aba escondida.
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogo.current?.focus();
    const vis = () => setPausado(document.hidden);
    document.addEventListener("visibilitychange", vis);
    const lista = timers.current;
    return () => {
      document.body.style.overflow = antes;
      document.removeEventListener("visibilitychange", vis);
      lista.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const depois = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);

  const estourar = useCallback(
    (i: number, premio: PremioSorteado) => {
      setEstados((e) => e.map((x, j) => (j === i ? "estourando" : x)));
      const raro = ehRaro(premio.raridade);
      // Prêmio raro: tremida curta da tela (só transform).
      if (raro && !menosMov && typeof palco.current?.animate === "function") {
        palco.current.animate(
          [0, -5, 5, -4, 4, -2, 0].map((x, k) => ({ transform: `translate3d(${x}px, ${k % 2 ? 1 : -1}px, 0)` })),
          { duration: 420, easing: "ease-out" },
        );
      }
      depois(menosMov ? 0 : raro ? 520 : 380, () => {
        setEstados((e) => e.map((x, j) => (j === i ? "revelada" : x)));
        setAviso(`Esfera ${i + 1}: ${textoPremio(premio)} (${ROTULO_RARIDADE[premio.raridade]})`);
      });
    },
    [depois, menosMov],
  );
  useEffect(() => {
    estourarRef.current = estourar;
  }, [estourar]);

  const tocar = (i: number) => {
    if (estados[i] !== "fechada" || esperando.has(i) || erro) return;
    const n = toques[i] + 1;
    setToques((t) => t.map((x, j) => (j === i ? n : x)));
    const bola = bolas.current[i];
    if (bola && !menosMov && typeof bola.animate === "function") {
      bola.animate(
        [
          { transform: "translate(0,0) scale(1)" },
          { transform: "translate(-3px,1px) scale(0.96)" },
          { transform: "translate(3px,-1px) scale(1.02)" },
          { transform: "translate(0,0) scale(1)" },
        ],
        { duration: 220, easing: "ease-out" },
      );
    }
    if (n >= toquesNecessarios) {
      const p = resultado?.premios[i];
      if (p) estourar(i, p);
      else {
        esperandoRef.current.add(i);
        setEsperando(new Set(esperandoRef.current));
      }
    }
  };

  const revelarTudo = () => {
    if (!resultado) return;
    let k = 0;
    resultado.premios.forEach((p, i) => {
      if (estados[i] !== "fechada") return;
      setToques((t) => t.map((x, j) => (j === i ? toquesNecessarios : x)));
      depois(k++ * (menosMov ? 0 : 160), () => estourar(i, p));
    });
  };

  const reveladas = estados.slice(0, total).filter((e) => e === "revelada").length;
  const tudoAberto = Boolean(resultado) && reveladas === total;

  useEffect(() => {
    if (!tudoAberto) return;
    const t = window.setTimeout(() => setResumo(true), menosMov ? 0 : 900);
    return () => window.clearTimeout(t);
  }, [tudoAberto, menosMov]);

  const sobram = resultado ? resultado.restantes : restantes;

  const fechar = () => {
    onFechar();
  };

  const estiloCor = useMemo(() => ({ "--lbx-cor": cor }) as CSSProperties, [cor]);

  return (
    <div
      ref={dialogo}
      className={`lbx r-${cabecalho.raridade}${pausado ? " pausado" : ""}${menosMov ? " calmo" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      tabIndex={-1}
      style={estiloCor}
      onKeyDown={(e) => {
        if (e.key === "Escape") fechar();
      }}
    >
      <div className="lbx-pedra" aria-hidden="true" />
      <div ref={palco} className="lbx-palco">
        <header className="lbx-topo">
          <p className="lbx-sub">{ROTULO_RARIDADE[cabecalho.raridade]}</p>
          <h2 id={tituloId} className="lbx-titulo">
            {cabecalho.nome}
          </h2>
          <p className="lbx-dica" aria-live="polite">
            {erro
              ? ""
              : tudoAberto
                ? "Tudo aberto!"
                : menosMov
                  ? "Toque numa esfera para revelar."
                  : `Toque nas esferas para quebrar (${toquesNecessarios} toques cada).`}
          </p>
        </header>

        {erro ? (
          <div className="lbx-erro" role="alert">
            <p>{erro}</p>
            <button type="button" className="lbx-btn" onClick={fechar}>
              Fechar
            </button>
          </div>
        ) : (
          <ul className="lbx-campo" aria-label="Esferas">
            {Array.from({ length: total }, (_, i) => {
              const d = DESENHO[i % DESENHO.length];
              const estado = estados[i];
              const p = resultado?.premios[i];
              const trinca = Math.min(toques[i], toquesNecessarios);
              const estilo = {
                "--i": i,
                "--ox": `${d.ox}px`,
                "--oy": `${d.oy}px`,
                "--tam": d.tam,
                "--dur": `${d.dur}s`,
              } as CSSProperties;
              return (
                <li key={i} className="lbx-slot" style={estilo}>
                  {estado !== "revelada" ? (
                    <button
                      type="button"
                      className={`lbx-esf${estado === "estourando" ? " estoura" : ""}${esperando.has(i) ? " espera" : ""}`}
                      data-trinca={toquesNecessarios === 2 && trinca === 1 ? 2 : trinca}
                      aria-label={
                        estado === "estourando"
                          ? `Esfera ${i + 1} abrindo`
                          : `Esfera ${i + 1}: toque para quebrar, ${Math.max(0, toquesNecessarios - toques[i])} toque(s)`
                      }
                      onClick={() => tocar(i)}
                    >
                      <span className="lbx-flut">
                        <span className="lbx-bola" ref={(el) => void (bolas.current[i] = el)}>
                          <span className="lbx-halo" />
                          <span className="lbx-disco" />
                          <span className="lbx-vaza" style={{ opacity: Math.min(1, trinca / toquesNecessarios) * 0.75 }} />
                          <svg className="lbx-trincas" viewBox="0 0 100 100" aria-hidden="true">
                            {TRINCAS.map((grupo, g) => (
                              <g key={g} className={`lbx-tr g${g + 1}`}>
                                {grupo.map((dd) => (
                                  <path key={`b${dd}`} d={dd} className="lbx-tr-brilho" />
                                ))}
                                {grupo.map((dd) => (
                                  <path key={dd} d={dd} className="lbx-tr-linha" />
                                ))}
                              </g>
                            ))}
                          </svg>
                        </span>
                        {estado === "estourando" ? (
                          <span className={`lbx-estouro${p && ehRaro(p.raridade) ? " forte" : ""}`} aria-hidden="true">
                            <span className="lbx-flash" />
                            {LASCAS.map(([x, y], k) => (
                              <span key={k} className="lbx-lasca" style={{ "--lx": x, "--ly": y } as CSSProperties} />
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  ) : p ? (
                    <div className={`lbx-carta r-${p.raridade}${ehRaro(p.raridade) ? " forte" : ""}`}>
                      <span className="lbx-carta-ico" aria-hidden="true">
                        {ICONE[p.tipo]}
                      </span>
                      <b className="lbx-carta-n">{p.tipo === "sryo" || p.tipo === "stoken" || p.tipo === "xp" ? p.valor.toLocaleString("pt-BR") : p.nome}</b>
                      <span className="lbx-carta-q">
                        {p.tipo === "sryo" ? "S Ryō" : p.tipo === "stoken" ? "S Token" : p.tipo === "xp" ? "XP" : `× ${p.valor}`}
                      </span>
                      <small className="lbx-carta-r">{ROTULO_RARIDADE[p.raridade]}</small>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {!erro && !resumo ? (
          <footer className="lbx-rodape">
            <button type="button" className="lbx-btn sec" onClick={revelarTudo} disabled={!resultado || tudoAberto}>
              {resultado ? "Revelar tudo" : "Abrindo…"}
            </button>
            <button type="button" className="lbx-btn fantasma" onClick={fechar}>
              Fechar
            </button>
          </footer>
        ) : null}
      </div>

      <p className="sr" aria-live="assertive">
        {aviso}
      </p>

      {resumo && resultado ? (
        <section className="lbx-resumo" aria-labelledby="lbx-resumo-t">
          <h3 id="lbx-resumo-t">Você ganhou</h3>
          <ul>
            {resultado.premios.map((p, i) => (
              <li key={i} className={`r-${p.raridade}`}>
                <span aria-hidden="true">{ICONE[p.tipo]}</span> {textoPremio(p)}
                <small>{ROTULO_RARIDADE[p.raridade]}</small>
              </li>
            ))}
          </ul>
          <p className="lbx-resumo-nota">
            {resultado.premios.some((p) => p.tipo === "rp")
              ? "Prêmios de RP foram avisados à staff, que entrega no RP. O resto já está na sua conta."
              : "Tudo já está na sua conta."}
          </p>
          <div className="lbx-rodape">
            {sobram > 0 && onAbrirOutra ? (
              <button type="button" className="lbx-btn" onClick={onAbrirOutra} autoFocus>
                Abrir outra ({sobram})
              </button>
            ) : null}
            <button type="button" className={`lbx-btn${sobram > 0 && onAbrirOutra ? " sec" : ""}`} onClick={fechar} autoFocus={!(sobram > 0 && onAbrirOutra)}>
              Fechar
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
