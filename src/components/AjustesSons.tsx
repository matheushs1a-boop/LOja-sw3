"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { NarutoText } from "@/components/NarutoText";
import { Sons, type GrupoPref, type PrefsSons } from "@/lib/sons";
import "./ajustes-sons.css";

const LINHAS: { grupo: GrupoPref; rotulo: string; dica: string }[] = [
  { grupo: "geral", rotulo: "Geral", dica: "Volume de todos os sons do site" },
  { grupo: "musica", rotulo: "Música", dica: "Volume da trilha que toca em loop em todo o site" },
  { grupo: "interface", rotulo: "Interface", dica: "Abas, cliques, janelas e avisos" },
  { grupo: "efeitos", rotulo: "Efeitos", dica: "Missões, loja, spin, lootbox e combate" },
  { grupo: "ambiente", rotulo: "Ambiente", dica: "Fundo e sussurros do Mercado Negro" },
];

/** Painel "Sons" de Ajustes: mudo, volume geral e volumes por grupo. */
export function AjustesSons() {
  const [prefs, setPrefs] = useState<PrefsSons | null>(null);
  const testeAmbiente = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const ler = () => setPrefs(Sons.getPrefs());
    const t = window.setTimeout(ler, 0);
    window.addEventListener("sw3:sons-prefs", ler);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("sw3:sons-prefs", ler);
      if (testeAmbiente.current) {
        clearTimeout(testeAmbiente.current);
        Sons.pararLoop("garganta_ambiente_loop", 0.3);
      }
    };
  }, []);

  const testar = (grupo: Exclude<GrupoPref, "musica">) => {
    Sons.destravar();
    if (grupo === "ambiente") {
      if (testeAmbiente.current) clearTimeout(testeAmbiente.current);
      Sons.loop("garganta_ambiente_loop", { fadeIn: 0.6 });
      testeAmbiente.current = setTimeout(() => {
        testeAmbiente.current = null;
        Sons.pararLoop("garganta_ambiente_loop", 1);
      }, 4000);
      return;
    }
    Sons.tocar(grupo === "efeitos" ? "loja_comprar" : "ui_aba_papel");
  };

  const mudo = prefs?.mudo ?? false;

  return (
    <div className="panel aj-sons">
      <h2>
        <NarutoText>Sons</NarutoText>
      </h2>
      <p className="note-s" style={{ marginBottom: 12 }}>
        Papel, madeira, taiko e chakra confirmam o que acontece na loja. Os ajustes ficam salvos neste
        navegador. O primeiro toque na página libera o áudio.
      </p>

      <div className="mode-grid" role="group" aria-label="Sons do site">
        <button
          type="button"
          className="mode-opt"
          aria-pressed={!mudo}
          onClick={() => {
            Sons.setMudo(false);
            Sons.tocar("ui_clique");
          }}
        >
          <b>
            <NarutoText>Som ligado</NarutoText>
          </b>
          <small>Música, efeitos e ambiente</small>
        </button>
        <button type="button" className="mode-opt" aria-pressed={mudo} onClick={() => Sons.setMudo(true)}>
          <b>
            <NarutoText>Mudo</NarutoText>
          </b>
          <small>Nenhum som em todo o site</small>
        </button>
      </div>

      <div className={`aj-sons-lista${mudo ? " is-mudo" : ""}`}>
        {LINHAS.map(({ grupo, rotulo, dica }) => {
          const valor = Math.round(((prefs?.[grupo] as number | undefined) ?? 0) * 100);
          const id = `aj-som-${grupo}`;
          return (
            <div key={grupo} className="attr-slider aj-som-linha">
              <label htmlFor={id} title={dica}>
                <span>{rotulo}</span>
              </label>
              <input
                id={id}
                type="range"
                min={0}
                max={100}
                step={grupo === "musica" ? 1 : 5}
                value={valor}
                disabled={!prefs || mudo}
                aria-describedby={`${id}-dica`}
                aria-valuetext={`${valor}%`}
                style={{ "--pct": `${valor}%` } as CSSProperties}
                onChange={(e) => Sons.setVolume(grupo, Number(e.target.value) / 100)}
              />
              <output htmlFor={id}>{valor}%</output>
              {grupo !== "musica" ? (
                <button
                  type="button"
                  className="btn sec sm"
                  disabled={!prefs || mudo || valor === 0}
                  aria-label={`Testar volume ${rotulo}`}
                  onClick={() => testar(grupo === "geral" ? "interface" : grupo)}
                >
                  <NarutoText>Testar</NarutoText>
                </button>
              ) : null}
              <small id={`${id}-dica`} className="aj-som-dica">
                {dica}
              </small>
            </div>
          );
        })}
      </div>
    </div>
  );
}
