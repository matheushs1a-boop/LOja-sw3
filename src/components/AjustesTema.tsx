"use client";

import type { CSSProperties } from "react";
import { CORES_DESTAQUE, MODOS_TEMA } from "@/lib/tema";
import type { CorDestaque, ModoTema } from "@/types";

export interface AjustesTemaProps {
  modo: ModoTema;
  destaque: CorDestaque;
  usuarioHandle: string;
  onModoChange: (mode: ModoTema) => void;
  onDestaqueChange: (accent: CorDestaque) => void;
  onRestaurar: () => void;
}

export function AjustesTema({
  modo,
  destaque,
  usuarioHandle,
  onModoChange,
  onDestaqueChange,
  onRestaurar,
}: AjustesTemaProps) {
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="panel">
        <h2>Modo de cor</h2>
        <p className="note-s" style={{ marginBottom: 12 }}>
          Escolha entre escuro (base preta), claro (papel washi) ou acompanhar o
          sistema operacional.
        </p>

        <div className="mode-grid" role="group" aria-label="Modo de cor">
          {MODOS_TEMA.map((item) => (
            <button
              key={item.id}
              type="button"
              className="mode-opt"
              aria-pressed={modo === item.id}
              onClick={() => onModoChange(item.id)}
            >
              <b>{item.label}</b>
              <small>{item.descricao}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <h2>Cor de destaque</h2>
        <p className="note-s" style={{ marginBottom: 12 }}>
          Define botões principais, selo hanko, abas ativas e marcações. O
          padrão da Loja SW3 é vermelho.
        </p>

        <div
          className="accent-grid"
          role="group"
          aria-label="Cor de destaque"
        >
          {CORES_DESTAQUE.map((cor) => (
            <button
              key={cor.id}
              type="button"
              className="swatch-btn"
              style={{ "--sw": cor.amostra } as CSSProperties}
              aria-pressed={destaque === cor.id}
              onClick={() => onDestaqueChange(cor.id)}
            >
              <span className="swatch-dot" aria-hidden="true" />
              <span>{cor.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <h2>Prévia imediata</h2>
        <div className="theme-preview">
          <span className="hanko" aria-hidden="true">
            忍
          </span>
          <span className="kind live">Acontecendo agora</span>
          <button type="button" className="btn sm" tabIndex={-1}>
            Botão principal
          </button>
          <span className="chip" aria-pressed="true">
            Filtro ativo
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginTop: 14,
          }}
        >
          <p className="note-s">
            Salvo localmente para <strong>{usuarioHandle}</strong> (será
            sincronizado com o perfil do Supabase no backend).
          </p>
          <button type="button" className="btn sec sm" onClick={onRestaurar}>
            Restaurar padrão
          </button>
        </div>
      </div>
    </div>
  );
}
