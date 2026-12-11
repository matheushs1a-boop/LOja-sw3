"use client";

import { useEffect, useRef, useState } from "react";
import { T_MAXIMO, progresso } from "./motor-fenda";
import { assinarTickGarganta, definirAlvoFenda } from "@/lib/garganta-tick";
import { gargantaAudio } from "@/lib/garganta-audio";
import "./fenda-viva.css";

const CHAVE_SESSAO = "sw3:garganta-fenda";
/** Com "reduzir animações": a fenda aparece parada, num estágio intermediário. */
const T_REDUZIDO = 70;
/** Parado sem mexer: abre um pouco mais rápido ("não fique parado no escuro"). */
const OCIOSO_MS = 4000;
const FATOR_OCIOSO = 1.45;

function lerSessao(): { t: number; semente: number } | null {
  try {
    const bruto = window.sessionStorage.getItem(CHAVE_SESSAO);
    if (!bruto) return null;
    const v = JSON.parse(bruto) as { t?: unknown; semente?: unknown };
    const t = Number(v.t);
    const semente = Number(v.semente);
    if (!Number.isFinite(t) || !Number.isFinite(semente)) return null;
    return { t: Math.min(T_MAXIMO, Math.max(0, t)), semente };
  } catch {
    return null;
  }
}

function salvarSessao(t: number, semente: number) {
  try {
    window.sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify({ t, semente }));
  } catch {
    // Armazenamento bloqueado (aba anônima/navegador do Discord): a fenda só não retoma.
  }
}

/** Mantém o estágio persistente e a frase ambiente da fenda. */
export function FendaViva() {
  const faixaRef = useRef<HTMLDivElement>(null);
  const [estagio, setEstagio] = useState(1);

  useEffect(() => {
    const cena = faixaRef.current?.closest(".gg-hero")?.querySelector(".gg-cena-fenda");
    if (!cena) return;

    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const salvo = lerSessao();
    const semente = salvo?.semente ?? Math.floor(Math.random() * 2 ** 31);
    let t = reduzido ? Math.max(T_REDUZIDO, salvo?.t ?? 0) : (salvo?.t ?? 0);

    // Som: rangido a cada estágio novo, estalo com a 1ª rachadura (estágio 2) e de vez em quando
    // enquanto as rachaduras crescem (2–4); no estágio máximo, o batimento em loop.
    let estagioSom = 0;
    let proximoEstaloMs = 0;
    const somDoEstagio = (e: number, agoraMs: number) => {
      if (estagioSom === 0) {
        estagioSom = e;
        gargantaAudio.fendaEstagio(e, true);
        proximoEstaloMs = agoraMs + 15_000 + Math.random() * 15_000;
        return;
      }
      if (e !== estagioSom) {
        estagioSom = e;
        gargantaAudio.fendaEstagio(e);
        if (e === 2) window.setTimeout(() => gargantaAudio.fendaEstalo(), 1400);
        proximoEstaloMs = agoraMs + 15_000 + Math.random() * 15_000;
      } else if (e >= 2 && e <= 4 && agoraMs > proximoEstaloMs) {
        gargantaAudio.fendaEstalo();
        proximoEstaloMs = agoraMs + 15_000 + Math.random() * 15_000;
      }
    };

    const publicarEstagio = () => {
      const e = progresso(t).estagio;
      setEstagio((anterior) => (anterior === e ? anterior : e));
      document.documentElement.dataset.ggFenda = String(e);
      somDoEstagio(e, performance.now());
    };
    publicarEstagio();

    if (reduzido) {
      definirAlvoFenda(null);
      return () => {
        delete document.documentElement.dataset.ggFenda;
      };
    }

    let ultimaInteracao = performance.now();
    const aoAgir = () => {
      ultimaInteracao = performance.now();
    };
    const eventos = ["pointermove", "touchmove", "touchstart", "scroll", "keydown"] as const;
    eventos.forEach((evento) => window.addEventListener(evento, aoAgir, { passive: true }));

    let ultimoMs = 0;
    let ultimoSalvo = 0;
    let ultimaPublicacao = 0;
    const passo = (agoraMs: number) => {
      if (document.hidden) return;
      const dtMs = ultimoMs ? Math.min(100, agoraMs - ultimoMs) : 16;
      ultimoMs = agoraMs;
      const ocioso = agoraMs - ultimaInteracao > OCIOSO_MS;
      t = Math.min(T_MAXIMO, t + (dtMs / 1000) * (ocioso ? FATOR_OCIOSO : 1));

      if (agoraMs - ultimaPublicacao > 350) {
        ultimaPublicacao = agoraMs;
        const { x, y, width, height } = cena.getBoundingClientRect();
        const { denso } = progresso(t);
        definirAlvoFenda(denso > 0 ? { x: x + width / 2, y: y + height / 2, forca: denso * 0.85 } : null);
        publicarEstagio();
      }
      if (agoraMs - ultimoSalvo > 2000) {
        ultimoSalvo = agoraMs;
        salvarSessao(t, semente);
      }
    };

    // Usa o loop único da Garganta; se ele não estiver rodando, mantém um loop próprio.
    let ultimoTickLoop = 0;
    const sair = assinarTickGarganta((ms) => {
      ultimoTickLoop = performance.now();
      passo(ms);
    });
    let raf = 0;
    const proprio = (ms: number) => {
      raf = 0;
      if (document.hidden || performance.now() - ultimoTickLoop < 150) return;
      passo(ms);
      raf = requestAnimationFrame(proprio);
    };
    const vigia = window.setInterval(() => {
      if (!raf && !document.hidden && performance.now() - ultimoTickLoop > 250) {
        raf = requestAnimationFrame(proprio);
      }
    }, 300);

    const aoOcultar = () => {
      if (document.hidden) {
        ultimoMs = 0;
        salvarSessao(t, semente);
      }
    };
    document.addEventListener("visibilitychange", aoOcultar);
    window.addEventListener("pagehide", aoOcultar);

    return () => {
      salvarSessao(t, semente);
      sair();
      if (raf) cancelAnimationFrame(raf);
      window.clearInterval(vigia);
      eventos.forEach((evento) => window.removeEventListener(evento, aoAgir));
      document.removeEventListener("visibilitychange", aoOcultar);
      window.removeEventListener("pagehide", aoOcultar);
      definirAlvoFenda(null);
      gargantaAudio.fendaEstagio(1, true); // para o batimento ao sair
      delete document.documentElement.dataset.ggFenda;
    };
  }, []);

  return (
    <div ref={faixaRef} className="gg-fenda-viva" data-estagio={estagio} aria-hidden="true">
      <span className="gg-fenda-viva-frase">ela está se abrindo para você</span>
    </div>
  );
}
