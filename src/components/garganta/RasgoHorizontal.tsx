"use client";

import { useEffect, useId, useRef, useState } from "react";
import { assinarTickGarganta } from "@/lib/garganta-tick";

/**
 * ============================================================================
 * CONFIG — Parâmetros ajustáveis do terror da cena "A Garganta · SW3"
 * Calibre aqui intervalos, chances, deslocamento das pupilas, cores e som.
 * ============================================================================
 */
export const CONFIG = {
  /** Cores (paleta P&B com vermelho apenas no evento raro de olho vermelho) */
  colors: {
    sclera: "#fafafa",
    iris: "#151517",
    pupil: "#050505",
    eyelid: "#000000",
    eyelidRim: "#2b2b2e",
    redEye: "#8b0000",
    redEyeGlint: "#ff9b9b",
    veinDark: "#060608",
    veinEdge: "#6e6e74",
  },

  /** 1. Piscadas independentes por olho */
  blink: {
    intervalMinMs: 2000,
    intervalMaxMs: 9000,
    /** Separação mínima entre agendamentos de dois olhos (evita sincronia acidental) */
    antiSyncGapMs: 420,
    durationMinMs: 120,
    durationMaxMs: 220,
    /** Fração da duração para fechar rápido vs segurar vs abrir mais devagar */
    closeRatio: 0.34,
    holdRatio: 0.12,
    /** Chance de piscada dupla (~15%) */
    doubleChance: 0.15,
    doubleGapMinMs: 80,
    doubleGapMaxMs: 135,
    /** Chance de ficar semicerrado desconfiado (~5%) */
    squintChance: 0.05,
    squintMinMs: 1000,
    squintMaxMs: 2000,
    squintCloseMin: 0.44,
    squintCloseMax: 0.54,
  },

  /** 2. Olhos que observam */
  pupil: {
    /** Limite de deslocamento da pupila dentro de cada olho (unidades SVG) */
    maxOffsetX: 7.4,
    maxOffsetY: 4.1,
    /** Suavização por lerp (fator a 60fps; adaptado por dt) */
    lerp: 0.14,
    /** Atraso individual por olho ao perceber o cursor (0–150 ms) */
    delayMinMs: 0,
    delayMaxMs: 150,
    /** Tempo parado sem mexer o cursor antes dos olhos desviarem procurando algo */
    idleSearchAfterMs: 3000,
    /** Duração do ciclo de busca aleatória e do retorno fixando no usuário */
    searchPhaseMinMs: 3200,
    searchPhaseMaxMs: 5200,
    refocusPhaseMinMs: 2200,
    refocusPhaseMaxMs: 3800,
    /** Intervalo entre cada olhar desviado durante a busca */
    searchGlanceMinMs: 850,
    searchGlanceMaxMs: 1950,
    /** Distância (px) do cursor ao olho para contrair a pupila e piscar de susto */
    proximityRadiusPx: 78,
    scaredScale: 0.6,
    startleCooldownMs: 2800,
  },

  /** 3. Eventos raros de susto (sutis) */
  scares: {
    /** Todos os olhos fecham juntos + fenda escurece + abrem fixos no cursor */
    collectiveCloseMinMs: 20000,
    collectiveCloseMaxMs: 40000,
    collectiveCloseHoldMs: 600,
    collectiveDarkenOpacity: 0.78,
    /** Um olho fica vermelho (#8b0000) raramente (~1 a cada 60 s) */
    redEyeMinMs: 48000,
    redEyeMaxMs: 74000,
    redEyeDurationMinMs: 2000,
    redEyeDurationMaxMs: 3000,
  },

  /** 4. Atmosfera da fenda */
  atmosphere: {
    /** Respiração vertical 1.00 → 1.04 em ~4 s com curva irregular */
    breathPeriodMs: 4000,
    breathAmplitude: 0.04,
    /** Tremeluzir irregular dos raios nas bordas */
    rayFlickerMinOpacity: 0.08,
    rayFlickerMaxOpacity: 0.9,
    /** Pulso lento das veias/rachaduras */
    veinPulsePeriodMs: 8800,
    /** Glitch RGB do título (1–2 px por ~100 ms a cada 6–15 s) */
    titleGlitchMinMs: 6000,
    titleGlitchMaxMs: 15000,
    titleGlitchDurationMs: 100,
    titleGlitchShiftMinPx: 1,
    titleGlitchShiftMaxPx: 2,
    /** Troca rápida de palavra na frase inferior ("dentro" → "pra sempre") */
    phraseSwapMinMs: 6500,
    phraseSwapMaxMs: 13500,
    phraseSwapDurationMs: 300,
  },

  /** 5. Som opcional (desligado por padrão; só inicia após clique) */
  audio: {
    droneVolume: 0.16,
    droneFreqA: 41,
    droneFreqB: 42.35,
    wetBlinkChance: 0.28,
    wetBlinkVolume: 0.085,
    wetBlinkCooldownMs: 1200,
  },

  /** 6. Acessibilidade (prefers-reduced-motion: reduce) */
  reducedMotion: {
    blinkIntervalMultiplier: 1.65,
    blinkDurationMultiplier: 1.8,
  },
} as const;

const MQ_MOBILE = "(hover: none) and (pointer: coarse)";
const MQ_REDUCED = "(prefers-reduced-motion: reduce)";

/** Contorno horizontal da fenda escura (arte SVG existente preservada). */
const RASGO =
  "M150 180 190 176 224 168 246 166 278 152 294 155 326 136 348 138 374 120 403 119 421 106 450 108 470 95 494 100 518 96 543 108 564 105 592 120 621 122 646 137 672 139 699 153 729 156 750 166 789 170 822 178 850 180 825 184 791 189 767 197 740 198 716 211 688 212 653 229 628 228 599 245 570 244 546 258 520 253 496 265 473 256 449 260 426 249 401 251 376 235 348 233 328 220 305 221 276 207 250 206 227 195 203 192 177 184Z";

/** Pontos ao longo das bordas superior e inferior de onde saem os raios. */
const BORDAS: readonly [number, number, number][] = [
  [194, 176, 192],
  [246, 166, 205],
  [292, 154, 213],
  [327, 135, 220],
  [358, 131, 234],
  [388, 119, 243],
  [413, 112, 249],
  [439, 107, 254],
  [465, 98, 258],
  [486, 99, 261],
  [503, 99, 262],
  [523, 98, 254],
  [538, 105, 255],
  [560, 105, 250],
  [581, 114, 245],
  [605, 121, 242],
  [633, 128, 229],
  [665, 139, 223],
  [699, 153, 208],
  [748, 166, 198],
  [804, 175, 187],
];

/** Garras existentes nas bordas internas da fenda. */
const GARRAS = [
  "M468 156Q428 149 380 131Q345 119 333 127L319 144 323 155 330 140 338 137 333 151 338 158 345 139 353 138 348 150 355 153 361 139Q410 153 451 168Z",
  "M527 153Q580 142 622 128Q649 119 665 133L675 146 671 156 663 142 656 139 662 154 656 160 649 141 641 140 645 154 638 155 631 141Q581 152 542 168Z",
  "M456 199Q421 215 372 224Q348 227 338 224L324 215 325 207 335 214 344 215 337 203 343 198 353 215 360 215 355 205 361 201 369 215Q412 207 444 188Z",
  "M541 199Q578 217 627 224Q648 230 664 223L678 213 676 205 665 213 656 215 663 203 657 198 647 216 640 215 645 204 638 201 631 215Q588 209 555 189Z",
];

/** Veias/rachaduras finas saindo da fenda (primárias sempre ativas; secundárias ocultas no mobile). */
const VEIAS_PRIMARIAS = [
  "M156 180 L124 174 L111 179 L84 169 L47 172 M111 179 L95 192 L76 198",
  "M844 180 L878 189 L898 185 L923 197 L968 192 M898 185 L916 171 L942 166",
  "M327 137 L309 114 L285 110 L274 90 M309 114 L322 93",
  "M408 250 L389 266 L361 273 L348 294 M389 266 L404 287",
  "M674 139 L694 115 L716 109 L727 92 M694 115 L681 95",
  "M614 236 L631 251 L662 257 L680 282 M631 251 L618 274",
];

const VEIAS_SECUNDARIAS = [
  "M233 166 L214 147 L194 143 M214 147 L225 129",
  "M252 206 L232 223 L210 227 L195 244",
  "M470 96 L461 73 L446 58 M461 73 L477 56",
  "M535 104 L547 80 L564 67 M547 80 L533 61",
  "M496 264 L504 289 L492 311 M504 289 L520 306",
  "M758 167 L776 149 L797 144 M754 198 L774 214 L798 221",
];

/** 8 olhos espalhados dentro da fenda horizontal, emoldurando o título central. */
interface SpecOlho {
  cx: number;
  cy: number;
  escala: number;
  rot: number;
  atrasoMs: number;
}

const OLHOS_FENDA: readonly SpecOlho[] = [
  { cx: 292, cy: 180, escala: 0.74, rot: -6, atrasoMs: 12 },
  { cx: 372, cy: 151, escala: 1.06, rot: 11, atrasoMs: 42 },
  { cx: 452, cy: 127, escala: 0.9, rot: 9, atrasoMs: 88 },
  { cx: 550, cy: 128, escala: 0.92, rot: -10, atrasoMs: 132 },
  { cx: 630, cy: 153, escala: 1.08, rot: -12, atrasoMs: 26 },
  { cx: 706, cy: 182, escala: 0.72, rot: 7, atrasoMs: 148 },
  { cx: 434, cy: 224, escala: 0.98, rot: -5, atrasoMs: 68 },
  { cx: 568, cy: 223, escala: 1.0, rot: 6, atrasoMs: 108 },
];

/** Raios gerados deterministicamente a partir das bordas (metade oculta no mobile). */
interface SpecRaio {
  id: number;
  x: number;
  y: number;
  lado: 1 | -1;
  largura: number;
  altura: number;
  freqA: number;
  freqB: number;
  fase: number;
  secundario: boolean;
}

const RAIOS_BORDA: readonly SpecRaio[] = BORDAS.flatMap(([x, cima, baixo], i) =>
  [cima, baixo].flatMap((y, ladoIdx) => {
    const n = i * 2 + ladoIdx;
    const altura = 22 + ((n * 37) % 68) * (1 - Math.abs(x - 500) / 480);
    return {
      id: n,
      x: x + ((n % 3) - 1) * 3,
      y,
      lado: (ladoIdx ? 1 : -1) as 1 | -1,
      largura: 0.75 + (n % 4) * 0.36,
      altura,
      freqA: 1.7 + (n % 7) * 0.68,
      freqB: 4.3 + (n % 5) * 1.15,
      fase: n * 1.93,
      secundario: i % 2 === 1,
    };
  }),
);

/** Caminho da esclera (reaproveitado diretamente da arte original de RasgoHorizontal). */
const PATH_ESCLERA = "M-20 0Q-7-15 0-9Q10-11 20 0Q7 11 0 9Q-10 12-20 0Z";
const PATH_PUPILA = "M0-8Q8 0 0 8Q-8 0 0-8Z";

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function escutarMediaQuery(mq: MediaQueryList, onChange: () => void): () => void {
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }
  mq.addListener(onChange);
  return () => mq.removeListener(onChange);
}

/**
 * Controlador de áudio Web Audio exclusivo do botão "ouvir o abismo".
 * Desligado por padrão; só cria/inicia o AudioContext de forma síncrona no clique (Safari iOS safe).
 */
class AbismoDroneSom {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private nodes: AudioNode[] = [];
  private ativos = false;
  private ultimoMolhadoMs = 0;

  public estaAtivo(): boolean {
    return this.ativos;
  }

  public ativar(): boolean {
    if (typeof window === "undefined") return false;
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return false;

    try {
      if (!this.ctx) {
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      const ctx = this.ctx;
      const now = ctx.currentTime;

      if (!this.noiseBuf) {
        const len = Math.floor(ctx.sampleRate * 2);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.04 * white) / 1.04;
          ch[i] = clamp(last * 3.2, -1, 1);
        }
        this.noiseBuf = buf;
      }

      if (!this.master) {
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.connect(ctx.destination);
        this.master = master;

        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(145, now);
        lp.Q.value = 1.4;
        lp.connect(master);

        const oscA = ctx.createOscillator();
        oscA.type = "sine";
        oscA.frequency.setValueAtTime(CONFIG.audio.droneFreqA, now);
        const gA = ctx.createGain();
        gA.gain.value = 0.62;
        oscA.connect(gA);
        gA.connect(lp);

        const oscB = ctx.createOscillator();
        oscB.type = "triangle";
        oscB.frequency.setValueAtTime(CONFIG.audio.droneFreqB, now);
        const gB = ctx.createGain();
        gB.gain.value = 0.28;
        oscB.connect(gB);
        gB.connect(lp);

        // Leve modulação orgânica da respiração do abismo no filtro do drone
        const lfo = ctx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.setValueAtTime(0.16, now);
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 32;
        lfo.connect(lfoGain);
        lfoGain.connect(lp.frequency);

        // Cama de ruído grave contínuo em loop
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuf;
        noise.loop = true;
        const nLp = ctx.createBiquadFilter();
        nLp.type = "lowpass";
        nLp.frequency.setValueAtTime(115, now);
        const nG = ctx.createGain();
        nG.gain.value = 0.34;
        noise.connect(nLp);
        nLp.connect(nG);
        nG.connect(master);

        oscA.start(now);
        oscB.start(now);
        lfo.start(now);
        noise.start(now);

        this.nodes = [oscA, oscB, lfo, noise, lp, nLp, gA, gB, lfoGain, nG];
      }

      this.ativos = true;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(CONFIG.audio.droneVolume, now, 0.35);
      return true;
    } catch {
      return false;
    }
  }

  public desativar(): void {
    this.ativos = false;
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      try {
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setTargetAtTime(0.0001, now, 0.14);
      } catch {
        // ignore
      }
    }
  }

  public definirVisivel(visivel: boolean): void {
    if (!this.ativos || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    try {
      if (visivel && this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(
        visivel ? CONFIG.audio.droneVolume : 0.0001,
        now,
        0.15,
      );
    } catch {
      // ignore
    }
  }

  /** Som molhado e baixo disparado em algumas piscadas. */
  public tocarPiscadaMolhada(agoraMs: number): void {
    if (!this.ativos || !this.ctx || !this.noiseBuf) return;
    if (agoraMs - this.ultimoMolhadoMs < CONFIG.audio.wetBlinkCooldownMs) return;
    if (Math.random() > CONFIG.audio.wetBlinkChance) return;
    this.ultimoMolhadoMs = agoraMs;

    try {
      const ctx = this.ctx;
      if (ctx.state !== "running") return;
      const now = ctx.currentTime;

      // Estalo úmido curto (bandpass descendo rápido)
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(760 + Math.random() * 280, now);
      bp.frequency.exponentialRampToValueAtTime(210 + Math.random() * 70, now + 0.085);
      bp.Q.value = 5.2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(CONFIG.audio.wetBlinkVolume, now + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(now, Math.random() * 1.2, 0.11);

      // Sub-toque abafado de pálpebra
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(125 + Math.random() * 25, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.065);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, now);
      og.gain.linearRampToValueAtTime(CONFIG.audio.wetBlinkVolume * 0.42, now + 0.01);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);
      osc.connect(og);
      og.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // ignore
    }
  }

  public destruir(): void {
    this.ativos = false;
    for (const n of this.nodes) {
      try {
        if ("stop" in n && typeof (n as OscillatorNode).stop === "function") {
          (n as OscillatorNode).stop();
        }
        n.disconnect();
      } catch {
        // ignore
      }
    }
    this.nodes = [];
    this.master = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuf = null;
  }
}

export const abismoSom = new AbismoDroneSom();

type BlinkPhase = "open" | "closing" | "hold" | "opening" | "doubleGap" | "squintHold";

interface EstadoOlho {
  spec: SpecOlho;
  px: number;
  py: number;
  scale: number;
  blinkPhase: BlinkPhase;
  phaseStart: number;
  phaseDur: number;
  closeDur: number;
  holdDur: number;
  openDur: number;
  targetClose: number;
  closeAmt: number;
  doublePending: boolean;
  squintPending: boolean;
  nextBlinkAt: number;
  lastStartleAt: number;
  searchX: number;
  searchY: number;
  nextGlanceAt: number;
  redOpacity: number;
  lastPxStr: string;
  lastLidStr: string;
  lastRedStr: string;
}

interface AmostraPonteiro {
  t: number;
  x: number;
  y: number;
}

export function RasgoHorizontal() {
  const raizRef = useRef<HTMLSpanElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const respiraRef = useRef<SVGGElement>(null);
  const escuroRef = useRef<SVGUseElement>(null);
  const veiasPrimRef = useRef<SVGGElement>(null);
  const veiasSecRef = useRef<SVGGElement>(null);

  const pupilRefs = useRef<(SVGGElement | null)[]>([]);
  const topLidRefs = useRef<(SVGGElement | null)[]>([]);
  const botLidRefs = useRef<(SVGGElement | null)[]>([]);
  const redRefs = useRef<(SVGGElement | null)[]>([]);
  const rayRefs = useRef<(SVGRectElement | null)[]>([]);

  const [isMobile, setIsMobile] = useState(false);

  const prefixo = useId();
  const id = (nome: string) => `${prefixo}-${nome}`;
  const href = (nome: string) => `#${id(nome)}`;
  const url = (nome: string) => `url(${href(nome)})`;

  // Detecta mobile via matchMedia('(hover: none) and (pointer: coarse)')
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia(MQ_MOBILE);
    const sync = () => setIsMobile(mq.matches);
    sync();
    return escutarMediaQuery(mq, sync);
  }, []);

  // Garante desligamento do áudio do abismo ao desmontar a cena
  useEffect(() => {
    return () => {
      abismoSom.destruir();
    };
  }, []);

  // Motor único de animação (pupilas, piscadas independentes, respiração, raios, veias, sustos, glitch título)
  useEffect(() => {
    const raiz = raizRef.current;
    const svg = svgRef.current;
    if (!raiz || !svg) return;

    const hero = raiz.closest<HTMLElement>(".gg-hero");
    const titulo = hero?.querySelector<HTMLElement>(".gg-titulo") ?? null;
    const rgbR = titulo?.querySelector<HTMLElement>(".gg-titulo-rgb-r") ?? null;
    const rgbC = titulo?.querySelector<HTMLElement>(".gg-titulo-rgb-c") ?? null;

    const mqMobile = window.matchMedia(MQ_MOBILE);
    const mqReduced = window.matchMedia(MQ_REDUCED);
    let mobile = mqMobile.matches;
    let reduced = mqReduced.matches;

    // Cache da geometria do SVG (zero getBoundingClientRect dentro do rAF!)
    let svgRect = svg.getBoundingClientRect();
    let rectDirty = true;
    const atualizarRect = () => {
      rectDirty = true;
    };
    const lerRect = () => {
      if (rectDirty) {
        svgRect = svg.getBoundingClientRect();
        rectDirty = false;
      }
      return svgRect;
    };

    const nowInit = performance.now();

    // Buffer circular de histórico do ponteiro para atraso individual (0–150 ms) por olho
    const HIST_LEN = 24;
    const hist: AmostraPonteiro[] = Array.from({ length: HIST_LEN }, () => ({
      t: nowInit,
      x: window.innerWidth * 0.5,
      y: window.innerHeight * 0.4,
    }));
    let histHead = 0;

    let pointerX = window.innerWidth * 0.5;
    let pointerY = window.innerHeight * 0.4;
    let hasPointer = false;
    let lastMoveMs = nowInit;
    let pointerLeftWindow = false;
    let exitX = pointerX;
    let exitY = pointerY;
    let touching = false;
    let lastTouchEndMs = 0;

    // Estado de busca ociosa (> 3s sem mexer ou mobile sem toque)
    let emBusca = mobile;
    let faseBuscaAte = nowInit + randRange(CONFIG.pupil.searchPhaseMinMs, CONFIG.pupil.searchPhaseMaxMs);

    // Estado dos 8 olhos
    const olhos: EstadoOlho[] = OLHOS_FENDA.map((spec, idx) => ({
      spec,
      px: 0,
      py: 0,
      scale: 1,
      blinkPhase: "open",
      phaseStart: nowInit,
      phaseDur: 0,
      closeDur: 60,
      holdDur: 20,
      openDur: 100,
      targetClose: 1,
      closeAmt: 0,
      doublePending: false,
      squintPending: false,
      nextBlinkAt: nowInit + 900 + idx * 780 + Math.random() * 450,
      lastStartleAt: -10000,
      searchX: 0,
      searchY: 0,
      nextGlanceAt: nowInit + 600 + idx * 240,
      redOpacity: 0,
      lastPxStr: "",
      lastLidStr: "",
      lastRedStr: "",
    }));

    /** Re-sorteia o próximo intervalo de piscada de um olho evitando sincronia com os demais. */
    const agendarProximaPiscada = (olho: EstadoOlho, agoraMs: number) => {
      const mult = reduced ? CONFIG.reducedMotion.blinkIntervalMultiplier : 1;
      const min = CONFIG.blink.intervalMinMs * mult;
      const max = CONFIG.blink.intervalMaxMs * mult;
      let candidato = agoraMs + randRange(min, max);
      for (let tentativa = 0; tentativa < 10; tentativa++) {
        let conflito = false;
        for (let j = 0; j < olhos.length; j++) {
          const outro = olhos[j];
          if (outro === olho) continue;
          if (Math.abs(candidato - outro.nextBlinkAt) < CONFIG.blink.antiSyncGapMs) {
            conflito = true;
            break;
          }
        }
        if (!conflito) break;
        candidato = agoraMs + randRange(min, max);
      }
      olho.nextBlinkAt = candidato;
    };

    /** Inicia uma piscada (normal, dupla ou semicerrado) em um único olho. */
    const iniciarPiscada = (
      olho: EstadoOlho,
      agoraMs: number,
      opcoes?: { forcarNormal?: boolean; semSom?: boolean },
    ) => {
      const multDur = reduced ? CONFIG.reducedMotion.blinkDurationMultiplier : 1;
      const r = opcoes?.forcarNormal || reduced ? 1 : Math.random();
      const squint = r < CONFIG.blink.squintChance;
      const dupla = !squint && r < CONFIG.blink.squintChance + CONFIG.blink.doubleChance;

      if (squint) {
        olho.squintPending = true;
        olho.doublePending = false;
        olho.targetClose = randRange(CONFIG.blink.squintCloseMin, CONFIG.blink.squintCloseMax);
        olho.closeDur = 150;
        olho.holdDur = randRange(CONFIG.blink.squintMinMs, CONFIG.blink.squintMaxMs);
        olho.openDur = 260;
      } else {
        const dur = randRange(CONFIG.blink.durationMinMs, CONFIG.blink.durationMaxMs) * multDur;
        olho.squintPending = false;
        olho.doublePending = dupla;
        olho.targetClose = 1;
        olho.closeDur = dur * CONFIG.blink.closeRatio;
        olho.holdDur = dur * CONFIG.blink.holdRatio;
        olho.openDur = dur * (1 - CONFIG.blink.closeRatio - CONFIG.blink.holdRatio);
      }

      olho.blinkPhase = "closing";
      olho.phaseStart = agoraMs;
      olho.phaseDur = olho.closeDur;
      if (!opcoes?.semSom && !squint) {
        abismoSom.tocarPiscadaMolhada(agoraMs);
      }
    };

    // Garante escalonamento inicial totalmente assíncrono
    for (let i = 0; i < olhos.length; i++) {
      olhos[i].nextBlinkAt = nowInit + 650 + i * 860 + randRange(0, 320);
    }

    // Eventos raros de susto
    // 1) Fechamento coletivo a cada 20–40 s (~600 ms fechados + fenda escurece + abrem fixos no cursor)
    type CollectivePhase = "idle" | "closing" | "hold" | "opening";
    let colPhase: CollectivePhase = "idle";
    let colStart = 0;
    let nextCollectiveAt =
      nowInit + randRange(CONFIG.scares.collectiveCloseMinMs, CONFIG.scares.collectiveCloseMaxMs);
    let collectiveLockUntil = 0;
    let lastDarkStr = "";

    // 2) Olho vermelho raro (~1 a cada 60 s por 2–3 s)
    let redEyeIdx = -1;
    let redStart = 0;
    let redDuration = 0;
    let nextRedEyeAt = nowInit + randRange(CONFIG.scares.redEyeMinMs, CONFIG.scares.redEyeMaxMs);

    // 3) Glitch RGB ocasional do título (1–2 px por ~100 ms a cada 6–15 s)
    let titleGlitchUntil = 0;
    let titleGlitchAtivo = false;
    let nextTitleGlitchAt =
      nowInit + randRange(CONFIG.atmosphere.titleGlitchMinMs, CONFIG.atmosphere.titleGlitchMaxMs);

    const limparGlitchTitulo = () => {
      if (!titleGlitchAtivo) return;
      titleGlitchAtivo = false;
      if (rgbR) {
        rgbR.style.opacity = "0";
        rgbR.style.transform = "translate3d(0, 0, 0)";
      }
      if (rgbC) {
        rgbC.style.opacity = "0";
        rgbC.style.transform = "translate3d(0, 0, 0)";
      }
    };

    // Listeners de ponteiro / toque / mouseleave
    const registrarPonteiro = (x: number, y: number, agoraMs: number) => {
      pointerX = x;
      pointerY = y;
      hasPointer = true;
      pointerLeftWindow = false;
      lastMoveMs = agoraMs;
      emBusca = false;
      faseBuscaAte = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      const agoraMs = performance.now();
      if (e.pointerType === "touch") {
        touching = true;
      }
      registrarPonteiro(e.clientX, e.clientY, agoraMs);
    };

    const onPointerDown = (e: PointerEvent) => {
      const agoraMs = performance.now();
      if (e.pointerType === "touch") {
        touching = true;
      }
      registrarPonteiro(e.clientX, e.clientY, agoraMs);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        touching = false;
        lastTouchEndMs = performance.now();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      touching = true;
      registrarPonteiro(t.clientX, t.clientY, performance.now());
    };

    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      touching = true;
      registrarPonteiro(t.clientX, t.clientY, performance.now());
    };

    const onTouchEnd = () => {
      touching = false;
      lastTouchEndMs = performance.now();
    };

    const onMouseLeave = (e: MouseEvent) => {
      if (mobile) return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      // Fixa o olhar exatamente na borda por onde o cursor saiu
      const cx = clamp(e.clientX, 0, w);
      const cy = clamp(e.clientY, 0, h);
      const dLeft = cx;
      const dRight = w - cx;
      const dTop = cy;
      const dBottom = h - cy;
      const dMin = Math.min(dLeft, dRight, dTop, dBottom);
      if (dMin === dLeft) {
        exitX = -40;
        exitY = cy;
      } else if (dMin === dRight) {
        exitX = w + 40;
        exitY = cy;
      } else if (dMin === dTop) {
        exitX = cx;
        exitY = -40;
      } else {
        exitX = cx;
        exitY = h + 40;
      }
      pointerLeftWindow = true;
      emBusca = false;
    };

    const onMouseOutFallback = (e: MouseEvent) => {
      if (!e.relatedTarget) {
        onMouseLeave(e);
      }
    };

    const onMouseEnter = () => {
      pointerLeftWindow = false;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);
    window.addEventListener("mouseout", onMouseOutFallback);
    document.addEventListener("mouseenter", onMouseEnter);
    window.addEventListener("resize", atualizarRect, { passive: true });
    window.addEventListener("scroll", atualizarRect, { passive: true });
    window.addEventListener("orientationchange", atualizarRect, { passive: true });

    const amostrarPonteiroComAtraso = (alvoMs: number): { x: number; y: number } => {
      // Percorre o pequeno buffer circular do mais recente para o mais antigo
      let prevIdx = histHead;
      for (let step = 0; step < HIST_LEN; step++) {
        const idx = (histHead - step + HIST_LEN) % HIST_LEN;
        const cur = hist[idx];
        if (cur.t <= alvoMs || step === HIST_LEN - 1) {
          const nxt = hist[prevIdx];
          const span = nxt.t - cur.t;
          if (span > 0.5 && alvoMs > cur.t) {
            const frac = clamp((alvoMs - cur.t) / span, 0, 1);
            return {
              x: cur.x + (nxt.x - cur.x) * frac,
              y: cur.y + (nxt.y - cur.y) * frac,
            };
          }
          return { x: cur.x, y: cur.y };
        }
        prevIdx = idx;
      }
      return { x: pointerX, y: pointerY };
    };

    let ultimoFrameMs = performance.now();
    let tempoAcumuladoMs = 0;

    const passoFrame = (agoraMs: number) => {
      if (document.hidden) return;
      const dtMs = clamp(agoraMs - ultimoFrameMs, 4, 60);
      ultimoFrameMs = agoraMs;
      tempoAcumuladoMs += dtMs;
      const tSeg = tempoAcumuladoMs / 1000;
      const lerpFator = 1 - Math.pow(1 - CONFIG.pupil.lerp, dtMs / 16.667);

      // Grava amostra atual no ring buffer (zero alocações)
      histHead = (histHead + 1) % HIST_LEN;
      hist[histHead].t = agoraMs;
      hist[histHead].x = pointerLeftWindow ? exitX : pointerX;
      hist[histHead].y = pointerLeftWindow ? exitY : pointerY;

      const rect = lerRect();
      const temRect = rect.width > 1 && rect.height > 1;
      const scaleX = temRect ? rect.width / 1000 : 1;
      const scaleY = temRect ? rect.height / 360 : 1;

      // 1) Respiração irregular da fenda (1.00 -> 1.04 em ~4 s, só transform)
      const respiraEl = respiraRef.current;
      if (respiraEl) {
        if (reduced) {
          respiraEl.style.transform = "scaleY(1)";
        } else {
          const omega = (Math.PI * 2) / (CONFIG.atmosphere.breathPeriodMs / 1000);
          const fase = tSeg * omega;
          // Assimetria sutil para respiração orgânica/irregular (inspira mais rápido, segura, expira)
          const wave = 0.5 - 0.5 * Math.cos(fase + 0.36 * Math.sin(fase * 0.73) + 0.14 * Math.sin(fase * 1.9));
          const ampMod = 0.86 + 0.14 * Math.sin(tSeg * 0.43 + 1.1);
          const sy = 1 + CONFIG.atmosphere.breathAmplitude * Math.pow(wave, 1.25) * ampMod;
          respiraEl.style.transform = `scaleY(${sy.toFixed(4)})`;
        }
      }

      // 2) Tremeluzir irregular dos raios nas bordas (só opacity; metade no mobile)
      if (!reduced) {
        const minOp = CONFIG.atmosphere.rayFlickerMinOpacity;
        const spanOp = CONFIG.atmosphere.rayFlickerMaxOpacity - minOp;
        for (let i = 0; i < RAIOS_BORDA.length; i++) {
          const r = RAIOS_BORDA[i];
          if (mobile && r.secundario) continue;
          const el = rayRefs.current[i];
          if (!el) continue;
          const n1 = Math.sin(tSeg * r.freqA + r.fase);
          const n2 = Math.sin(tSeg * r.freqB + r.fase * 2.17);
          const n3 = Math.cos(tSeg * (r.freqA * 3.1) - r.fase * 0.7);
          const raw = 0.5 + 0.27 * n1 + 0.15 * n2 + 0.08 * n3;
          // Pequenos picos irregulares de faísca
          const pico = raw > 0.84 ? 1 : raw * raw;
          const op = clamp(minOp + pico * spanOp, minOp, 0.96);
          el.style.opacity = op.toFixed(2);
        }
      }

      // 3) Pulso bem devagar das veias/rachaduras (só opacity)
      if (!reduced) {
        const vp = (Math.PI * 2) / (CONFIG.atmosphere.veinPulsePeriodMs / 1000);
        const p1 = 0.28 + 0.34 * (0.5 + 0.5 * Math.sin(tSeg * vp));
        if (veiasPrimRef.current) veiasPrimRef.current.style.opacity = p1.toFixed(2);
        if (!mobile && veiasSecRef.current) {
          const p2 = 0.16 + 0.28 * (0.5 + 0.5 * Math.sin(tSeg * vp * 0.78 + 1.9));
          veiasSecRef.current.style.opacity = p2.toFixed(2);
        }
      }

      // 4) Glitch RGB ocasional no título (1–2 px por ~100 ms a cada 6–15 s)
      if (!reduced && rgbR && rgbC) {
        if (agoraMs >= nextTitleGlitchAt && !titleGlitchAtivo) {
          titleGlitchAtivo = true;
          titleGlitchUntil = agoraMs + CONFIG.atmosphere.titleGlitchDurationMs;
          nextTitleGlitchAt =
            agoraMs +
            randRange(CONFIG.atmosphere.titleGlitchMinMs, CONFIG.atmosphere.titleGlitchMaxMs);
          const sx = randRange(
            CONFIG.atmosphere.titleGlitchShiftMinPx,
            CONFIG.atmosphere.titleGlitchShiftMaxPx,
          );
          const sy = (Math.random() - 0.5) * 1.2;
          rgbR.style.opacity = "0.78";
          rgbR.style.transform = `translate3d(${(-sx).toFixed(2)}px, ${sy.toFixed(2)}px, 0)`;
          rgbC.style.opacity = "0.72";
          rgbC.style.transform = `translate3d(${sx.toFixed(2)}px, ${(-sy).toFixed(2)}px, 0)`;
        } else if (titleGlitchAtivo && agoraMs >= titleGlitchUntil) {
          limparGlitchTitulo();
        }
      } else if (titleGlitchAtivo) {
        limparGlitchTitulo();
      }

      // 5) Evento raro A: todos os olhos fecham juntos (~600 ms) + fenda escurece + abrem fixos no cursor
      let coletivoClose = 0;
      let escuroOp = 0;
      if (!reduced) {
        if (colPhase === "idle" && agoraMs >= nextCollectiveAt) {
          colPhase = "closing";
          colStart = agoraMs;
        }
        if (colPhase === "closing") {
          const p = clamp((agoraMs - colStart) / 115, 0, 1);
          coletivoClose = p * p;
          escuroOp = coletivoClose * CONFIG.scares.collectiveDarkenOpacity;
          if (p >= 1) {
            colPhase = "hold";
            colStart = agoraMs;
          }
        } else if (colPhase === "hold") {
          coletivoClose = 1;
          escuroOp = CONFIG.scares.collectiveDarkenOpacity;
          if (agoraMs - colStart >= CONFIG.scares.collectiveCloseHoldMs) {
            colPhase = "opening";
            colStart = agoraMs;
            collectiveLockUntil = agoraMs + 2200;
            // Re-escalona piscadas individuais para voltarem completamente assíncronas
            for (let i = 0; i < olhos.length; i++) {
              olhos[i].blinkPhase = "open";
              olhos[i].closeAmt = 0;
              agendarProximaPiscada(olhos[i], agoraMs + i * 260);
            }
          }
        } else if (colPhase === "opening") {
          const p = clamp((agoraMs - colStart) / 135, 0, 1);
          coletivoClose = 1 - Math.pow(p, 0.7);
          escuroOp = coletivoClose * CONFIG.scares.collectiveDarkenOpacity;
          if (p >= 1) {
            colPhase = "idle";
            coletivoClose = 0;
            escuroOp = 0;
            nextCollectiveAt =
              agoraMs +
              randRange(CONFIG.scares.collectiveCloseMinMs, CONFIG.scares.collectiveCloseMaxMs);
          }
        }
      } else if (colPhase !== "idle") {
        colPhase = "idle";
      }

      const darkStr = escuroOp.toFixed(2);
      if (escuroRef.current && darkStr !== lastDarkStr) {
        lastDarkStr = darkStr;
        escuroRef.current.style.opacity = darkStr;
      }

      // 6) Evento raro B: um olho fica vermelho (#8b0000) por 2–3 s (~1 a cada 60 s)
      if (!reduced) {
        if (redEyeIdx === -1 && agoraMs >= nextRedEyeAt) {
          redEyeIdx = Math.floor(Math.random() * olhos.length);
          redStart = agoraMs;
          redDuration = randRange(
            CONFIG.scares.redEyeDurationMinMs,
            CONFIG.scares.redEyeDurationMaxMs,
          );
        }
        if (redEyeIdx !== -1) {
          const elapsed = agoraMs - redStart;
          if (elapsed >= redDuration) {
            olhos[redEyeIdx].redOpacity = 0;
            redEyeIdx = -1;
            nextRedEyeAt =
              agoraMs + randRange(CONFIG.scares.redEyeMinMs, CONFIG.scares.redEyeMaxMs);
          } else {
            const fadeIn = clamp(elapsed / 320, 0, 1);
            const fadeOut = clamp((redDuration - elapsed) / 480, 0, 1);
            olhos[redEyeIdx].redOpacity = Math.min(fadeIn, fadeOut);
          }
        }
      } else if (redEyeIdx !== -1) {
        olhos[redEyeIdx].redOpacity = 0;
        redEyeIdx = -1;
      }

      // 7) Modo ocioso (> 3 s parado no PC, ou mobile sem toque): alterna busca aleatória e retorno ao usuário
      const forcarFixoCursor = agoraMs < collectiveLockUntil;
      const semToqueMobile = mobile && !touching && agoraMs - lastTouchEndMs > 900;
      const ociosoDesktop = !mobile && !pointerLeftWindow && agoraMs - lastMoveMs > CONFIG.pupil.idleSearchAfterMs;

      if (forcarFixoCursor || pointerLeftWindow || (mobile && touching)) {
        emBusca = false;
      } else if (semToqueMobile || ociosoDesktop) {
        if (agoraMs >= faseBuscaAte) {
          emBusca = !emBusca;
          faseBuscaAte =
            agoraMs +
            (emBusca
              ? randRange(CONFIG.pupil.searchPhaseMinMs, CONFIG.pupil.searchPhaseMaxMs)
              : randRange(CONFIG.pupil.refocusPhaseMinMs, CONFIG.pupil.refocusPhaseMaxMs));
        }
      } else {
        emBusca = false;
      }

      // 8) Atualiza cada um dos 8 olhos (piscada independente + pupila + proximidade + vermelho)
      for (let i = 0; i < olhos.length; i++) {
        const olho = olhos[i];
        const { spec } = olho;

        // 8a) Máquina de estados da piscada individual
        if (colPhase === "idle") {
          if (olho.blinkPhase === "open") {
            olho.closeAmt = 0;
            if (agoraMs >= olho.nextBlinkAt) {
              iniciarPiscada(olho, agoraMs);
            }
          } else if (olho.blinkPhase === "closing") {
            const p = clamp((agoraMs - olho.phaseStart) / Math.max(1, olho.phaseDur), 0, 1);
            // Fecha rápido (curva quadrática)
            olho.closeAmt = olho.targetClose * (p * p);
            if (p >= 1) {
              olho.blinkPhase = olho.squintPending ? "squintHold" : "hold";
              olho.phaseStart = agoraMs;
              olho.phaseDur = olho.holdDur;
            }
          } else if (olho.blinkPhase === "hold" || olho.blinkPhase === "squintHold") {
            olho.closeAmt = olho.targetClose;
            if (agoraMs - olho.phaseStart >= olho.phaseDur) {
              olho.blinkPhase = "opening";
              olho.phaseStart = agoraMs;
              olho.phaseDur = olho.openDur;
            }
          } else if (olho.blinkPhase === "opening") {
            const p = clamp((agoraMs - olho.phaseStart) / Math.max(1, olho.phaseDur), 0, 1);
            // Abre mais devagar e orgânico (ease-out)
            const eased = 1 - Math.pow(1 - p, 2.2);
            olho.closeAmt = olho.targetClose * (1 - eased);
            if (p >= 1) {
              olho.closeAmt = 0;
              if (olho.doublePending) {
                olho.doublePending = false;
                olho.blinkPhase = "doubleGap";
                olho.phaseStart = agoraMs;
                olho.phaseDur = randRange(CONFIG.blink.doubleGapMinMs, CONFIG.blink.doubleGapMaxMs);
              } else {
                olho.blinkPhase = "open";
                agendarProximaPiscada(olho, agoraMs);
              }
            }
          } else if (olho.blinkPhase === "doubleGap") {
            olho.closeAmt = 0;
            if (agoraMs - olho.phaseStart >= olho.phaseDur) {
              const dur =
                randRange(CONFIG.blink.durationMinMs, CONFIG.blink.durationMaxMs) * 0.86;
              olho.targetClose = 1;
              olho.squintPending = false;
              olho.closeDur = dur * CONFIG.blink.closeRatio;
              olho.holdDur = dur * CONFIG.blink.holdRatio;
              olho.openDur = dur * (1 - CONFIG.blink.closeRatio - CONFIG.blink.holdRatio);
              olho.blinkPhase = "closing";
              olho.phaseStart = agoraMs;
              olho.phaseDur = olho.closeDur;
            }
          }
        }

        const fechamentoFinal = Math.max(olho.closeAmt, coletivoClose);
        const lidStr = fechamentoFinal.toFixed(3);
        if (lidStr !== olho.lastLidStr) {
          olho.lastLidStr = lidStr;
          const topEl = topLidRefs.current[i];
          const botEl = botLidRefs.current[i];
          if (topEl) topEl.style.transform = `scaleY(${lidStr})`;
          if (botEl) botEl.style.transform = `scaleY(${lidStr})`;
        }

        // 8b) Rastreamento da pupila (atraso 0–150ms, clamp elíptico, lerp, busca ociosa, proximidade)
        const eyeScreenX = temRect ? rect.left + spec.cx * scaleX : window.innerWidth * 0.5;
        const eyeScreenY = temRect ? rect.top + spec.cy * scaleY : window.innerHeight * 0.35;

        let alvoPx = 0;
        let alvoPy = 0;
        let alvoScale = 1;

        if (!reduced) {
          if (emBusca) {
            if (agoraMs >= olho.nextGlanceAt) {
              const ang = Math.random() * Math.PI * 2;
              const mag = 0.45 + Math.random() * 0.55;
              olho.searchX = Math.cos(ang) * CONFIG.pupil.maxOffsetX * mag;
              olho.searchY = Math.sin(ang) * CONFIG.pupil.maxOffsetY * mag;
              olho.nextGlanceAt =
                agoraMs + randRange(CONFIG.pupil.searchGlanceMinMs, CONFIG.pupil.searchGlanceMaxMs);
            }
            alvoPx = olho.searchX;
            alvoPy = olho.searchY;
          } else if (hasPointer || pointerLeftWindow || forcarFixoCursor) {
            const sample =
              forcarFixoCursor || pointerLeftWindow
                ? { x: pointerLeftWindow ? exitX : pointerX, y: pointerLeftWindow ? exitY : pointerY }
                : amostrarPonteiroComAtraso(agoraMs - spec.atrasoMs);

            const dx = sample.x - eyeScreenX;
            const dy = sample.y - eyeScreenY;
            const dist = Math.hypot(dx, dy);

            // Converte vetor de tela para o referencial rotacionado do olho
            const rad = (-spec.rot * Math.PI) / 180;
            const cosR = Math.cos(rad);
            const sinR = Math.sin(rad);
            const ldx = dx * cosR - dy * sinR;
            const ldy = dx * sinR + dy * cosR;

            const normDist = pointerLeftWindow ? 1 : Math.min(1, dist / 240);
            const angLocal = Math.atan2(ldy, ldx);
            alvoPx = Math.cos(angLocal) * CONFIG.pupil.maxOffsetX * normDist;
            alvoPy = Math.sin(angLocal) * CONFIG.pupil.maxOffsetY * normDist;

            // Clamp elíptico rigoroso para a pupila nunca escapar do interior do olho
            const rx = alvoPx / CONFIG.pupil.maxOffsetX;
            const ry = alvoPy / CONFIG.pupil.maxOffsetY;
            const r2 = rx * rx + ry * ry;
            if (r2 > 1) {
              const inv = 1 / Math.sqrt(r2);
              alvoPx *= inv;
              alvoPy *= inv;
            }

            // Cursor muito perto do olho: pupila contrai (scale 0.6) e pisca de susto
            if (!pointerLeftWindow && !mobile && dist < CONFIG.pupil.proximityRadiusPx) {
              alvoScale = CONFIG.pupil.scaredScale;
              if (
                colPhase === "idle" &&
                olho.blinkPhase === "open" &&
                agoraMs - olho.lastStartleAt >= CONFIG.pupil.startleCooldownMs
              ) {
                olho.lastStartleAt = agoraMs;
                iniciarPiscada(olho, agoraMs, { forcarNormal: true });
              }
            }
          }
        }

        const fatorAtual = forcarFixoCursor ? Math.min(1, lerpFator * 2.6) : lerpFator;
        olho.px += (alvoPx - olho.px) * fatorAtual;
        olho.py += (alvoPy - olho.py) * fatorAtual;
        olho.scale += (alvoScale - olho.scale) * Math.min(1, lerpFator * 1.4);

        const pxStr = `translate(${olho.px.toFixed(2)}px, ${olho.py.toFixed(2)}px) scale(${olho.scale.toFixed(3)})`;
        if (pxStr !== olho.lastPxStr) {
          olho.lastPxStr = pxStr;
          const pupEl = pupilRefs.current[i];
          if (pupEl) pupEl.style.transform = pxStr;
        }

        // 8c) Camada de olho vermelho (#8b0000) via opacity
        const redStr = olho.redOpacity.toFixed(2);
        if (redStr !== olho.lastRedStr) {
          olho.lastRedStr = redStr;
          const redEl = redRefs.current[i];
          if (redEl) redEl.style.opacity = redStr;
        }
      }
    };

    // Usa o loop único da Garganta quando presente; fallback rAF próprio pausado em visibilitychange
    let ultimoTickExterno = 0;
    const sairTick = assinarTickGarganta((ms) => {
      ultimoTickExterno = performance.now();
      passoFrame(ms);
    });

    let rafLocal = 0;
    const loopLocal = (ms: number) => {
      rafLocal = 0;
      if (document.hidden) return;
      // Se o loop global já entregou tick recente, não duplica rAF
      if (performance.now() - ultimoTickExterno < 120) return;
      passoFrame(ms);
      rafLocal = requestAnimationFrame(loopLocal);
    };

    const iniciarFallbackSePreciso = () => {
      if (document.hidden || rafLocal) return;
      if (performance.now() - ultimoTickExterno > 180) {
        ultimoFrameMs = performance.now();
        rafLocal = requestAnimationFrame(loopLocal);
      }
    };

    // Espera 180ms na montagem para ver se o loop global da Garganta já está ativo
    let timerCheck = window.setTimeout(iniciarFallbackSePreciso, 180);

    const onVisibilityChange = () => {
      const oculto = document.hidden;
      hero?.toggleAttribute("data-fenda-pausa", oculto);
      abismoSom.definirVisivel(!oculto);
      if (oculto) {
        limparGlitchTitulo();
        if (rafLocal) {
          cancelAnimationFrame(rafLocal);
          rafLocal = 0;
        }
      } else {
        ultimoFrameMs = performance.now();
        atualizarRect();
        window.clearTimeout(timerCheck);
        timerCheck = window.setTimeout(iniciarFallbackSePreciso, 180);
      }
    };

    const onMediaChange = () => {
      mobile = mqMobile.matches;
      reduced = mqReduced.matches;
      if (reduced) {
        limparGlitchTitulo();
        if (respiraRef.current) respiraRef.current.style.transform = "scaleY(1)";
        if (escuroRef.current) escuroRef.current.style.opacity = "0";
      }
      atualizarRect();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    const pararMqMobile = escutarMediaQuery(mqMobile, onMediaChange);
    const pararMqReduced = escutarMediaQuery(mqReduced, onMediaChange);

    return () => {
      sairTick();
      window.clearTimeout(timerCheck);
      if (rafLocal) cancelAnimationFrame(rafLocal);
      limparGlitchTitulo();
      hero?.removeAttribute("data-fenda-pausa");
      document.removeEventListener("visibilitychange", onVisibilityChange);
      pararMqMobile();
      pararMqReduced();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      document.removeEventListener("mouseleave", onMouseLeave);
      window.removeEventListener("mouseout", onMouseOutFallback);
      document.removeEventListener("mouseenter", onMouseEnter);
      window.removeEventListener("resize", atualizarRect);
      window.removeEventListener("scroll", atualizarRect);
      window.removeEventListener("orientationchange", atualizarRect);
    };
  }, []);

  return (
    <span ref={raizRef} className="gg-fenda-palco" aria-hidden="true">
      <svg
        ref={svgRef}
        className="gg-cena-fenda"
        viewBox="0 0 1000 360"
        preserveAspectRatio="none"
        focusable="false"
      >
        <defs>
          <path id={id("rasgo")} d={RASGO} />
          <clipPath id={id("interior")}>
            <use href={href("rasgo")} />
          </clipPath>
          <clipPath id={id("olho-clip")}>
            <path d={PATH_ESCLERA} />
          </clipPath>
          <radialGradient id={id("nevoa")}>
            <stop stopColor="#1c1c20" stopOpacity="0.88" />
            <stop offset="0.62" stopColor="#0d0d10" stopOpacity="0.48" />
            <stop offset="1" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={id("fio")} x2="0%" y2="100%">
            <stop stopColor="#fcfcfc" />
            <stop offset="0.32" stopColor="#c4c4c4" stopOpacity="0.52" />
            <stop offset="1" stopColor="#999999" stopOpacity="0" />
          </linearGradient>
        </defs>

        <g className="gg-fenda-ambiente">
          <ellipse cx="500" cy="180" rx="430" ry="158" fill={url("nevoa")} />

          {/* Veias/rachaduras escuras finas saindo da fenda, pulsando bem devagar */}
          <g ref={veiasPrimRef} className="gg-fenda-veias gg-fenda-veias-prim">
            {VEIAS_PRIMARIAS.map((d) => (
              <g key={d}>
                <path d={d} stroke={CONFIG.colors.veinEdge} strokeWidth="2.1" opacity="0.28" />
                <path d={d} stroke={CONFIG.colors.veinDark} strokeWidth="1.35" opacity="0.95" />
              </g>
            ))}
          </g>
          {!isMobile ? (
            <g ref={veiasSecRef} className="gg-fenda-veias gg-fenda-veias-sec">
              {VEIAS_SECUNDARIAS.map((d) => (
                <g key={d}>
                  <path d={d} stroke={CONFIG.colors.veinEdge} strokeWidth="1.7" opacity="0.24" />
                  <path d={d} stroke={CONFIG.colors.veinDark} strokeWidth="1.15" opacity="0.9" />
                </g>
              ))}
            </g>
          ) : null}
        </g>

        {/* Grupo de respiração centralizado em (500, 180) via wrapper para scaleY 100% seguro no Safari iOS */}
        <g transform="translate(500 180)">
          <g ref={respiraRef} className="gg-fenda-respira">
            <g transform="translate(-500 -180)">
              {/* Raios nas bordas da fenda com opacidade irregular */}
              <g className="gg-fenda-filetes" fill={url("fio")}>
                {RAIOS_BORDA.map((r, i) => {
                  if (isMobile && r.secundario) return null;
                  return (
                    <g
                      key={r.id}
                      transform={`translate(${r.x} ${r.y}) scale(1 ${r.lado})`}
                    >
                      <rect
                        ref={(el) => {
                          rayRefs.current[i] = el;
                        }}
                        className="gg-fenda-filete"
                        x={-r.largura / 2}
                        y={0}
                        width={r.largura}
                        height={r.altura}
                      />
                    </g>
                  );
                })}
              </g>

              {/* Vazio negro da fenda */}
              <use href={href("rasgo")} fill="#000000" />

              {/* Interior recortado: silhueta + 8 olhos observadores */}
              <g clipPath={url("interior")} className="gg-fenda-criatura">
                <path
                  fill="#0e0e11"
                  stroke="#36363c"
                  strokeWidth="1.6"
                  d="M333 234Q347 161 396 145L378 107 422 132 424 83 455 121 477 80 491 117 529 79 538 123 577 84 573 132 626 104 606 147Q655 166 674 229L582 255 500 265 414 256Z"
                />

                <g className="gg-fenda-olhos">
                  {OLHOS_FENDA.map((olho, idx) => (
                    <g
                      key={idx}
                      transform={`translate(${olho.cx} ${olho.cy}) rotate(${olho.rot}) scale(${olho.escala} 1)`}
                    >
                      <g clipPath={url("olho-clip")}>
                        {/* Esclera existente */}
                        <path d={PATH_ESCLERA} fill={CONFIG.colors.sclera} />

                        {/* Pupila que segue cursor/toque (só transform) */}
                        <g
                          ref={(el) => {
                            pupilRefs.current[idx] = el;
                          }}
                          className="gg-olho-pupila"
                        >
                          <circle cx="0" cy="0" r="8.2" fill={CONFIG.colors.iris} />
                          <path d={PATH_PUPILA} fill={CONFIG.colors.pupil} />
                          <circle cx="-2.4" cy="-2.4" r="1.45" fill="#ffffff" opacity="0.88" />

                          {/* Evento raro de olho vermelho (#8b0000), animado só por opacity */}
                          <g
                            ref={(el) => {
                              redRefs.current[idx] = el;
                            }}
                            className="gg-olho-vermelho"
                            style={{ opacity: 0 }}
                          >
                            <circle cx="0" cy="0" r="11.5" fill={CONFIG.colors.redEye} opacity="0.34" />
                            <circle cx="0" cy="0" r="8.1" fill={CONFIG.colors.redEye} />
                            <path d="M0-7.2Q5.2 0 0 7.2Q-5.2 0 0-7.2Z" fill={CONFIG.colors.pupil} />
                            <circle cx="-2.2" cy="-2.2" r="1.5" fill={CONFIG.colors.redEyeGlint} opacity="0.92" />
                          </g>
                        </g>

                        {/* Pálpebra superior e inferior animadas exclusivamente via scaleY */}
                        <g transform="translate(0 -14)">
                          <g
                            ref={(el) => {
                              topLidRefs.current[idx] = el;
                            }}
                            className="gg-olho-palpebra"
                            style={{ transform: "scaleY(0)" }}
                          >
                            <rect x="-24" y="0" width="48" height="19" fill={CONFIG.colors.eyelid} />
                            <line
                              x1="-24"
                              y1="18.6"
                              x2="24"
                              y2="18.6"
                              stroke={CONFIG.colors.eyelidRim}
                              strokeWidth="0.9"
                            />
                          </g>
                        </g>
                        <g transform="translate(0 13)">
                          <g
                            ref={(el) => {
                              botLidRefs.current[idx] = el;
                            }}
                            className="gg-olho-palpebra"
                            style={{ transform: "scaleY(0)" }}
                          >
                            <rect x="-24" y="-11" width="48" height="11" fill={CONFIG.colors.eyelid} />
                            <line
                              x1="-24"
                              y1="-10.6"
                              x2="24"
                              y2="-10.6"
                              stroke={CONFIG.colors.eyelidRim}
                              strokeWidth="0.8"
                            />
                          </g>
                        </g>
                      </g>
                    </g>
                  ))}
                </g>

                {/* Escurecimento da fenda durante o fechamento coletivo (só opacity) */}
                <use
                  ref={escuroRef}
                  href={href("rasgo")}
                  fill="#000000"
                  className="gg-fenda-escuro"
                  style={{ opacity: 0 }}
                />
              </g>

              {/* Borda da fenda em camadas leves (sem filter: blur animado) */}
              <use href={href("rasgo")} className="gg-fenda-borda-halo" />
              <use href={href("rasgo")} className="gg-fenda-borda" />

              {/* Garras nas bordas internas */}
              <g className="gg-fenda-garras">
                {GARRAS.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
            </g>
          </g>
        </g>
      </svg>
    </span>
  );
}
