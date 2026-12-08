"use client";

import {
  GARGANTA_ABISMO_CFG,
  obterPrefsAbismoAtuais,
  ruidoSuave1D,
  type ConfigTentaculoPerfil,
} from "@/lib/garganta-abismo-config";
import type { Raridade } from "@/types";

interface Tentaculo {
  /** Posição base relativa ao canvas (borda do card). */
  bx: number;
  by: number;
  /** Ângulo base saindo da borda (radianos). */
  angulo: number;
  comprimento: number;
  espessura: number;
  velocidade: number;
  fase: number;
  seed: number;
  /** Se verdadeiro, curva abraçando/enrolando na borda do card. */
  enrolarBorda: boolean;
  direcaoEnrolar: 1 | -1;
}

interface InstanciaCardTentaculos {
  card: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  perfil: ConfigTentaculoPerfil;
  tentaculos: Tentaculo[];
  margem: number;
  larguraCard: number;
  alturaCard: number;
  docLeft: number;
  docTop: number;
  estado: "crescendo" | "ativo" | "recolhendo" | "mancha";
  progresso: number;
  manchaAlpha: number;
  ultimoTempo: number;
  reducedMotion: boolean;
}

function ehMobileToque(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(hover: none) and (pointer: coarse)").matches
  );
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Motor leve de tentáculos do Vazio (estilo Hollow Knight) em <canvas>.
 * - Só cria e anima o <canvas> enquanto o card está em hover/recolhendo.
 * - Integrado ao loop rAF único via `atualizar(agoraMs, mouseX, mouseY)`.
 */
export class MotorTentaculosAbismo {
  private instancias = new Map<HTMLElement, InstanciaCardTentaculos>();

  public temAtivos(): boolean {
    return this.instancias.size > 0;
  }

  public ativar(card: HTMLElement, raridade: Raridade, reducedMotion: boolean): void {
    const existente = this.instancias.get(card);
    if (existente) {
      existente.estado = "crescendo";
      existente.manchaAlpha = 1;
      existente.ultimoTempo = performance.now();
      return;
    }

    const perfil = GARGANTA_ABISMO_CFG.tentaculos.perfis[raridade] ?? GARGANTA_ABISMO_CFG.tentaculos.perfis.epico;
    const margem = GARGANTA_ABISMO_CFG.tentaculos.margemCanvas;
    const rect = card.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width));
    const h = Math.max(120, Math.round(rect.height));

    const canvas = document.createElement("canvas");
    canvas.className = "gg-tentaculo-canvas";
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round((w + margem * 2) * dpr);
    canvas.height = Math.round((h + margem * 2) * dpr);
    canvas.style.width = `${w + margem * 2}px`;
    canvas.style.height = `${h + margem * 2}px`;
    canvas.style.left = `${-margem}px`;
    canvas.style.top = `${-margem}px`;
    canvas.setAttribute("aria-hidden", "true");

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    card.appendChild(canvas);

    const multQtd = obterPrefsAbismoAtuais().qtdTentaculos * (ehMobileToque() ? 0.5 : 1);
    if (multQtd <= 0.05) {
      canvas.remove();
      return;
    }
    const qtd = Math.max(1, Math.min(12, Math.round(rand(perfil.qtdMin, perfil.qtdMax + 0.99) * multQtd)));
    const tentaculos: Tentaculo[] = [];

    for (let i = 0; i < qtd; i++) {
      // Distribui entre as 4 bordas e os 4 cantos
      const slot = i % 4;
      let bx = margem;
      let by = margem;
      let angulo = 0;

      if (slot === 0) {
        // Topo
        bx = margem + rand(w * 0.08, w * 0.92);
        by = margem + 1;
        angulo = -Math.PI / 2 + rand(-0.48, 0.48);
      } else if (slot === 1) {
        // Direita
        bx = margem + w - 1;
        by = margem + rand(h * 0.1, h * 0.9);
        angulo = rand(-0.48, 0.48);
      } else if (slot === 2) {
        // Base
        bx = margem + rand(w * 0.08, w * 0.92);
        by = margem + h - 1;
        angulo = Math.PI / 2 + rand(-0.48, 0.48);
      } else {
        // Esquerda
        bx = margem + 1;
        by = margem + rand(h * 0.1, h * 0.9);
        angulo = Math.PI + rand(-0.48, 0.48);
      }

      tentaculos.push({
        bx,
        by,
        angulo,
        comprimento: rand(perfil.compMin, perfil.compMax),
        espessura: rand(perfil.espMin, perfil.espMax),
        velocidade: perfil.velocidade * rand(0.8, 1.25),
        fase: rand(0, Math.PI * 2),
        seed: rand(1, 500),
        enrolarBorda: i % 3 === 0,
        direcaoEnrolar: Math.random() < 0.5 ? 1 : -1,
      });
    }

    this.instancias.set(card, {
      card,
      canvas,
      ctx,
      perfil,
      tentaculos,
      margem,
      larguraCard: w,
      alturaCard: h,
      docLeft: rect.left + window.scrollX,
      docTop: rect.top + window.scrollY,
      estado: "crescendo",
      progresso: reducedMotion ? 1 : 0.02,
      manchaAlpha: 1,
      ultimoTempo: performance.now(),
      reducedMotion,
    });
  }

  public desativar(card: HTMLElement): void {
    const inst = this.instancias.get(card);
    if (!inst) return;
    if (inst.estado === "crescendo" || inst.estado === "ativo") {
      inst.estado = "recolhendo";
      inst.ultimoTempo = performance.now();
    }
  }

  public limparTudo(): void {
    this.instancias.forEach((inst) => {
      inst.canvas.remove();
    });
    this.instancias.clear();
  }

  public atualizar(agoraMs: number, mouseX: number, mouseY: number): void {
    if (this.instancias.size === 0) return;
    const manchaMs = GARGANTA_ABISMO_CFG.tentaculos.manchaDuracaoMs;

    this.instancias.forEach((inst, card) => {
      const dt = Math.min(48, Math.max(4, agoraMs - inst.ultimoTempo));
      inst.ultimoTempo = agoraMs;

      if (inst.estado === "crescendo") {
        inst.progresso = Math.min(1, inst.progresso + dt / inst.perfil.crescimentoMs);
        if (inst.progresso >= 1) inst.estado = "ativo";
      } else if (inst.estado === "recolhendo") {
        inst.progresso = Math.max(0, inst.progresso - dt / inst.perfil.recolherMs);
        if (inst.progresso <= 0) {
          inst.estado = "mancha";
          inst.manchaAlpha = 0.72;
        }
      } else if (inst.estado === "mancha") {
        inst.manchaAlpha = Math.max(0, inst.manchaAlpha - dt / manchaMs);
        if (inst.manchaAlpha <= 0.01) {
          inst.canvas.remove();
          this.instancias.delete(card);
          return;
        }
      }

      this.desenharInstancia(inst, agoraMs / 1000, mouseX, mouseY);
    });
  }

  private desenharInstancia(
    inst: InstanciaCardTentaculos,
    tempoSeg: number,
    mouseX: number,
    mouseY: number,
  ): void {
    const { ctx, margem, larguraCard, alturaCard, tentaculos, perfil } = inst;
    const totalW = larguraCard + margem * 2;
    const totalH = alturaCard + margem * 2;
    ctx.clearRect(0, 0, totalW, totalH);

    // Coordenada do mouse no espaço local do canvas (posição do card cacheada; sem reflow no rAF)
    const localMx = mouseX - (inst.docLeft - window.scrollX) + margem;
    const localMy = mouseY - (inst.docTop - window.scrollY) + margem;

    // Ease cúbico suave para crescimento/recolhimento
    const p =
      inst.estado === "mancha"
        ? 0
        : 1 - Math.pow(1 - inst.progresso, 3);

    for (let i = 0; i < tentaculos.length; i++) {
      const t = tentaculos[i];

      // 1) Mancha de tinta na borda (fica visível no hover e esmaece em 1s ao sair)
      const alphaMancha = inst.estado === "mancha" ? inst.manchaAlpha : Math.min(0.65, p * 0.7);
      if (alphaMancha > 0.02) {
        ctx.save();
        ctx.globalAlpha = alphaMancha;
        ctx.fillStyle = "#020202";
        ctx.beginPath();
        ctx.ellipse(
          t.bx,
          t.by,
          t.espessura * 1.15,
          t.espessura * 0.72,
          t.angulo,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.strokeStyle = "rgba(235, 232, 224, 0.32)";
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.restore();
      }

      if (p <= 0.01) continue;

      // 2) Cadeia de segmentos orgânicos do tentáculo (Hollow Knight Void)
      const segs = 12;
      const compAtual = t.comprimento * p;
      const passo = compAtual / segs;
      const pts: { x: number; y: number; r: number }[] = [];

      let cx = t.bx;
      let cy = t.by;
      let ang = t.angulo;
      const angMouse = Math.atan2(localMy - t.by, localMx - t.bx);

      for (let s = 0; s <= segs; s++) {
        const frac = s / segs;
        const raio = Math.max(0.8, t.espessura * 0.55 * Math.pow(1 - frac, 1.35) * p);
        pts.push({ x: cx, y: cy, r: raio });

        if (s < segs) {
          const onda = inst.reducedMotion
            ? Math.sin(t.fase + frac * 3.1) * 0.12
            : Math.sin(tempoSeg * t.velocidade * 3.6 + t.fase - frac * 4.4) * 0.24 +
              ruidoSuave1D(t.seed + tempoSeg * t.velocidade * 1.3 + frac * 2.5) * 0.22;

          let alvoAng = ang + onda * (0.4 + frac * 0.9);

          // Alguns tentáculos se enrolam abraçando a borda do card
          if (t.enrolarBorda && frac > 0.32) {
            alvoAng += t.direcaoEnrolar * frac * 0.28;
          } else if (!inst.reducedMotion && frac > 0.35) {
            // Ponta inclina suavemente em direção ao cursor (querendo agarrar)
            let diff = angMouse - alvoAng;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            alvoAng += diff * perfil.atracaoCursor * frac * 0.28;
          }

          ang = alvoAng;
          cx += Math.cos(ang) * passo;
          cy += Math.sin(ang) * passo;
        }
      }

      // Constrói contorno fechado esquerda + ponta + direita (corpo preto sólido + contorno branco fino)
      const esq: { x: number; y: number }[] = [];
      const dir: { x: number; y: number }[] = [];

      for (let s = 0; s < pts.length; s++) {
        const cur = pts[s];
        const prox = pts[Math.min(pts.length - 1, s + 1)];
        const ant = pts[Math.max(0, s - 1)];
        const tx = prox.x - ant.x;
        const ty = prox.y - ant.y;
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        esq.push({ x: cur.x + nx * cur.r, y: cur.y + ny * cur.r });
        dir.push({ x: cur.x - nx * cur.r, y: cur.y - ny * cur.r });
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(esq[0].x, esq[0].y);
      for (let s = 1; s < esq.length; s++) {
        ctx.lineTo(esq[s].x, esq[s].y);
      }
      const ponta = pts[pts.length - 1];
      ctx.lineTo(ponta.x, ponta.y);
      for (let s = dir.length - 1; s >= 0; s--) {
        ctx.lineTo(dir[s].x, dir[s].y);
      }
      ctx.closePath();

      ctx.fillStyle = "#030303";
      ctx.fill();
      ctx.strokeStyle = "rgba(242, 238, 228, 0.88)";
      ctx.lineWidth = 1.25;
      ctx.lineJoin = "round";
      ctx.stroke();

      // Fio sutil vermelho-sangue bem escuro no núcleo dos tentáculos ABISMO
      if (inst.perfil === GARGANTA_ABISMO_CFG.tentaculos.perfis.epico && i % 2 === 0 && pts.length > 4) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let s = 1; s < pts.length - 2; s++) {
          ctx.lineTo(pts[s].x, pts[s].y);
        }
        ctx.strokeStyle = "rgba(110, 12, 16, 0.34)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

export const motorTentaculos = new MotorTentaculosAbismo();

/**
 * Efeito de compra no abismo: escurece a tela inteira e lança tentáculos de TODAS
 * as 4 bordas da tela em direção ao centro (~1s) puxando o item para dentro do abismo.
 */
export function dispararTentaculosCompraFullscreen(
  duracaoMs: number = GARGANTA_ABISMO_CFG.extras.compraTentaculosMs,
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      resolve();
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      resolve();
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.className = "gg-compra-tentaculos-canvas";
    canvas.setAttribute("aria-hidden", "true");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    document.body.appendChild(canvas);

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.remove();
      resolve();
      return;
    }

    const cxAlvo = w * 0.5;
    const cyAlvo = h * 0.5;
    const diag = Math.hypot(w, h) * 0.62;
    const total = ehMobileToque() ? 11 : 22;
    const fios = Array.from({ length: total }, (_, i) => {
      const lado = i % 4;
      let bx = 0;
      let by = 0;
      if (lado === 0) {
        bx = rand(w * 0.05, w * 0.95);
        by = -10;
      } else if (lado === 1) {
        bx = w + 10;
        by = rand(h * 0.05, h * 0.95);
      } else if (lado === 2) {
        bx = rand(w * 0.05, w * 0.95);
        by = h + 10;
      } else {
        bx = -10;
        by = rand(h * 0.05, h * 0.95);
      }
      const ang = Math.atan2(cyAlvo - by, cxAlvo - bx) + rand(-0.22, 0.22);
      return {
        bx,
        by,
        ang,
        comp: Math.min(diag, Math.hypot(cxAlvo - bx, cyAlvo - by) * rand(0.92, 1.18)),
        esp: rand(14, 28),
        fase: rand(0, Math.PI * 2),
        seed: rand(1, 300),
      };
    });

    const inicio = performance.now();
    const frame = (agora: number) => {
      const p = Math.min(1, (agora - inicio) / duracaoMs);
      const tempoS = agora / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Escurecimento dramático da tela inteira
      const escuro = p < 0.72 ? Math.min(0.92, p * 1.45) : Math.max(0, (1 - p) * 3.3);
      ctx.fillStyle = `rgba(0, 0, 0, ${escuro.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);

      // Crescimento rápido até 0.58 e puxada rápida de volta até 1.0
      const alcance =
        p < 0.58
          ? 1 - Math.pow(1 - p / 0.58, 3)
          : Math.max(0, 1 - Math.pow((p - 0.58) / 0.42, 2));

      for (const f of fios) {
        const compAtual = f.comp * alcance;
        if (compAtual < 6) continue;
        const segs = 14;
        const passo = compAtual / segs;
        let x = f.bx;
        let y = f.by;
        let ang = f.ang;
        const pts: { x: number; y: number; r: number }[] = [];
        for (let s = 0; s <= segs; s++) {
          const fr = s / segs;
          pts.push({ x, y, r: Math.max(1.2, f.esp * 0.5 * Math.pow(1 - fr, 1.25)) });
          if (s < segs) {
            const onda =
              Math.sin(tempoS * 7 + f.fase - fr * 5) * 0.16 +
              ruidoSuave1D(f.seed + tempoS * 2.4 + fr * 2.2) * 0.14;
            ang += onda * fr;
            x += Math.cos(ang) * passo;
            y += Math.sin(ang) * passo;
          }
        }
        const esq: { x: number; y: number }[] = [];
        const dir: { x: number; y: number }[] = [];
        for (let s = 0; s < pts.length; s++) {
          const cur = pts[s];
          const nxPt = pts[Math.min(pts.length - 1, s + 1)];
          const prPt = pts[Math.max(0, s - 1)];
          const tx = nxPt.x - prPt.x;
          const ty = nxPt.y - prPt.y;
          const len = Math.hypot(tx, ty) || 1;
          const nx = -ty / len;
          const ny = tx / len;
          esq.push({ x: cur.x + nx * cur.r, y: cur.y + ny * cur.r });
          dir.push({ x: cur.x - nx * cur.r, y: cur.y - ny * cur.r });
        }
        ctx.beginPath();
        ctx.moveTo(esq[0].x, esq[0].y);
        for (let s = 1; s < esq.length; s++) ctx.lineTo(esq[s].x, esq[s].y);
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        for (let s = dir.length - 1; s >= 0; s--) ctx.lineTo(dir[s].x, dir[s].y);
        ctx.closePath();
        ctx.fillStyle = "#030303";
        ctx.fill();
        ctx.strokeStyle = "rgba(242, 238, 228, 0.82)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      if (p < 1) {
        requestAnimationFrame(frame);
      } else {
        canvas.remove();
        resolve();
      }
    };
    requestAnimationFrame(frame);
  });
}
