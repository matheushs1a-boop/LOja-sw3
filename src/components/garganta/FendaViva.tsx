"use client";

import { useEffect, useRef, useState } from "react";
import { MotorFenda, T_MAXIMO, progresso } from "./motor-fenda";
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

/**
 * Fenda viva da Garganta: rasgo na escuridão com rabiscos de tinta procedurais que racha
 * e abre com o tempo de aba visível. Fica numa faixa própria no pé do banner, atrás do
 * conteúdo e sem receber cliques.
 */
export function FendaViva() {
  const faixaRef = useRef<HTMLDivElement>(null);
  const tintaRef = useRef<HTMLCanvasElement>(null);
  const vivaRef = useRef<HTMLCanvasElement>(null);
  const [estagio, setEstagio] = useState(1);

  useEffect(() => {
    const faixa = faixaRef.current;
    const tintaC = tintaRef.current;
    const vivaC = vivaRef.current;
    if (!faixa || !tintaC || !vivaC) return;

    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const salvo = lerSessao();
    const semente = salvo?.semente ?? Math.floor(Math.random() * 2 ** 31);
    let t = reduzido ? Math.max(T_REDUZIDO, salvo?.t ?? 0) : (salvo?.t ?? 0);

    let motor: MotorFenda | null = null;
    let eixoTela = { x: 0, y: 0 };
    let rect = faixa.getBoundingClientRect();
    let acima = 0;

    const montar = () => {
      const hero = faixa.closest(".gg-hero") as HTMLElement | null;
      const larg = Math.max(200, Math.round(faixa.clientWidth));
      const alturaFaixa = Math.max(48, faixa.clientHeight);
      // As linhas escapam para cima, por trás do texto do banner (sem cobri-lo: ficam atrás).
      acima = Math.round(Math.min(320, Math.max(80, (hero?.clientHeight ?? 360) - alturaFaixa) * 0.85));
      const abaixo = 8;
      const alturaTotal = alturaFaixa + acima + abaixo;
      for (const c of [tintaC, vivaC]) {
        c.style.top = `${-acima}px`;
        c.style.height = `${alturaTotal}px`;
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      try {
        motor = new MotorFenda(tintaC, vivaC, {
          largura: larg,
          altura: alturaTotal,
          eixoY: acima + alturaFaixa * 0.56,
          faixa: alturaFaixa,
          dpr,
          semente,
        });
      } catch {
        motor = null;
        return;
      }
      motor.avancar(t); // avanço rápido: retoma de onde parou
      motor.desenharViva(t, performance.now() / 1000, 0);
      rect = faixa.getBoundingClientRect();
    };
    montar();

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

    // Interação: ponteiro perto agita; parado sem mexer acelera a abertura.
    let ponteiro = { x: -9999, y: -9999 };
    let ultimaInteracao = performance.now();
    const aoMover = (e: PointerEvent) => {
      ponteiro = { x: e.clientX, y: e.clientY };
      ultimaInteracao = performance.now();
    };
    const aoTocar = (e: TouchEvent) => {
      const toque = e.touches[0];
      if (toque) ponteiro = { x: toque.clientX, y: toque.clientY };
      ultimaInteracao = performance.now();
    };
    const aoAgir = () => {
      ultimaInteracao = performance.now();
    };
    window.addEventListener("pointermove", aoMover, { passive: true });
    window.addEventListener("touchmove", aoTocar, { passive: true });
    window.addEventListener("touchstart", aoTocar, { passive: true });
    window.addEventListener("scroll", aoAgir, { passive: true });
    window.addEventListener("keydown", aoAgir);

    let ultimoMs = 0;
    let ultimoSalvo = 0;
    let frames = 0;
    let mediaDt = 16;
    let lentos = 0;
    let agitacao = 0;

    const passo = (agoraMs: number) => {
      if (!motor) return;
      if (document.hidden) {
        ultimoMs = 0;
        return;
      }
      const dtMs = ultimoMs ? Math.min(100, agoraMs - ultimoMs) : 16;
      ultimoMs = agoraMs;
      frames++;

      // Queda de FPS: reduz o trabalho uma vez.
      mediaDt = mediaDt * 0.95 + dtMs * 0.05;
      if (mediaDt > 28) lentos++;
      else lentos = Math.max(0, lentos - 1);
      if (lentos > 90) motor.reduzirQualidade();

      if (frames % 15 === 0) {
        rect = faixa.getBoundingClientRect();
        eixoTela = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
      const ocioso = agoraMs - ultimaInteracao > OCIOSO_MS;
      if (t < T_MAXIMO) t = Math.min(T_MAXIMO, t + (dtMs / 1000) * (ocioso ? FATOR_OCIOSO : 1));

      // Agitação: distância do ponteiro à faixa da fenda.
      const dy = Math.max(0, Math.abs(ponteiro.y - (rect.top + rect.height / 2)) - rect.height / 2);
      const dentroX = ponteiro.x >= rect.left - 40 && ponteiro.x <= rect.right + 40;
      const alvoAgit = dentroX ? Math.max(0, 1 - dy / 170) : 0;
      agitacao += (alvoAgit - agitacao) * 0.08;

      motor.avancar(t);
      motor.desenharViva(t, agoraMs / 1000, agitacao);

      const p = progresso(t);
      // Estágio 4+: os olhos da criatura olham para a fenda.
      definirAlvoFenda(p.denso > 0 ? { x: eixoTela.x, y: eixoTela.y, forca: p.denso * 0.85 } : null);
      if (frames % 20 === 0) publicarEstagio();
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

    let tResize: number | undefined;
    const aoRedimensionar = () => {
      window.clearTimeout(tResize);
      tResize = window.setTimeout(montar, 250);
    };
    window.addEventListener("resize", aoRedimensionar);

    return () => {
      salvarSessao(t, semente);
      sair();
      if (raf) cancelAnimationFrame(raf);
      window.clearInterval(vigia);
      window.clearTimeout(tResize);
      window.removeEventListener("pointermove", aoMover);
      window.removeEventListener("touchmove", aoTocar);
      window.removeEventListener("touchstart", aoTocar);
      window.removeEventListener("scroll", aoAgir);
      window.removeEventListener("keydown", aoAgir);
      document.removeEventListener("visibilitychange", aoOcultar);
      window.removeEventListener("pagehide", aoOcultar);
      window.removeEventListener("resize", aoRedimensionar);
      definirAlvoFenda(null);
      gargantaAudio.fendaEstagio(1, true); // para o batimento ao sair
      delete document.documentElement.dataset.ggFenda;
    };
  }, []);

  return (
    <div ref={faixaRef} className="gg-fenda-viva" data-estagio={estagio} aria-hidden="true">
      <canvas ref={vivaRef} className="gg-fenda-viva-cv" />
      <canvas ref={tintaRef} className="gg-fenda-viva-cv" />
      <span className="gg-fenda-viva-frase">ela está se abrindo para você</span>
    </div>
  );
}
