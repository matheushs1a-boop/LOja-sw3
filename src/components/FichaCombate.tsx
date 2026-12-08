"use client";

import { pct, STATUS_VIDA_META, statusVida } from "@/lib/combate";
import type { ParticipanteCombate } from "@/types";

export interface FichaCombateProps {
  p: ParticipanteCombate;
  selecionado: boolean;
  naVez?: boolean;
  aoSelecionar: (sel: boolean) => void;
  aoEditar?: () => void;
  desabilitado?: boolean;
}

/**
 * Ficha limpa para a grade do combate da staff (sem botões fixos de ±5):
 * - Clique no card seleciona para ações em lote por valor digitado;
 * - Botão lápis abre a edição exata de HP/Chakra/Escudo, efeitos e remoção da luta.
 */
export function FichaCombate({
  p,
  selecionado,
  naVez = false,
  aoSelecionar,
  aoEditar,
  desabilitado = false,
}: FichaCombateProps) {
  const st = statusVida(p.hp, p.hpMax);
  return (
    <article
      className={`stf-ficha clicavel${st === "inconsciente" ? " caido" : ""}${selecionado ? " sel" : ""}${naVez ? " navez" : ""}`}
      aria-labelledby={`nome-${p.jogadorId}`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button, input")) return;
        aoSelecionar(!selecionado);
      }}
    >
      {naVez ? <span className="stf-tag-vez">Na vez</span> : null}
      <header className="stf-ficha-cab">
        <input
          type="checkbox"
          className="stf-ficha-check"
          checked={selecionado}
          onChange={(e) => aoSelecionar(e.target.checked)}
          aria-label={`Selecionar ${p.nome}`}
        />
        <span className="stf-avatar sm" aria-hidden="true">
          {p.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.avatarUrl} alt="" loading="lazy" decoding="async" />
          ) : (
            p.nome.slice(0, 1).toUpperCase()
          )}
        </span>
        <div className="stf-ficha-nome">
          <b id={`nome-${p.jogadorId}`}>{p.nome}</b>
          <div className="sw3-ficha-l2">
            <small>{p.rank}</small>
            <span className={`stf-vida ${st}`}>{STATUS_VIDA_META[st].label}</span>
          </div>
        </div>
        {aoEditar ? (
          <button
            type="button"
            className="sw3-icone-btn"
            disabled={desabilitado}
            title={`Editar ${p.nome}`}
            aria-label={`Editar ${p.nome}`}
            onClick={(e) => {
              e.stopPropagation();
              aoEditar();
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
              <path d="M16 3l5 5L8 21H3v-5z" />
            </svg>
          </button>
        ) : null}
      </header>

      <div className="sw3-stat-row">
        <span>HP</span>
        <div className="sw3-mini">
          <i style={{ width: `${pct(p.hp, p.hpMax)}%`, background: "var(--hp, #d9342a)" }} />
        </div>
        <b className="num">
          {p.hp}/{p.hpMax}
        </b>
      </div>

      <div className="sw3-stat-row">
        <span>Chakra</span>
        <div className="sw3-mini">
          <i style={{ width: `${pct(p.chakra, p.chakraMax)}%`, background: "var(--chakra, #1f6fd1)" }} />
        </div>
        <b className="num">
          {p.chakra}/{p.chakraMax}
        </b>
      </div>

      <div className="sw3-stat-row">
        <span>Escudo</span>
        <div className="sw3-mini">
          <i style={{ width: `${pct(p.escudo, p.escudoMax)}%`, background: "var(--escudo, #d9a21b)" }} />
        </div>
        <b className="num">
          {p.escudo}/{p.escudoMax}
        </b>
      </div>

      {p.efeitos && p.efeitos.length > 0 ? (
        <div className="sw3-efeitos">
          {p.efeitos.map((ef) => (
            <span key={ef} className="sw3-efeito">
              {ef}
            </span>
          ))}
        </div>
      ) : null}
    </article>
  );
}
