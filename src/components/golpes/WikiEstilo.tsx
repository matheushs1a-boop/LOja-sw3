"use client";

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { CardGolpe } from "@/components/golpes/CardGolpe";
import { ThumbItem } from "@/components/ThumbItem";
import { ASPECTO_LABEL, abasDoEstilo, type Estilo } from "@/lib/golpes";

const CHAVE_TEMA = "sw3_wiki_tema";

export function WikiEstilo({ estilo }: { estilo: Estilo }) {
  const abas = useMemo(() => abasDoEstilo(estilo.golpes), [estilo.golpes]);
  const [aba, setAba] = useState<string>(abas[0]?.id ?? "base");
  const [claro, setClaro] = useState(false);

  const abaAtual = abas.find((a) => a.id === aba) ?? abas[0] ?? null;

  useEffect(() => {
    try {
      setClaro(localStorage.getItem(CHAVE_TEMA) === "claro");
    } catch {
      /* sem armazenamento */
    }
  }, []);
  const alternarTema = () => {
    setClaro((v) => {
      try {
        localStorage.setItem(CHAVE_TEMA, v ? "escuro" : "claro");
      } catch {
        /* ignora */
      }
      return !v;
    });
  };

  return (
    <div className={`wk${claro ? " wk-claro" : ""}`} style={{ "--wk-cor": estilo.cor ?? "#e8561c" } as CSSProperties}>
      <header className="wk-topo">
        <ThumbItem src={estilo.icone} alt={estilo.nome} size={96} className="wk-icone" />
        <div className="wk-titulo">
          <h1>{estilo.nome}</h1>
          <p className="wk-meta">
            <span className="wk-pill">{ASPECTO_LABEL[estilo.aspecto]}</span>
            {estilo.subAspecto ? <span className="wk-pill">{estilo.subAspecto}</span> : null}
            {estilo.rank ? <span className="wk-pill">Rank {estilo.rank}</span> : null}
            {estilo.golpes.length === 0 ? <span className="wk-pill wk-pill-falha">Falhando</span> : null}
            <span className="wk-gatilhos">
              {estilo.gatilhos.length
                ? estilo.gatilhos.map((g) => <code key={g}>{g}</code>)
                : estilo.golpes.length === 0
                  ? "Falhando"
                  : "Usado por botão no Discord"}
            </span>
          </p>
          {estilo.requisito ? (
            <p className="wk-req">
              <b>Requisito:</b> {estilo.requisito}
            </p>
          ) : null}
        </div>
        <button type="button" className="wk-tema" onClick={alternarTema} aria-pressed={claro}>
          {claro ? "Tema escuro" : "Tema claro"}
        </button>
      </header>

      {abas.length > 1 ? (
        <div className="wk-abas" role="tablist" aria-label="Variações e tipos de golpe">
          {abas.map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              id={`wk-aba-${a.id}`}
              aria-selected={abaAtual?.id === a.id}
              aria-controls="wk-lista"
              onClick={() => setAba(a.id)}
            >
              {a.rotulo} <span className="num">{a.golpes.length}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div id="wk-lista" className="wk-lista" role={abas.length > 1 ? "tabpanel" : undefined} aria-labelledby={abas.length > 1 && abaAtual ? `wk-aba-${abaAtual.id}` : undefined}>
        {estilo.golpes.length === 0 || !abaAtual ? (
          <div className="wk-card wk-falha-box">
            <p className="wk-falha-txt">
              <strong>Falhando</strong> — este item está sem descrição ou golpes no ZIP de comandos.
            </p>
          </div>
        ) : (
          abaAtual.golpes.map((g, i) => (
            <CardGolpe key={`${g.comando}-${i}`} golpe={g} corEstilo={estilo.cor} />
          ))
        )}
      </div>
    </div>
  );
}
