"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { formatarCondicao, resumoDoGolpe, textoDano, textoGasto, type Golpe } from "@/lib/golpes";

function useMovimentoReduzido(): boolean {
  const [reduzido, setReduzido] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduzido(mq.matches);
    const ouvir = () => setReduzido(mq.matches);
    mq.addEventListener("change", ouvir);
    return () => mq.removeEventListener("change", ouvir);
  }, []);
  return reduzido;
}

function Midia({ golpe }: { golpe: Golpe }) {
  const reduzido = useMovimentoReduzido();
  const [falhou, setFalhou] = useState(false);
  const [liberado, setLiberado] = useState(false);
  const [ampliado, setAmpliado] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (ampliado && !d.open) d.showModal();
    if (!ampliado && d.open) d.close();
  }, [ampliado]);

  if (!golpe.gif || falhou) {
    return (
      <div className="wk-midia wk-midia-vazia wk-falha" role="img" aria-label={`GIF de ${golpe.nome}: falhando`}>
        <span aria-hidden="true">!</span>
        <small>Falhando</small>
      </div>
    );
  }

  // Movimento reduzido: o GIF só carrega (e anima) depois do clique.
  if (reduzido && !liberado) {
    return (
      <button type="button" className="wk-midia wk-midia-pausada" onClick={() => setLiberado(true)}>
        <span aria-hidden="true">▶</span>
        <small>Mostrar GIF de {golpe.nome}</small>
      </button>
    );
  }

  return (
    <div className="wk-midia">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={golpe.gif}
        alt={`GIF do golpe ${golpe.nome}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFalhou(true)}
      />
      <button type="button" className="wk-ampliar" onClick={() => setAmpliado(true)} aria-label={`Ampliar GIF de ${golpe.nome}`}>
        ⤢
      </button>
      <dialog
        ref={dialogo}
        className="wk-dialogo"
        aria-label={`GIF do golpe ${golpe.nome}`}
        onClose={() => setAmpliado(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setAmpliado(false);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {ampliado ? <img src={golpe.gif} alt={`GIF do golpe ${golpe.nome}`} referrerPolicy="no-referrer" /> : null}
        <button type="button" className="wk-fechar" onClick={() => setAmpliado(false)}>
          Fechar
        </button>
      </dialog>
    </div>
  );
}

export function CardGolpe({ golpe, corEstilo }: { golpe: Golpe; corEstilo: string | null }) {
  const [aberto, setAberto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const idDetalhes = useId();
  const resumo = resumoDoGolpe(golpe);
  const temDetalhes = golpe.secoes.some((s) => s.titulo !== "Descrição") || golpe.html.length > 0;
  const cor = golpe.cor ?? corEstilo ?? "#e8561c";

  const copiarComando = () => {
    if (!golpe.comando) return;
    navigator.clipboard?.writeText(golpe.comando).catch(() => {});
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1400);
  };

  return (
    <article className="wk-card" style={{ "--wk-cor-golpe": cor } as CSSProperties}>
      <header className="wk-card-topo">
        <h2 className="wk-nome">
          {golpe.icone ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="wk-mini-icone" src={golpe.icone} alt="" width={28} height={28} />
          ) : golpe.emoji[0] ? (
            <span aria-hidden="true">{golpe.emoji[0]} </span>
          ) : null}
          {golpe.nome}
        </h2>
        <div className="wk-selo-wrap">
          <span className="wk-tipo-badge">{golpe.tipo}</span>
          {golpe.comando ? (
            <button
              type="button"
              className={`wk-cmd-pill${copiado ? " copiado" : ""}`}
              onClick={copiarComando}
              title="Clique para copiar o comando"
            >
              <code>{copiado ? "✓ Copiado!" : golpe.comando}</code>
            </button>
          ) : null}
        </div>
      </header>

      <div className="wk-card-corpo">
        <Midia key={golpe.gif} golpe={golpe} />
        <div className="wk-desc">
          {resumo.length ? (
            <div className="wk-desc-box">
              {resumo.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          ) : (
            <p className="wk-sem wk-falha-txt">Falhando</p>
          )}
          {formatarCondicao(golpe.condicoes) ? (
            <p className="wk-cond">
              <span className="wk-cond-pill">{formatarCondicao(golpe.condicoes)}</span>
            </p>
          ) : null}
          {golpe.requisitos.length ? <p className="wk-cond">Requisito: {golpe.requisitos.join(" · ")}</p> : null}
          {golpe.tags.length ? (
            <ul className="wk-tags" aria-label="Efeitos">
              {golpe.tags.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : null}
          {temDetalhes ? (
            <>
              <button
                type="button"
                className="wk-ver"
                aria-expanded={aberto}
                aria-controls={idDetalhes}
                onClick={() => setAberto((v) => !v)}
              >
                {aberto ? "▲ Recolher detalhes" : "▾ Ver detalhes completos"}
              </button>
              <div
                id={idDetalhes}
                className="wk-detalhes"
                hidden={!aberto}
                // HTML gerado pelo extrator a partir do texto do bot, já escapado (só tags de formatação).
                dangerouslySetInnerHTML={{ __html: golpe.html }}
              />
            </>
          ) : null}
        </div>
      </div>

      <dl className="wk-rodape">
        <div className="wk-st-dano">
          <dt>Dano</dt>
          <dd className="num">
            {golpe.falhas?.some((f) => /dano/i.test(f)) && textoDano(golpe) === "—"
              ? "Falhando"
              : textoDano(golpe)}
          </dd>
        </div>
        <div className="wk-st-gasto">
          <dt>Gasto</dt>
          <dd className="num">
            {golpe.falhas?.some((f) => /gasto/i.test(f)) && textoGasto(golpe) === "—"
              ? "Falhando"
              : textoGasto(golpe)}
          </dd>
        </div>
        <div className="wk-st-cd">
          <dt>Cooldown</dt>
          <dd>{golpe.cooldown ?? "—"}</dd>
        </div>
      </dl>
    </article>
  );
}
