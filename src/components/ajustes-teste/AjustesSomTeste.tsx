"use client";

import { useEffect, useState } from "react";
import { NarutoText } from "@/components/NarutoText";
import {
  PREFS_SOM_PADRAO,
  motorSons,
  tocar,
  type CategoriaSom,
  type PreferenciasSom,
} from "@/lib/sons-teste";

/**
 * Painel de controles de som para a página de Ajustes (MODO TESTE):
 * - Volume geral + mudo
 * - Volumes separados: Interface, Efeitos e Ambiente (Mercado Negro)
 * - Botão "Testar" ao lado de cada categoria
 * - Salvo em localStorage (com try/catch); padrão ligado a 40% e ambiente a 25%.
 */
export function AjustesSomTeste() {
  const [prefs, setPrefs] = useState<PreferenciasSom>(PREFS_SOM_PADRAO);

  useEffect(() => {
    const t = window.setTimeout(() => setPrefs(motorSons.carregarPrefs()), 0);
    const unsub = motorSons.assinarPrefs(setPrefs);
    return () => {
      window.clearTimeout(t);
      unsub();
    };
  }, []);

  const atualizar = (parcial: Partial<PreferenciasSom>) => {
    const prox = motorSons.salvarPrefs(parcial);
    setPrefs(prox);
  };

  const testar = (cat: CategoriaSom) => {
    if (prefs.mudo) {
      atualizar({ mudo: false });
    }
    motorSons.testarCategoria(cat);
  };

  return (
    <section className="panel ljt-som-panel" aria-labelledby="ljt-som-h">
      <div className="ljt-som-hd">
        <div>
          <h2 id="ljt-som-h">
            <NarutoText>Efeitos Sonoros</NarutoText>
          </h2>
          <p className="note-s">
            Sons originais no estilo mundo ninja (papel, madeira, kunai, taiko, sinos e chakra).
            Os controles de som do Mercado Negro ficam apenas aqui.
          </p>
        </div>

        <button
          type="button"
          className={`btn sm${prefs.mudo ? " sec" : ""}`}
          aria-pressed={!prefs.mudo}
          onClick={() => {
            const novoMudo = !prefs.mudo;
            atualizar({ mudo: novoMudo });
            if (!novoMudo) tocar("sucesso");
          }}
        >
          <NarutoText>{prefs.mudo ? "Som mudo" : "Som ligado"}</NarutoText>
        </button>
      </div>

      <div className="ljt-som-grid">
        <div className="ljt-som-row is-master">
          <label htmlFor="ljt-vol-geral">
            <span>Volume geral</span>
            <strong>{prefs.mudo ? "Mudo" : `${Math.round(prefs.geral * 100)}%`}</strong>
          </label>
          <div className="ljt-som-ctrl">
            <input
              id="ljt-vol-geral"
              type="range"
              min={0}
              max={100}
              value={Math.round(prefs.geral * 100)}
              disabled={prefs.mudo}
              onChange={(e) => atualizar({ geral: Number(e.target.value) / 100 })}
            />
            <button
              type="button"
              className="btn sec sm"
              onClick={() => atualizar(PREFS_SOM_PADRAO)}
            >
              Padrão
            </button>
          </div>
        </div>

        <div className="ljt-som-row">
          <label htmlFor="ljt-vol-ui">
            <span>Interface (abas, modais, hover, avisos)</span>
            <strong>{Math.round(prefs.interface * 100)}%</strong>
          </label>
          <div className="ljt-som-ctrl">
            <input
              id="ljt-vol-ui"
              type="range"
              min={0}
              max={100}
              value={Math.round(prefs.interface * 100)}
              disabled={prefs.mudo}
              onChange={(e) => atualizar({ interface: Number(e.target.value) / 100 })}
            />
            <button type="button" className="btn sec sm" onClick={() => testar("interface")}>
              Testar
            </button>
          </div>
        </div>

        <div className="ljt-som-row">
          <label htmlFor="ljt-vol-fx">
            <span>Efeitos (loja, lootbox, spin, combate, missões)</span>
            <strong>{Math.round(prefs.efeitos * 100)}%</strong>
          </label>
          <div className="ljt-som-ctrl">
            <input
              id="ljt-vol-fx"
              type="range"
              min={0}
              max={100}
              value={Math.round(prefs.efeitos * 100)}
              disabled={prefs.mudo}
              onChange={(e) => atualizar({ efeitos: Number(e.target.value) / 100 })}
            />
            <button type="button" className="btn sec sm" onClick={() => testar("efeitos")}>
              Testar
            </button>
          </div>
        </div>

        <div className="ljt-som-row">
          <label htmlFor="ljt-vol-amb">
            <span>Ambiente (Mercado Negro · A Garganta)</span>
            <strong>{Math.round(prefs.ambiente * 100)}%</strong>
          </label>
          <div className="ljt-som-ctrl">
            <input
              id="ljt-vol-amb"
              type="range"
              min={0}
              max={100}
              value={Math.round(prefs.ambiente * 100)}
              disabled={prefs.mudo}
              onChange={(e) => atualizar({ ambiente: Number(e.target.value) / 100 })}
            />
            <button type="button" className="btn sec sm" onClick={() => testar("ambiente")}>
              Testar
            </button>
          </div>
        </div>
      </div>

      <p className="note-s" style={{ marginTop: 12 }}>
        Preferências salvas automaticamente no navegador (padrão: geral 40%, ambiente 25%).
      </p>
    </section>
  );
}
