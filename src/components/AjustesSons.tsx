"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { NarutoText } from "@/components/NarutoText";
import { Sons, type GrupoPref, type PrefsSons } from "@/lib/sons";
import { Musica } from "@/lib/musica";
import { SwIcon } from "@/components/Icons";
import "./ajustes-sons.css";

const LINHAS: { grupo: GrupoPref; rotulo: string; dica?: string }[] = [
  { grupo: "geral", rotulo: "Geral", dica: "Vale para todos os sons" },
  { grupo: "musica", rotulo: "Música", dica: "Trilha de fundo" },
  { grupo: "interface", rotulo: "Interface", dica: "Abas, cliques e janelas" },
  { grupo: "efeitos", rotulo: "Efeitos", dica: "Loja, spin, lootbox, combate" },
  { grupo: "ambiente", rotulo: "Ambiente" },
];

/** Painel "Sons" de Ajustes: mudo, volume geral e volumes por grupo. */
export function AjustesSons() {
  const [prefs, setPrefs] = useState<PrefsSons | null>(null);
  const [musicaPausada, setMusicaPausada] = useState(false);
  const testeAmbiente = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const ler = () => setPrefs(Sons.getPrefs());
    const t = window.setTimeout(ler, 0);
    window.addEventListener("sw3:sons-prefs", ler);
    const lerMusica = () => setMusicaPausada(Musica.estaPausada());
    const t2 = window.setTimeout(lerMusica, 0);
    window.addEventListener("sw3:musica", lerMusica);
    return () => {
      window.clearTimeout(t2);
      window.removeEventListener("sw3:musica", lerMusica);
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
    <div className="panel aj-bloco aj-sons aj-area-sons">
      <h2>
        <NarutoText>Sons</NarutoText>
      </h2>

      <div className="aj-sec">
        <div className="aj-sec-cab">
          <h3>Som do site</h3>
          <p>Fica salvo neste navegador. O som começa no primeiro toque na página.</p>
        </div>
        <div className="mode-grid aj-opcoes" role="group" aria-label="Sons do site" style={{ "--n": 2 } as CSSProperties}>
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
      </div>

      <div className="aj-sec">
        <div className="aj-sec-cab">
          <h3>Volumes</h3>
          <p>O Geral vale para tudo; os outros ajustam cada tipo de som.</p>
        </div>
        <div className={`aj-mixer${mudo ? " is-mudo" : ""}`}>
          {LINHAS.map(({ grupo, rotulo, dica }) => {
            const valor = Math.round(((prefs?.[grupo] as number | undefined) ?? 0) * 100);
            const id = `aj-som-${grupo}`;
            const desligado = !prefs || mudo;
            const subtitulo = grupo === "musica" && musicaPausada ? "Pausada" : dica;
            return (
              <div key={grupo} className={`attr-slider aj-som-linha${grupo === "geral" ? " is-geral" : ""}`}>
                <label htmlFor={id} className="aj-som-rotulo">
                  <b>{rotulo}</b>
                  {subtitulo ? <small id={`${id}-dica`}>{subtitulo}</small> : null}
                </label>
                <input
                  id={id}
                  type="range"
                  min={0}
                  max={100}
                  step={grupo === "musica" ? 1 : 5}
                  value={valor}
                  disabled={desligado}
                  aria-describedby={subtitulo ? `${id}-dica` : undefined}
                  aria-valuetext={`${valor}%`}
                  style={{ "--pct": `${valor}%` } as CSSProperties}
                  onChange={(e) => Sons.setVolume(grupo, Number(e.target.value) / 100)}
                />
                <output htmlFor={id} className="aj-som-valor">
                  {valor}%
                </output>
                {grupo === "musica" ? (
                  <button
                    type="button"
                    className="aj-som-acao"
                    disabled={desligado || valor === 0}
                    aria-label={musicaPausada ? "Tocar a música" : "Pausar a música"}
                    title={musicaPausada ? "Tocar a música" : "Pausar a música"}
                    onClick={() => Musica.setPausada(!musicaPausada)}
                  >
                    <SwIcon name={musicaPausada ? "i-play" : "i-pause"} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="aj-som-acao"
                    disabled={desligado || valor === 0}
                    aria-label={`Testar volume ${rotulo}`}
                    title="Testar"
                    onClick={() => testar(grupo === "geral" ? "interface" : grupo)}
                  >
                    <SwIcon name="i-som" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
