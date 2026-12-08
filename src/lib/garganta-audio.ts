"use client";

import type { GargantaIntensidade } from "@/types";
import { GARGANTA_ABISMO_CFG } from "@/lib/garganta-abismo-config";
import { Sons } from "@/lib/sons";

/**
 * Sons da Garganta (Mercado Negro), em cima do gerenciador único `Sons` (src/lib/sons.ts).
 * - Álbum SW3: ambiente em loop, sussurros, fenda (rangido/estalo/coração), criatura,
 *   tentáculo, compra e aba (todos no grupo "ambiente" de Ajustes).
 * - Síntese própria da Garganta (Estaladores, rasgo de abertura, bloqueio, hover corrompido),
 *   tocada no MESMO AudioContext e no grupo "ambiente": obedece ao Mudo e aos volumes de Ajustes.
 * - `definirVolumeMaster` é o ajuste fino da própria Garganta (preferências do abismo).
 */
const SUSSURRO_MIN_MS = 25_000;
const SUSSURRO_MAX_MS = 70_000;
const SUSSURRO_INTERVALO_MIN_MS = 15_000;
const ESTALO_INTERVALO_MIN_MS = 8_000;
const CRIATURA_INTERVALO_MIN_MS = 20_000;
const TENTACULO_INTERVALO_MIN_MS = 3_000;

class GargantaAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private clickerTimer: ReturnType<typeof setTimeout> | null = null;
  private sussurroTimer: ReturnType<typeof setTimeout> | null = null;
  private ultimoSussurroMs = -1e9;
  private ultimoEstaloMs = -1e9;
  private ultimaCriaturaMs = -1e9;
  private ultimoTentaculoMs = -1e9;
  private comprando = false;
  private coracao = false;
  private ativo = false;
  private intensidade: GargantaIntensidade = "pesadelo";
  private fatorGarganta = 1;

  private volumeMasterAtual: number = GARGANTA_ABISMO_CFG.audio.volumeMaster;

  /** Contexto compartilhado do Sons + barramento da Garganta ligado ao grupo "ambiente". */
  private garantirContexto(): AudioContext | null {
    const ctx = Sons.contexto();
    if (!ctx) return null;
    if (this.ctx !== ctx || !this.masterGain) {
      const saida = Sons.saida("ambiente");
      if (!saida) return null;
      this.ctx = ctx;
      this.masterGain = ctx.createGain();
      // O grupo "ambiente" começa em 0,5: a síntese compensa para manter o peso que tinha.
      this.masterGain.gain.value = this.volumeMasterAtual * 2 * this.fatorGarganta;
      this.masterGain.connect(saida);
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return ctx;
  }

  public definirVolumeMaster(vol: number): void {
    this.volumeMasterAtual = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volumeMasterAtual * 2 * this.fatorGarganta, this.ctx.currentTime, 0.06);
    }
  }

  /** Volume relativo dos sons do álbum (0..1), seguindo o ajuste fino da Garganta. */
  private get volAlbum(): number {
    const base = GARGANTA_ABISMO_CFG.audio.volumeMaster || 1;
    return Math.max(0, Math.min(1.4, this.volumeMasterAtual / base));
  }

  /** Sussurro breve sintetizado (easter egg do rosto na lanterna). */
  public tocarSussurroFantasma(): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.9);
    bp.Q.value = 6.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.35, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 1.0);
  }

  /** Tentáculos apertando o card (início da compra). */
  public tocarCapturaAbismo(): void {
    this.ultimoTentaculoMs = performance.now();
    Sons.tocar("garganta_tentaculo", { volume: this.volAlbum });
  }

  /**
   * Dispara uma rajada orgânica de Estalador (The Last of Us Clicker):
   * estalos secos de garganta/osso + chiado gutural + pan estéreo esquerdo/direito.
   */
  public tocarEstalador(opcoes?: { pan?: number; agressivo?: boolean; volume?: number }): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf) return;

    const now = ctx.currentTime;
    const agressivo = Boolean(opcoes?.agressivo);
    const volBase = opcoes?.volume ?? (agressivo ? 0.85 : 0.58);
    const panVal =
      typeof opcoes?.pan === "number"
        ? opcoes.pan
        : (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.45);

    // Canal estéreo + eco curto de corredor escuro
    const bus = ctx.createGain();
    bus.gain.value = volBase;

    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.095 + Math.random() * 0.055;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = "bandpass";
    echoFilter.frequency.value = 1800;
    echoFilter.Q.value = 1.4;

    bus.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(fb);
    fb.connect(delay);

    let outNode: AudioNode = bus;
    if (typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(panVal, now);
      panner.pan.linearRampToValueAtTime(
        Math.max(-0.95, Math.min(0.95, panVal + (Math.random() - 0.5) * 0.35)),
        now + 1.1,
      );
      bus.connect(panner);
      fb.connect(panner);
      outNode = panner;
    } else {
      fb.connect(this.masterGain);
    }
    outNode.connect(this.masterGain);

    // Quantidade e ritmo irregular dos cliques (ecolocalização)
    const qtdCliques = agressivo
      ? 11 + Math.floor(Math.random() * 7)
      : 6 + Math.floor(Math.random() * 8);

    let t = now + 0.02;
    for (let i = 0; i < qtdCliques; i++) {
      const prog = i / Math.max(1, qtdCliques - 1);
      // Acelera no meio da rajada e desacelera no final
      const passo = agressivo
        ? 0.024 + Math.random() * 0.032
        : prog > 0.25 && prog < 0.72
          ? 0.034 + Math.random() * 0.036
          : 0.075 + Math.random() * 0.075;

      // 1) Estalo de ruído ressonante (garganta seca/osso)
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.noiseBuf;
      const offset = Math.random() * 1.4;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1550 + Math.random() * 2150, t);
      bp.Q.setValueAtTime(5.5 + Math.random() * 6, t);

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(950, t);

      const cg = ctx.createGain();
      const pico = (0.55 + Math.random() * 0.45) * (agressivo ? 1.15 : 0.9);
      cg.gain.setValueAtTime(0.0001, t);
      cg.gain.exponentialRampToValueAtTime(pico, t + 0.0022);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.011 + Math.random() * 0.01);

      nSrc.connect(bp);
      bp.connect(hp);
      hp.connect(cg);
      cg.connect(bus);
      nSrc.start(t, offset, 0.035);

      // 2) Micro-estalo agudo tonal (estalo palatal/mandíbula)
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      const fIni = 780 + Math.random() * 640;
      osc.frequency.setValueAtTime(fIni, t);
      osc.frequency.exponentialRampToValueAtTime(160 + Math.random() * 90, t + 0.012);

      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(pico * 0.48, t + 0.0018);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);

      osc.connect(og);
      og.connect(bus);
      osc.start(t);
      osc.stop(t + 0.018);

      t += passo;
    }

    // 3) Chiado gutural / respiração áspera por baixo dos estalos
    const raspDur = Math.max(0.35, t - now + 0.16);
    const raspSrc = ctx.createBufferSource();
    raspSrc.buffer = this.noiseBuf;
    const raspFilter = ctx.createBiquadFilter();
    raspFilter.type = "bandpass";
    raspFilter.frequency.setValueAtTime(agressivo ? 580 : 390, now);
    raspFilter.frequency.linearRampToValueAtTime(agressivo ? 980 : 280, now + raspDur);
    raspFilter.Q.value = 3.2;

    const raspGain = ctx.createGain();
    raspGain.gain.setValueAtTime(0.0001, now);
    raspGain.gain.linearRampToValueAtTime(agressivo ? 0.24 : 0.11, now + 0.06);
    raspGain.gain.exponentialRampToValueAtTime(0.0001, now + raspDur);

    raspSrc.connect(raspFilter);
    raspFilter.connect(raspGain);
    raspGain.connect(bus);
    raspSrc.start(now, Math.random() * 0.8, raspDur + 0.05);

    // Rosnado dissonante se for agressivo (ex.: tentativa em aba bloqueada)
    if (agressivo) {
      const gr = ctx.createOscillator();
      gr.type = "sawtooth";
      gr.frequency.setValueAtTime(148, now);
      gr.frequency.exponentialRampToValueAtTime(84, now + 0.42);
      const grF = ctx.createBiquadFilter();
      grF.type = "bandpass";
      grF.frequency.value = 420;
      grF.Q.value = 4;
      const grG = ctx.createGain();
      grG.gain.setValueAtTime(0.001, now);
      grG.gain.linearRampToValueAtTime(0.18, now + 0.04);
      grG.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      gr.connect(grF);
      grF.connect(grG);
      grG.connect(bus);
      gr.start(now);
      gr.stop(now + 0.46);
    }
  }

  /** Sussurro do álbum (família garganta_sussurro_1..3), no máx. 1 a cada 15 s e nunca durante a compra. */
  public tocarSussurro(opcoes?: { pan?: number; volume?: number }): void {
    if (!this.ativo || this.comprando) return;
    const agora = performance.now();
    if (agora - this.ultimoSussurroMs < SUSSURRO_INTERVALO_MIN_MS) return;
    this.ultimoSussurroMs = agora;
    Sons.tocar("garganta_sussurro", {
      pan: opcoes?.pan ?? (Math.random() < 0.5 ? -0.7 : 0.7),
      volume: (opcoes?.volume ?? 1) * this.volAlbum,
    });
  }

  /** Frase nova nas paredes: sussurra em ~50% das vezes. */
  public fraseNova(): void {
    if (Math.random() < 0.5) this.tocarSussurro();
  }

  /** Fenda mudou de estágio (1..5). 2–4: rangido; 5 (máximo): batimento em loop. */
  public fendaEstagio(estagio: number, inicial = false): void {
    if (!this.ativo && !inicial) return;
    if (estagio >= 5) {
      if (!inicial) Sons.tocar("garganta_fenda_rangido", { volume: this.volAlbum });
      if (!this.coracao) {
        this.coracao = true;
        Sons.loop("garganta_coracao_loop", { fadeIn: 4, volume: Math.min(1, this.volAlbum) });
      }
      return;
    }
    this.pararCoracao();
    if (!inicial && estagio >= 2) Sons.tocar("garganta_fenda_rangido", { volume: this.volAlbum });
  }

  /** Rachadura nova e visível na fenda: no máximo 1 a cada 8 s. */
  public fendaEstalo(): void {
    const agora = performance.now();
    if (agora - this.ultimoEstaloMs < ESTALO_INTERVALO_MIN_MS) return;
    this.ultimoEstaloMs = agora;
    Sons.tocar("garganta_fenda_estalo", { volume: this.volAlbum });
  }

  /** A criatura se aproxima (player parado): no máximo 1 a cada 20 s. */
  public criaturaRespirar(pan?: number): void {
    if (!this.ativo) return;
    const agora = performance.now();
    if (agora - this.ultimaCriaturaMs < CRIATURA_INTERVALO_MIN_MS) return;
    this.ultimaCriaturaMs = agora;
    Sons.tocar("garganta_criatura_respirar", { pan, volume: this.volAlbum });
  }

  /** Compra em andamento: segura os sussurros até terminar. */
  public definirComprando(sim: boolean): void {
    this.comprando = sim;
  }

  private pararCoracao(): void {
    if (!this.coracao) return;
    this.coracao = false;
    Sons.pararLoop("garganta_coracao_loop", 2);
  }

  /** Som dramático quando a fenda da Garganta se rasga */
  public tocarAbertura(): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf) return;
    const now = ctx.currentTime;

    // Sub-drop abissal
    const sub = ctx.createOscillator();
    sub.type = "sawtooth";
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.95);
    const subLp = ctx.createBiquadFilter();
    subLp.type = "lowpass";
    subLp.frequency.setValueAtTime(340, now);
    subLp.frequency.exponentialRampToValueAtTime(75, now + 0.95);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.45, now + 0.08);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
    sub.connect(subLp);
    subLp.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.08);

    // Rasgo de estática rasgando o espaço
    const tear = ctx.createBufferSource();
    tear.buffer = this.noiseBuf;
    const tearF = ctx.createBiquadFilter();
    tearF.type = "bandpass";
    tearF.frequency.setValueAtTime(2400, now);
    tearF.frequency.exponentialRampToValueAtTime(320, now + 0.72);
    tearF.Q.value = 1.6;
    const tearG = ctx.createGain();
    tearG.gain.setValueAtTime(0.001, now);
    tearG.gain.linearRampToValueAtTime(0.32, now + 0.14);
    tearG.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    tear.connect(tearF);
    tearF.connect(tearG);
    tearG.connect(this.masterGain);
    tear.start(now, 0, 0.85);

    // Rajada dupla de Estalador logo após o rasgo
    setTimeout(() => this.tocarEstalador({ pan: -0.65, agressivo: true, volume: 0.7 }), 260);
    setTimeout(() => this.tocarEstalador({ pan: 0.7, agressivo: false, volume: 0.55 }), 640);
  }

  /** Som ao tentar clicar em aba bloqueada (Eventos, Mural, etc.) */
  public tocarBloqueio(): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Pancada seca de porta trancada no abismo
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);

    // Estalador agressivo rosnando perto
    this.tocarEstalador({ agressivo: true, volume: 0.78 });
  }

  /** Estalo seco curto ao passar o mouse em item corrompido */
  public tocarHoverItem(frenetico: boolean): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf) return;
    const now = ctx.currentTime;
    const cliques = frenetico ? 3 : 1;
    for (let i = 0; i < cliques; i++) {
      const t = now + i * (0.028 + Math.random() * 0.02);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1900 + Math.random() * 1700;
      bp.Q.value = 8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(frenetico ? 0.22 : 0.14, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t, Math.random(), 0.02);
    }
  }

  /** Tentáculos reagindo ao mouse: raro (1 a cada 3 s) e só com mouse. */
  public tocarTentaculoUmido(): void {
    if (typeof window === "undefined" || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    const agora = performance.now();
    if (agora - this.ultimoTentaculoMs < TENTACULO_INTERVALO_MIN_MS) return;
    this.ultimoTentaculoMs = agora;
    Sons.tocar("garganta_tentaculo", { volume: 0.55 * this.volAlbum });
  }

  /** Compra confirmada pelo servidor no Mercado Negro. */
  public tocarPacto(): void {
    Sons.tocar("garganta_comprar", { volume: Math.min(1, this.volAlbum) });
  }

  /** Som breve ao sair da Garganta */
  public tocarSaida(): void {
    const ctx = this.garantirContexto();
    if (ctx && this.masterGain) {
      const now = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(52, now);
      o.frequency.exponentialRampToValueAtTime(220, now + 0.35);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now);
      o.stop(now + 0.4);
    }
    this.pararAmbiente();
  }

  /** Ambiente do álbum em loop + Estaladores e sussurros em intervalos aleatórios. */
  public iniciarAmbiente(intensidade: GargantaIntensidade): void {
    this.intensidade = intensidade;
    if (this.ativo) return;
    this.ativo = true;
    this.fatorGarganta = intensidade === "abismo" ? 1.15 : intensidade === "pesadelo" ? 1 : 0.8;
    if (this.masterGain && this.ctx) this.definirVolumeMaster(this.volumeMasterAtual);
    Sons.loop("garganta_ambiente_loop", { fadeIn: 3, volume: Math.min(1, this.volAlbum) });
    Sons.preparar(["garganta_sussurro", "garganta_aba_papel", "garganta_tentaculo", "garganta_comprar"]);
    this.ultimoSussurroMs = performance.now() - SUSSURRO_INTERVALO_MIN_MS + 8_000; // 1º sussurro não colado na entrada
    this.agendarProximoSussurro();
    this.agendarProximoEstalador();
  }

  private agendarProximoSussurro(): void {
    if (this.sussurroTimer) clearTimeout(this.sussurroTimer);
    if (!this.ativo) return;
    const espera = SUSSURRO_MIN_MS + Math.random() * (SUSSURRO_MAX_MS - SUSSURRO_MIN_MS);
    this.sussurroTimer = setTimeout(() => {
      if (!this.ativo) return;
      if (typeof document === "undefined" || !document.hidden) this.tocarSussurro();
      this.agendarProximoSussurro();
    }, espera);
  }

  private agendarProximoEstalador(): void {
    if (this.clickerTimer) clearTimeout(this.clickerTimer);
    if (!this.ativo) return;

    const base =
      this.intensidade === "abismo"
        ? 2600 + Math.random() * 3600
        : this.intensidade === "pesadelo"
          ? 4200 + Math.random() * 5400
          : 6800 + Math.random() * 6800;

    this.clickerTimer = setTimeout(() => {
      if (!this.ativo) return;
      if (typeof document === "undefined" || !document.hidden) {
        const agressivo = this.intensidade === "abismo" && Math.random() < 0.35;
        this.tocarEstalador({
          agressivo,
          volume: this.intensidade === "abismo" ? 0.68 : 0.48,
        });
      }
      this.agendarProximoEstalador();
    }, base);
  }

  public pararAmbiente(): void {
    this.ativo = false;
    this.comprando = false;
    if (this.clickerTimer) {
      clearTimeout(this.clickerTimer);
      this.clickerTimer = null;
    }
    if (this.sussurroTimer) {
      clearTimeout(this.sussurroTimer);
      this.sussurroTimer = null;
    }
    Sons.pararLoop("garganta_ambiente_loop", 2);
    this.pararCoracao();
  }
}

export const gargantaAudio = new GargantaAudioEngine();
