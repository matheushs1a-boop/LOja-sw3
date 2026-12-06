"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { CORES_ATALHO, MODOS_TEMA, NIVEIS_ADAPTACAO, resolverModoEfetivo } from "@/lib/tema";
import { NarutoText } from "@/components/NarutoText";
import {
  gerarPaleta,
  hex2rgb,
  hslToHex,
  normalizarCorHex,
  rgb2hsl,
} from "@/lib/tema/paleta";
import type { CorTemaHex, ModoTema, NivelAdaptacao } from "@/types";

export interface AjustesTemaProps {
  modo: ModoTema;
  cor: CorTemaHex;
  kanaAtivo?: boolean;
  usuarioHandle: string;
  onModoChange: (mode: ModoTema) => void;
  onCorChange: (cor: CorTemaHex, persistirAgora?: boolean) => void;
  onKanaChange?: (ativo: boolean) => void;
  nivel?: NivelAdaptacao;
  onNivelChange?: (nivel: NivelAdaptacao) => void;
  onRestaurar: () => void;
}

const WHEEL_SIZE = 184;
const WHEEL_R = WHEEL_SIZE / 2;

export function AjustesTema({
  modo,
  cor,
  kanaAtivo = true,
  usuarioHandle,
  onModoChange,
  onCorChange,
  onKanaChange,
  nivel = "harmonica",
  onNivelChange,
  onRestaurar,
}: AjustesTemaProps) {
  const corNormalizada = normalizarCorHex(cor);
  const ehAtalho = CORES_ATALHO.some((c) => c.hex === corNormalizada);

  const [personalizadaAberta, setPersonalizadaAberta] = useState(!ehAtalho);
  const [hexTexto, setHexTexto] = useState(corNormalizada);
  const [erroHex, setErroHex] = useState<string | null>(null);

  // Guarda {tom, intensidade} em memória para não perder o tom quando intensidade = 0
  const [hs, setHs] = useState<{ tom: number; intensidade: number }>(() => {
    const [h, s] = rgb2hsl(hex2rgb(corNormalizada));
    return { tom: Math.round(h), intensidade: Math.round(s) };
  });

  const wheelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHexTexto(corNormalizada);
  }, [corNormalizada]);

  const paleta = useMemo(
    () => gerarPaleta(corNormalizada, resolverModoEfetivo(modo), nivel),
    [corNormalizada, modo],
  );

  const aplicarHs = (
    tom: number,
    intensidade: number,
    persistirAgora: boolean,
  ) => {
    const h = ((tom % 360) + 360) % 360;
    const s = Math.min(100, Math.max(0, Math.round(intensidade)));
    setHs({ tom: Math.round(h), intensidade: s });
    const novoHex = hslToHex(h, s, 50);
    setHexTexto(novoHex);
    setErroHex(null);
    onCorChange(novoHex, persistirAgora);
  };

  const atualizarPorPonteiro = (
    e: PointerEvent<HTMLDivElement>,
    persistirAgora: boolean,
  ) => {
    const rect = wheelRef.current?.getBoundingClientRect();
    if (!rect) return;
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const dist = Math.min(rect.width / 2, Math.hypot(dx, dy));
    // 0° no topo, sentido horário
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    const intensidade = (dist / (rect.width / 2)) * 100;
    aplicarHs(deg, intensidade, persistirAgora);
  };

  const handleWheelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const passoTom = e.shiftKey ? 15 : 5;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      aplicarHs(hs.tom + passoTom, hs.intensidade, true);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      aplicarHs(hs.tom - passoTom, hs.intensidade, true);
    } else if (e.key === "PageUp") {
      e.preventDefault();
      aplicarHs(hs.tom + 30, hs.intensidade, true);
    } else if (e.key === "PageDown") {
      e.preventDefault();
      aplicarHs(hs.tom - 30, hs.intensidade, true);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      aplicarHs(hs.tom, hs.intensidade + 5, true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      aplicarHs(hs.tom, hs.intensidade - 5, true);
    } else if (e.key === "Home") {
      e.preventDefault();
      aplicarHs(hs.tom, 100, true);
    } else if (e.key === "End") {
      e.preventDefault();
      aplicarHs(hs.tom, 0, true);
    }
  };

  const rad = ((hs.tom - 90) * Math.PI) / 180;
  const distPx = (hs.intensidade / 100) * (WHEEL_R - 10);
  const knobX = WHEEL_R + Math.cos(rad) * distPx;
  const knobY = WHEEL_R + Math.sin(rad) * distPx;

  const escuroEfetivo = resolverModoEfetivo(modo) === "escuro";
  const amostras: [string, string][] = [
    ["Fundo", paleta["--bg"] ?? (escuroEfetivo ? "#1A0C03" : "#FEE8B1")],
    ["Painel", paleta["--surface"] ?? (escuroEfetivo ? "#2B1505" : "#FFF6DE")],
    ["Topo", paleta["--top-bg"] ?? (escuroEfetivo ? "#2B1505" : "#F26954")],
    ["Destaque", paleta["--acc"]],
    ["Borda", paleta["--outline"] ?? (escuroEfetivo ? "#0B0401" : "#2B1505")],
  ];

  const textoDoBotao =
    paleta["--on-acc"] === "#FFFFFF" ? "branco" : "escuro";
  const corAlteradaPeloContraste = paleta["--acc"] !== corNormalizada;

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="panel">
        <h2>
          <NarutoText>Modo de cor</NarutoText>
        </h2>
        <p className="note-s" style={{ marginBottom: 12 }}>
          Escolha entre claro (mangá luminoso), escuro (obsidiana noturna de alto
          contraste) ou acompanhar o sistema operacional.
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

      {onNivelChange ? (
        <div className="panel">
          <h2>
            <NarutoText>Adaptação das cores</NarutoText>
          </h2>
          <p className="note-s" style={{ marginBottom: 12 }}>
            Defina o quanto a cor escolhida transforma o visual da loja (topo, títulos, painéis e fundo).
          </p>
          <div className="mode-grid" role="group" aria-label="Nível de adaptação das cores">
            {NIVEIS_ADAPTACAO.map((item) => (
              <button
                key={item.id}
                type="button"
                className="mode-opt"
                aria-pressed={nivel === item.id}
                onClick={() => onNivelChange(item.id)}
              >
                <b>{item.label}</b>
                <small>{item.descricao}</small>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="panel">
        <h2>
          <NarutoText>Cor do tema</NarutoText>
        </h2>
        <p className="note-s" style={{ marginBottom: 12 }}>
          Escolha um dos 14 estilos prontos ou qualquer tom em “Personalizada”. O
          contraste do texto, títulos e bordas é calculado automaticamente (WCAG AA).
        </p>

        <div
          className="accent-grid"
          role="group"
          aria-label="Cor de destaque"
        >
          {CORES_ATALHO.map((c) => (
            <button
              key={c.id}
              type="button"
              className="swatch-btn"
              style={{ "--sw": c.hex } as CSSProperties}
              aria-pressed={corNormalizada === c.hex && !personalizadaAberta}
              onClick={() => {
                const [h, s] = rgb2hsl(hex2rgb(c.hex));
                setHs({ tom: Math.round(h), intensidade: Math.round(s) });
                setErroHex(null);
                onCorChange(c.hex, true);
              }}
            >
              <span className="swatch-dot" aria-hidden="true" />
              <span>{c.label}</span>
            </button>
          ))}

          <button
            type="button"
            className="swatch-btn"
            style={{ "--sw": corNormalizada } as CSSProperties}
            aria-expanded={personalizadaAberta}
            aria-pressed={personalizadaAberta || !ehAtalho}
            onClick={() => {
              setPersonalizadaAberta((v) => !v);
              const [h, s] = rgb2hsl(hex2rgb(corNormalizada));
              setHs({ tom: Math.round(h), intensidade: Math.round(s) });
            }}
          >
            <span className="swatch-dot swatch-rainbow" aria-hidden="true" />
            <span>Personalizada</span>
          </button>
        </div>

        {personalizadaAberta ? (
          <div className="wheel-panel">
            <div className="wheel-wrap">
              <div
                ref={wheelRef}
                className="wheel-disk"
                role="slider"
                tabIndex={0}
                aria-label="Roda de cores do tema"
                aria-valuemin={0}
                aria-valuemax={360}
                aria-valuenow={hs.tom}
                aria-valuetext={`Tom ${hs.tom} graus, intensidade ${hs.intensidade}%`}
                onKeyDown={handleWheelKey}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  atualizarPorPonteiro(e, false);
                }}
                onPointerMove={(e) => {
                  if (e.buttons === 1 || e.pressure > 0) {
                    atualizarPorPonteiro(e, false);
                  }
                }}
                onPointerUp={(e) => {
                  atualizarPorPonteiro(e, true);
                }}
              >
                <span
                  className="wheel-knob"
                  style={{
                    left: `${knobX}px`,
                    top: `${knobY}px`,
                    background: corNormalizada,
                  }}
                />
              </div>
              <p className="note-s" style={{ textAlign: "center" }}>
                Arraste ou use ← → (tom) e ↑ ↓ (intensidade).
              </p>
            </div>

            <div className="wheel-controls">
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                <label htmlFor="campo-cor-hex" style={{ flex: 1 }}>
                  Código #RRGGBB
                  <input
                    id="campo-cor-hex"
                    value={hexTexto}
                    maxLength={7}
                    placeholder="#F4641E"
                    aria-invalid={erroHex ? "true" : undefined}
                    aria-describedby={erroHex ? "erro-cor-hex" : undefined}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setHexTexto(val);
                      if (/^#[0-9A-F]{6}$/.test(val)) {
                        setErroHex(null);
                        const [h, s] = rgb2hsl(hex2rgb(val));
                        setHs({
                          tom: Math.round(h),
                          intensidade: Math.round(s),
                        });
                        onCorChange(val, true);
                      }
                    }}
                    onBlur={() => {
                      if (!/^#[0-9A-F]{6}$/.test(hexTexto.trim())) {
                        setErroHex("Use o formato #RRGGBB, ex.: #2F7BEA.");
                      } else {
                        setErroHex(null);
                      }
                    }}
                  />
                </label>

                <label
                  htmlFor="campo-cor-nativa"
                  style={{ width: 52, flex: "none" }}
                >
                  <span className="sr">Seletor nativo de cor</span>
                  <input
                    id="campo-cor-nativa"
                    type="color"
                    value={corNormalizada}
                    style={{ padding: 4, cursor: "pointer" }}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setHexTexto(val);
                      setErroHex(null);
                      const [h, s] = rgb2hsl(hex2rgb(val));
                      setHs({ tom: Math.round(h), intensidade: Math.round(s) });
                      onCorChange(val, true);
                    }}
                  />
                </label>
              </div>

              {erroHex ? (
                <p id="erro-cor-hex" className="field-err" role="alert">
                  {erroHex}
                </p>
              ) : null}

              <p className="note-s" aria-live="polite">
                Texto dos botões: <strong>{textoDoBotao}</strong> (contraste{" "}
                {paleta.contrasteBotao}:1). As cores de texto são ajustadas
                sozinhas para continuar legíveis.
                {corAlteradaPeloContraste ? (
                  <>
                    {" "}
                    Cor aplicada nos botões: <strong>{paleta["--acc"]}</strong>.
                  </>
                ) : null}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {onKanaChange ? (
        <div className="panel">
          <h2>
            <NarutoText>Conforto</NarutoText>
          </h2>
          <p className="note-s" style={{ marginBottom: 12 }}>
            Letras japonesas passam bem devagar atrás do conteúdo. Com “reduzir movimento” ligado no
            aparelho, elas ficam paradas.
          </p>
          <div className="mode-grid" role="group" aria-label="Letras no fundo">
            <button type="button" className="mode-opt" aria-pressed={kanaAtivo} onClick={() => onKanaChange(true)}>
              <b>
                <NarutoText>Letras no fundo</NarutoText>
              </b>
              <small>Ligadas, discretas</small>
            </button>
            <button type="button" className="mode-opt" aria-pressed={!kanaAtivo} onClick={() => onKanaChange(false)}>
              <b>
                <NarutoText>Fundo limpo</NarutoText>
              </b>
              <small>Sem letras passando</small>
            </button>
          </div>
        </div>
      ) : null}

      <div className="panel">
        <h2>
          <NarutoText>Prévia imediata</NarutoText>
        </h2>
        <div className="theme-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/arte/logo-sw3.webp" alt="Logo SW3" className="preview-logo" width={68} height={48} />
          <span className="kind live">
            <NarutoText>Destaque</NarutoText>
          </span>
          <button type="button" className="btn sm" tabIndex={-1}>
            <NarutoText>Botão principal</NarutoText>
          </button>
          <button type="button" className="btn sec sm" tabIndex={-1}>
            <NarutoText>Secundário</NarutoText>
          </button>
          <span className="chip" aria-pressed="true">
            <NarutoText>Filtro ativo</NarutoText>
          </span>
          <span className="pal-badge">Contraste AA {paleta.contrasteBotao.replace(".", ",")}:1</span>
        </div>
        <div className="pal-strip">
          {amostras.map(([rotulo, cor]) => (
            <div key={rotulo} className="pal-chip">
              <span className="pal-sw" style={{ "--psw": cor } as CSSProperties} aria-hidden="true" />
              <span>{rotulo}</span>
            </div>
          ))}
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
            {usuarioHandle === "visitante"
              ? "Salvo neste navegador. Ao entrar com o Discord, também acompanha o seu perfil."
              : `Salvo neste navegador e sincronizado com o perfil de ${usuarioHandle}.`}
          </p>
          <button type="button" className="btn sec sm" onClick={onRestaurar}>
            <NarutoText>Restaurar padrão</NarutoText>
          </button>
        </div>
      </div>
    </div>
  );
}
