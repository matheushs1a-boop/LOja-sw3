"use client";

import { pct, RECURSO_LABEL } from "@/lib/combate";
import type { RecursoCombate } from "@/types";

const PASSOS = [-5, -1, 1, 5] as const;

export interface BarraRecursoProps {
  recurso: RecursoCombate;
  valor: number;
  max: number;
  /** Nome do dono da barra, para os rótulos acessíveis dos botões. */
  dono: string;
  /** Sem isso, a barra é só leitura. */
  aoAjustar?: (delta: number) => void;
  desabilitado?: boolean;
}

/** Barra de HP / Chakra / Escudo com −5 −1 +1 +5. Em HP, “−” é dano (consome Escudo primeiro). */
export function BarraRecurso({ recurso, valor, max, dono, aoAjustar, desabilitado }: BarraRecursoProps) {
  const p = pct(valor, max);
  const nome = RECURSO_LABEL[recurso];
  const semMax = max <= 0;
  return (
    <div className={`stf-barra ${recurso}`}>
      <div className="stf-barra-cab">
        <span>{nome}</span>
        <span className="num">
          {valor}
          <span className="stf-barra-max">/{max}</span>
        </span>
      </div>
      <div
        className="stf-barra-trilho"
        role="meter"
        aria-label={`${nome} de ${dono}`}
        aria-valuemin={0}
        aria-valuemax={Math.max(max, 0)}
        aria-valuenow={valor}
        aria-valuetext={`${valor} de ${max}`}
      >
        <span className="stf-barra-cheio" style={{ width: `${p}%` }} />
      </div>
      {aoAjustar ? (
        <div className="stf-passos" role="group" aria-label={`Ajustar ${nome} de ${dono}`}>
          {PASSOS.map((d) => (
            <button
              key={d}
              type="button"
              className="stf-passo"
              disabled={desabilitado || semMax || (d < 0 ? valor <= 0 : valor >= max)}
              aria-label={`${d > 0 ? "+" : "−"}${Math.abs(d)} de ${nome} em ${dono}`}
              onClick={() => aoAjustar(d)}
            >
              {d > 0 ? `+${d}` : `−${Math.abs(d)}`}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
