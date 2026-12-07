"use client";

import "./garganta-global.css";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { estaGargantaAtiva } from "@/lib/garganta";
import { MotorFenda, T_MAXIMO } from "./motor-fenda";

const CHAVE_PORTAL = "sw3:garganta-portal";
/** Já começa visível como um rasgo com blocos e agulhas verticais, e continua abrindo com o tempo. */
const T_INICIAL = 78;
const T_REDUZIDO = 105;
const OCIOSO_MS = 4000;
const FATOR_OCIOSO = 1.45;

const DIMENSOES = {
  sutil: { w: 136, h: 122 },
  media: { w: 184, h: 164 },
  visivel: { w: 236, h: 210 },
} as const;

function lerPortal(): { t: number; semente: number } | null {
  try {
    const bruto = window.sessionStorage.getItem(CHAVE_PORTAL);
    if (!bruto) return null;
    const v = JSON.parse(bruto) as { t?: unknown; semente?: unknown };
    const t = Number(v.t);
    const semente = Number(v.semente);
    if (!Number.isFinite(t) || !Number.isFinite(semente)) return null;
    return { t: Math.min(T_MAXIMO, Math.max(T_INICIAL, t)), semente };
  } catch {
    return null;
  }
}

function salvarPortal(t: number, semente: number) {
  try {
    window.sessionStorage.setItem(CHAVE_PORTAL, JSON.stringify({ t, semente }));
  } catch {
    // sessionStorage bloqueado em webview/aba privada: ignora sem erro.
  }
}

/**
 * A fenda procedural da Garganta escondida em uma aba do site.
 * Massa caótica de rabiscos de tinta preta em blocos irregulares, vazio pálido granulado,
 * linhas verticais finas e longas e eixo horizontal tremendo — cresce organicamente com o tempo.
 * Ao clicar, leva o jogador para o Mercado Negro ("A Garganta · SW3").
 */
export function FendaGarganta() {
  const pathname = usePathname();
  const { gargantaConfig, dentroDaGarganta, transicaoGarganta, entrarNaGarganta } = useApp();
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  const btnRef = useRef<HTMLButtonElement>(null);
  const vivaRef = useRef<HTMLCanvasElement>(null);
  const tintaRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!gargantaConfig.expiraEm) return;
    const id = setInterval(() => setAgoraMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, [gargantaConfig.expiraEm]);

  const rotaCorresponde =
    Boolean(pathname) &&
    !pathname.startsWith("/admin") &&
    (pathname === gargantaConfig.abaAlvo ||
      (gargantaConfig.abaAlvo === "/loja" && pathname === "/"));

  const visivel =
    !dentroDaGarganta &&
    transicaoGarganta === "idle" &&
    rotaCorresponde &&
    estaGargantaAtiva(gargantaConfig, agoraMs);

  const discrecao = gargantaConfig.discrecao;

  useEffect(() => {
    if (!visivel) return;
    const btn = btnRef.current;
    const vivaC = vivaRef.current;
    const tintaC = tintaRef.current;
    if (!btn || !vivaC || !tintaC) return;

    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const salvo = lerPortal();
    const semente = salvo?.semente ?? Math.floor(Math.random() * 2 ** 31);
    let t = reduzido ? T_REDUZIDO : (salvo?.t ?? T_INICIAL);

    let motor: MotorFenda | null = null;
    const montar = () => {
      const mobile = window.innerWidth < 520;
      const base = DIMENSOES[discrecao] ?? DIMENSOES.media;
      const larg = Math.round(base.w * (mobile ? 0.84 : 1));
      const alt = Math.round(base.h * (mobile ? 0.84 : 1));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      try {
        motor = new MotorFenda(tintaC, vivaC, {
          largura: larg,
          altura: alt,
          eixoY: alt * 0.5,
          faixa: alt * 0.56,
          dpr,
          semente,
          modo: "portal",
        });
      } catch {
        motor = null;
        return;
      }
      motor.avancar(t);
      motor.desenharViva(t, performance.now() / 1000, 0);
    };
    montar();

    if (reduzido) return;

    let ponteiro = { x: -9999, y: -9999 };
    let ultimaInteracao = performance.now();
    let hover = false;
    const aoMover = (e: PointerEvent) => {
      ponteiro = { x: e.clientX, y: e.clientY };
      ultimaInteracao = performance.now();
    };
    const aoEntrar = () => {
      hover = true;
      ultimaInteracao = performance.now();
    };
    const aoSair = () => {
      hover = false;
    };
    const aoAgir = () => {
      ultimaInteracao = performance.now();
    };

    window.addEventListener("pointermove", aoMover, { passive: true });
    window.addEventListener("scroll", aoAgir, { passive: true });
    btn.addEventListener("pointerenter", aoEntrar);
    btn.addEventListener("pointerleave", aoSair);

    let raf = 0;
    let ultimoMs = 0;
    let ultimoSalvo = 0;
    let frames = 0;
    let mediaDt = 16;
    let lentos = 0;
    let agitacao = 0;
    let rect = btn.getBoundingClientRect();

    const frame = (agora: number) => {
      raf = 0;
      if (!motor) return;
      if (document.hidden) {
        ultimoMs = 0;
        return;
      }
      const dtMs = ultimoMs ? Math.min(100, agora - ultimoMs) : 16;
      ultimoMs = agora;
      frames++;

      mediaDt = mediaDt * 0.95 + dtMs * 0.05;
      if (mediaDt > 28) lentos++;
      else lentos = Math.max(0, lentos - 1);
      if (lentos > 90) motor.reduzirQualidade();

      if (frames % 20 === 0) rect = btn.getBoundingClientRect();

      const ocioso = agora - ultimaInteracao > OCIOSO_MS;
      if (t < T_MAXIMO) t = Math.min(T_MAXIMO, t + (dtMs / 1000) * (ocioso ? FATOR_OCIOSO : 1));

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dist = Math.hypot(ponteiro.x - cx, ponteiro.y - cy);
      const alvoAgit = hover ? 1 : Math.max(0, 1 - dist / 180);
      agitacao += (alvoAgit - agitacao) * 0.1;

      motor.avancar(t);
      motor.desenharViva(t, agora / 1000, agitacao);

      if (agora - ultimoSalvo > 2000) {
        ultimoSalvo = agora;
        salvarPortal(t, semente);
      }
      raf = requestAnimationFrame(frame);
    };

    const iniciar = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };
    iniciar();

    const aoVisibilidade = () => {
      if (document.hidden) {
        ultimoMs = 0;
        salvarPortal(t, semente);
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      } else {
        iniciar();
      }
    };
    document.addEventListener("visibilitychange", aoVisibilidade);
    window.addEventListener("pagehide", aoVisibilidade);

    let tResize: number | undefined;
    const aoResize = () => {
      window.clearTimeout(tResize);
      tResize = window.setTimeout(montar, 250);
    };
    window.addEventListener("resize", aoResize);

    return () => {
      salvarPortal(t, semente);
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(tResize);
      window.removeEventListener("pointermove", aoMover);
      window.removeEventListener("scroll", aoAgir);
      btn.removeEventListener("pointerenter", aoEntrar);
      btn.removeEventListener("pointerleave", aoSair);
      document.removeEventListener("visibilitychange", aoVisibilidade);
      window.removeEventListener("pagehide", aoVisibilidade);
      window.removeEventListener("resize", aoResize);
    };
  }, [visivel, discrecao]);

  if (!visivel) return null;

  const leftPct = Math.max(10, Math.min(90, gargantaConfig.posX));
  const topPct = Math.max(16, Math.min(84, gargantaConfig.posY));

  return (
    <button
      ref={btnRef}
      type="button"
      className={`gg-fenda gg-fenda-${discrecao}`}
      style={
        {
          left: `${leftPct}%`,
          // O CSS usa --gg-top e, no celular, limita a altura para não cobrir a barra de abas.
          "--gg-top": `${topPct}%`,
        } as CSSProperties
      }
      onClick={() => entrarNaGarganta()}
      aria-label="Uma fenda de tinta rasga o espaço. Entrar na Garganta."
      title="...a fenda está se abrindo..."
    >
      <span className="gg-fenda-aura" aria-hidden="true" />
      <canvas ref={vivaRef} className="gg-fenda-cv" aria-hidden="true" />
      <canvas ref={tintaRef} className="gg-fenda-cv" aria-hidden="true" />
      <span className="gg-fenda-dica" aria-hidden="true">
        ENTRAR
      </span>
    </button>
  );
}
