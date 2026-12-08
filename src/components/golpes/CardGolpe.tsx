"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { SwIcon } from "@/components/Icons";
import {
  formatarCondicao,
  resumoDoGolpe,
  textoDano,
  textoGasto,
  type Golpe,
} from "@/lib/golpes";
import { htmlFormatacaoSegura } from "@/lib/html-seguro";

const TAGC: Record<string, string> = {
  Imbloqueável: "#111015",
  "Sem armadura": "#8B2FD6",
  "Ignora derrubada": "#D8262A",
  "Ignora esquiva": "#C2185B",
  Área: "#1F6FD6",
  Projétil: "#4A3FB0",
  Atordoa: "#9A5A00",
  Finta: "#22735B",
  Rápido: "#00796B",
};

function tipoClasse(tipo: Golpe["tipo"]): string {
  if (tipo === "Finalizador") return "ultimate";
  if (tipo === "Modo") return "especial";
  if (tipo === "Passiva") return "passiva";
  return "basico";
}

function assinarMovimentoReduzido(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function lerMovimentoReduzido(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function useMovimentoReduzido(): boolean {
  return useSyncExternalStore(
    assinarMovimentoReduzido,
    lerMovimentoReduzido,
    () => false,
  );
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
      <div className="tmedia">
        <div
          className="ph tec-falha"
          role="img"
          aria-label={`GIF de ${golpe.nome}: falhando`}
        >
          <span style={{ fontWeight: 900, fontSize: 22 }} aria-hidden="true">
            !
          </span>
          <small>Falhando</small>
        </div>
      </div>
    );
  }

  if (reduzido && !liberado) {
    return (
      <div className="tmedia">
        <button
          type="button"
          className="ph tec-midia-pausada"
          onClick={() => setLiberado(true)}
        >
          <span style={{ fontSize: 22 }} aria-hidden="true">
            ▶
          </span>
          <small>Mostrar GIF de {golpe.nome}</small>
        </button>
      </div>
    );
  }

  return (
    <div className="tmedia">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={golpe.gif}
        alt={`GIF de ${golpe.nome}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFalhou(true)}
      />
      <button
        type="button"
        className="tmedia-zoom"
        onClick={() => setAmpliado(true)}
        aria-label={`Ampliar GIF de ${golpe.nome}`}
      >
        ⤢ Ampliar
      </button>
      <dialog
        ref={dialogo}
        className="tec-zoom-dialog"
        aria-label={`GIF de ${golpe.nome}`}
        onClose={() => setAmpliado(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setAmpliado(false);
        }}
      >
        <div className="tec-zoom-in">
          <h3>
            <NarutoText>{golpe.nome}</NarutoText>
          </h3>
          <div className="tec-zoom-frame">
            {ampliado ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={golpe.gif}
                alt={`GIF de ${golpe.nome}`}
                referrerPolicy="no-referrer"
              />
            ) : null}
          </div>
          <div className="tec-zoom-acts">
            <button
              type="button"
              className="btn sm"
              onClick={() => setAmpliado(false)}
            >
              <NarutoText>Fechar</NarutoText>
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export function CardGolpe({
  golpe,
  staff,
  onEditar,
  onExcluir,
}: {
  golpe: Golpe;
  staff?: boolean;
  onEditar?: () => void;
  onExcluir?: () => void;
}) {
  const { mostrarToast } = useApp();
  const [copiado, setCopiado] = useState(false);
  const resumo = resumoDoGolpe(golpe);
  const temDetalhes = Boolean(golpe.html && golpe.html.trim().length > 0);
  const condicao = formatarCondicao(golpe.condicoes);

  const danoTexto = textoDano(golpe);
  const danoVal =
    golpe.falhas?.some((f) => /dano/i.test(f)) && danoTexto === "—"
      ? "Falhando"
      : danoTexto;

  const gastoTexto = textoGasto(golpe);
  const gastoVal =
    golpe.falhas?.some((f) => /gasto/i.test(f)) && gastoTexto === "—"
      ? "Falhando"
      : gastoTexto;

  const cooldownVal = golpe.cooldown ?? "—";

  const copiarComando = () => {
    if (!golpe.comando) return;
    navigator.clipboard?.writeText(golpe.comando).catch(() => {});
    setCopiado(true);
    mostrarToast(`Comando copiado: ${golpe.comando}`);
    setTimeout(() => setCopiado(false), 1400);
  };

  return (
    <article
      className={`tec t-${tipoClasse(golpe.tipo)}${golpe.gif ? "" : " nomedia"}${staff ? "" : " player"}`}
    >
      <div className="tec-h">
        <h3>
          <NarutoText>{golpe.nome}</NarutoText>
        </h3>
        <div className="tec-h-badges">
          <span className="tbadge">
            <NarutoText>{golpe.tipo || "Golpe"}</NarutoText>
          </span>
          {golpe.comando ? (
            <button
              type="button"
              className={`tec-cmd-pill${copiado ? " copiado" : ""}`}
              onClick={copiarComando}
              title="Clique para copiar o comando"
            >
              <code>{copiado ? "✓ Copiado!" : golpe.comando}</code>
            </button>
          ) : null}
        </div>
      </div>

      <div className="tec-b">
        <Midia key={golpe.gif ?? golpe.nome} golpe={golpe} />
        <div>
          <div className="tec-desc-box">
            {resumo.length ? (
              resumo.map((p, i) => (
                <p key={i} className={golpe.descFalhando ? "tec-falha-txt" : ""}>
                  {p}
                </p>
              ))
            ) : (
              <p className="tec-falha-txt">Falhando</p>
            )}
          </div>

          {condicao ? (
            <div>
              <span className="tec-cond-pill">{condicao}</span>
            </div>
          ) : null}

          {golpe.requisitos.length ? (
            <div>
              <span className="tec-cond-pill">
                Requisito: {golpe.requisitos.join(" · ")}
              </span>
            </div>
          ) : null}

          {golpe.tags.length ? (
            <div className="ttags" aria-label="Efeitos">
              {golpe.tags.map((t) => (
                <span
                  key={t}
                  className="ttag"
                  style={{ "--tg": TAGC[t] || "#5B4BB7" } as CSSProperties}
                >
                  <NarutoText>{t}</NarutoText>
                </span>
              ))}
            </div>
          ) : null}

          {temDetalhes ? (
            <details>
              <summary className="tec-det-toggle">
                ▾ Ver detalhes completos
              </summary>
              <div
                className="tec-detalhes-box"
                // HTML do extrator do bot, filtrado por lista permitida (só formatação + class).
                dangerouslySetInnerHTML={{ __html: htmlFormatacaoSegura(golpe.html) }}
              />
            </details>
          ) : null}
        </div>
      </div>

      <dl className="tstats" style={{ "--n": 3 } as CSSProperties}>
        <div>
          <dt>
            <small>Dano</small>
          </dt>
          <dd>
            <b className={danoVal === "Falhando" ? "tec-falha-txt" : ""}>
              {danoVal}
            </b>
          </dd>
        </div>
        <div>
          <dt>
            <small>Gasto</small>
          </dt>
          <dd>
            <b className={gastoVal === "Falhando" ? "tec-falha-txt" : ""}>
              {gastoVal}
            </b>
          </dd>
        </div>
        <div>
          <dt>
            <small>Cooldown</small>
          </dt>
          <dd>
            <b>{cooldownVal}</b>
          </dd>
        </div>
      </dl>
      {staff && (onEditar || onExcluir) ? (
        <div className="tec-adm">
          {onEditar ? (
            <button type="button" className="btn sec sm" onClick={onEditar}>
              <SwIcon name="i-edit" />
              <NarutoText>Editar</NarutoText>
            </button>
          ) : null}
          {onExcluir ? (
            <button
              type="button"
              className="btn sec sm"
              aria-label={`Excluir ${golpe.nome}`}
              onClick={onExcluir}
            >
              <SwIcon name="i-trash" />
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
