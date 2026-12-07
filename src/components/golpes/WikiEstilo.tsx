"use client";

import "@/components/item-wiki.css";
import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { CardGolpe } from "@/components/golpes/CardGolpe";
import { NarutoText } from "@/components/NarutoText";
import { abasDoEstilo, type Estilo } from "@/lib/golpes";

export function WikiEstilo({
  estilo,
  staff,
  onEditarGolpe,
  onExcluirGolpe,
}: {
  estilo: Estilo;
  staff?: boolean;
  onEditarGolpe?: (golpe: Estilo["golpes"][number], indiceGlobal: number) => void;
  onExcluirGolpe?: (golpe: Estilo["golpes"][number], indiceGlobal: number) => void;
}) {
  const abas = useMemo(() => abasDoEstilo(estilo.golpes), [estilo.golpes]);
  const [aba, setAba] = useState<string>(abas[0]?.id ?? "base");
  const tabsRef = useRef<HTMLDivElement>(null);
  const indicePorGolpe = useMemo(() => {
    const mapa = new Map<Estilo["golpes"][number], number>();
    estilo.golpes.forEach((g, idx) => mapa.set(g, idx));
    return mapa;
  }, [estilo.golpes]);

  const abaAtual = abas.find((a) => a.id === aba) ?? abas[0] ?? null;

  const onTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    if (abas.length <= 1) return;
    const idx = abas.findIndex((a) => a.id === abaAtual?.id);
    if (idx < 0) return;
    e.preventDefault();
    const prox =
      e.key === "ArrowRight"
        ? abas[(idx + 1) % abas.length]
        : abas[(idx - 1 + abas.length) % abas.length];
    setAba(prox.id);
    tabsRef.current
      ?.querySelector<HTMLButtonElement>(`#tt-${CSS.escape(prox.id)}`)
      ?.focus();
  };

  return (
    <div className="tec-panel">
      {abas.length > 0 ? (
        <div
          ref={tabsRef}
          className="tec-tabs"
          role="tablist"
          aria-label="Grupos de técnicas"
          onKeyDown={onTabKeyDown}
        >
          {abas.map((a) => {
            const ativo = abaAtual?.id === a.id;
            return (
              <button
                key={a.id}
                type="button"
                role="tab"
                id={`tt-${a.id}`}
                aria-controls="tecList"
                aria-selected={ativo}
                tabIndex={ativo ? 0 : -1}
                onClick={() => setAba(a.id)}
              >
                <NarutoText>{a.rotulo}</NarutoText>
                <span
                  className="cnt"
                  aria-label={`${a.golpes.length} técnicas`}
                >
                  {a.golpes.length}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        id="tecList"
        className="tec-list"
        role={abas.length > 0 ? "tabpanel" : undefined}
        aria-labelledby={
          abas.length > 0 && abaAtual ? `tt-${abaAtual.id}` : undefined
        }
      >
        {estilo.golpes.length === 0 || !abaAtual ? (
          <div className="empty">
            <b className="tec-falha-txt">
              <NarutoText>Falhando</NarutoText>
            </b>
            Este item está sem comando ou golpes no ZIP.
          </div>
        ) : (
          abaAtual.golpes.map((g, i) => {
            const idxGlobal = indicePorGolpe.get(g) ?? i;
            return (
              <CardGolpe
                key={`${g.comando}-${g.nome}-${idxGlobal}`}
                golpe={g}
                staff={staff}
                onEditar={onEditarGolpe ? () => onEditarGolpe(g, idxGlobal) : undefined}
                onExcluir={onExcluirGolpe ? () => onExcluirGolpe(g, idxGlobal) : undefined}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
