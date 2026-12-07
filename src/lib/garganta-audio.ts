"use client";

import type { GargantaIntensidade } from "@/types";
import { GARGANTA_ABISMO_CFG } from "@/lib/garganta-abismo-config";

/**
 * Motor de áudio procedural de terror da Garganta (Web Audio API; sussurros gravados em /audio/garganta).
 * Sintetiza:
 * - Estaladores (estilo The Last of Us): rajadas irregulares de estalos ósseos/guturais
 *   com eco espacial e pan estéreo (ouvido esquerdo/direito)
 * - Drone opressivo do abismo + vento fino atravessando a fenda
 * - Rasgo dimensional de abertura, rosnado de bloqueio de aba, hover corrompido e pacto.
 */
const SUSSURROS_URL = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `/audio/garganta/sussurro-${n}.mp3`);
const CAMA_URL = "/audio/garganta/cama-sussurros.mp3";

class GargantaAudioEngine {
  private gravacoes = new Map<string, Promise<AudioBuffer | null>>();
  private sussurrosTocando = new Set<AudioBufferSourceNode>();
  private ultimoSussurroUrl = "";
  private ultimoSussurroMs = 0;
  private sessao = 0;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private droneNodes: AudioNode[] = [];
  private droneGain: GainNode | null = null;
  private clickerTimer: ReturnType<typeof setTimeout> | null = null;
  private suspenderTimer: ReturnType<typeof setTimeout> | null = null;
  private ultimoUsoCtxMs = 0;
  private mutado = false;
  private ativo = false;
  private intensidade: GargantaIntensidade = "pesadelo";

  private volumeMasterAtual: number = GARGANTA_ABISMO_CFG.audio.volumeMaster;

  private garantirContexto(): AudioContext | null {
    if (typeof window === "undefined") return null;
    this.ultimoUsoCtxMs = Date.now();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.mutado ? 0 : this.volumeMasterAtual;
      this.masterGain.connect(this.ctx.destination);

      // Buffer de ruído branco reutilizável (2s)
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public estaMutado(): boolean {
    return this.mutado;
  }

  public definirMutado(mudo: boolean): void {
    this.mutado = mudo;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        mudo ? 0 : this.volumeMasterAtual,
        this.ctx.currentTime,
        0.06,
      );
    }
  }

  public definirVolumeMaster(vol: number): void {
    this.volumeMasterAtual = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.mutado) {
      this.masterGain.gain.setTargetAtTime(
        this.volumeMasterAtual,
        this.ctx.currentTime,
        0.06,
      );
    }
  }

  /** Sussurro breve sintetizado (easter egg do rosto na lanterna). */
  public tocarSussurroFantasma(): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf || this.mutado) return;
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

  /** Som de captura quando tentáculos puxam o item na compra. */
  public tocarCapturaAbismo(): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf || this.mutado) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.92);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(280, now);
    lp.frequency.exponentialRampToValueAtTime(65, now + 0.92);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.0);
    this.tocarSussurroFantasma();
  }

  public alternarMudo(): boolean {
    this.definirMutado(!this.mutado);
    return this.mutado;
  }

  /**
   * Dispara uma rajada orgânica de Estalador (The Last of Us Clicker):
   * estalos secos de garganta/osso + chiado gutural + pan estéreo esquerdo/direito.
   */
  public tocarEstalador(opcoes?: { pan?: number; agressivo?: boolean; volume?: number }): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf || this.mutado) return;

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

  private carregarGravacao(url: string): Promise<AudioBuffer | null> {
    const pronta = this.gravacoes.get(url);
    if (pronta) return pronta;
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    const nova = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ctx.decodeAudioData(b))
      .catch(() => {
        this.gravacoes.delete(url); // permite tentar de novo
        return null;
      });
    this.gravacoes.set(url, nova);
    return nova;
  }

  /** Sussurro gravado que passa de um ouvido para o centro. */
  public tocarSussurro(opcoes?: { pan?: number; volume?: number }): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || this.mutado || !this.ativo) return;
    // Várias criaturas juntas não viram uma massa de vozes.
    const agora = performance.now();
    if (agora - this.ultimoSussurroMs < 2200 || this.sussurrosTocando.size >= 2) return;
    this.ultimoSussurroMs = agora;

    const opcoesUrl = SUSSURROS_URL.filter((u) => u !== this.ultimoSussurroUrl);
    const url = opcoesUrl[Math.floor(Math.random() * opcoesUrl.length)];
    this.ultimoSussurroUrl = url;
    const sessao = this.sessao;

    void this.carregarGravacao(url).then((buf) => {
      if (!buf || !this.ativo || sessao !== this.sessao || this.mutado || !this.masterGain) return;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.86 + Math.random() * 0.2;
      const g = ctx.createGain();
      g.gain.value = opcoes?.volume ?? 0.75;
      src.connect(g);
      let pan: StereoPannerNode | null = null;
      if (typeof ctx.createStereoPanner === "function") {
        pan = ctx.createStereoPanner();
        const p = opcoes?.pan ?? (Math.random() < 0.5 ? -0.8 : 0.8);
        pan.pan.setValueAtTime(p, t);
        pan.pan.linearRampToValueAtTime(p * 0.25, t + buf.duration);
        g.connect(pan);
        pan.connect(this.masterGain);
      } else {
        g.connect(this.masterGain);
      }
      this.sussurrosTocando.add(src);
      src.onended = () => {
        this.sussurrosTocando.delete(src);
        src.disconnect();
        g.disconnect();
        pan?.disconnect();
      };
      src.start(t);
    });
  }

  /** Som dramático quando a fenda da Garganta se rasga */
  public tocarAbertura(): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf || this.mutado) return;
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
    if (!ctx || !this.masterGain || this.mutado) return;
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
    if (!ctx || !this.masterGain || !this.noiseBuf || this.mutado) return;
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

  /** Som úmido/viscoso de tinta viva quando os tentáculos emergem do card */
  public tocarTentaculoUmido(): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf || this.mutado) return;
    const now = ctx.currentTime;
    const vol = GARGANTA_ABISMO_CFG.audio.volumeTentaculo;

    // Ruído filtrado com sweep líquido (squelch úmido)
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(260, now);
    bp.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.34);
    bp.Q.value = 5.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    n.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    n.start(now, Math.random() * 0.9, 0.42);

    // Sub-bolha orgânica grave
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(52, now + 0.24);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(vol * 0.5, now + 0.04);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    o.connect(og);
    og.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.28);
  }

  /** Som ritualístico ao concluir compra na Garganta */
  public tocarPacto(): void {
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || this.mutado) return;
    const now = ctx.currentTime;
    [55, 77.78, 116.54].forEach((freq, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? "sine" : "triangle";
      o.frequency.setValueAtTime(freq, now);
      o.frequency.exponentialRampToValueAtTime(freq * 0.88, now + 1.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22 / (i + 1), now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(now);
      o.stop(now + 1.55);
    });
    setTimeout(() => this.tocarEstalador({ volume: 0.45 }), 320);
  }

  /** Som breve ao sair da Garganta */
  public tocarSaida(): void {
    const ctx = this.garantirContexto();
    if (ctx && this.masterGain && !this.mutado) {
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

  /** Inicia drone abissal + loop aleatório de Estaladores enquanto dentro da Garganta */
  public iniciarAmbiente(intensidade: GargantaIntensidade): void {
    this.intensidade = intensidade;
    if (this.ativo) return;
    const ctx = this.garantirContexto();
    if (!ctx || !this.masterGain || !this.noiseBuf) return;

    this.ativo = true;
    const now = ctx.currentTime;

    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.0001, now);
    dg.gain.linearRampToValueAtTime(
      intensidade === "abismo" ? 0.24 : intensidade === "pesadelo" ? 0.18 : 0.12,
      now + 1.2,
    );
    dg.connect(this.masterGain);
    this.droneGain = dg;

    // Drone binaural opressivo (41 Hz + 43.3 Hz)
    const o1 = ctx.createOscillator();
    o1.type = "sine";
    o1.frequency.value = 41;
    const o2 = ctx.createOscillator();
    o2.type = "triangle";
    o2.frequency.value = 43.3;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 110;

    o1.connect(lp);
    o2.connect(lp);
    lp.connect(dg);
    o1.start(now);
    o2.start(now);

    // Vento agudo fantasmagórico vazando pela rachadura
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuf;
    wind.loop = true;
    const windBp = ctx.createBiquadFilter();
    windBp.type = "bandpass";
    windBp.frequency.value = 640;
    windBp.Q.value = 7.5;
    const windG = ctx.createGain();
    windG.gain.value = 0.08;
    wind.connect(windBp);
    windBp.connect(windG);
    windG.connect(dg);
    wind.start(now);

    this.droneNodes = [o1, o2, wind, lp, windBp, windG];

    // Cama de sussurros quase inaudível, em loop
    const sessao = ++this.sessao;
    void this.carregarGravacao(CAMA_URL).then((buf) => {
      if (!buf || !this.ativo || sessao !== this.sessao || this.droneGain !== dg) return;
      const cama = ctx.createBufferSource();
      cama.buffer = buf;
      cama.loop = true;
      const camaG = ctx.createGain();
      camaG.gain.setValueAtTime(0.0001, ctx.currentTime);
      camaG.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 4);
      cama.connect(camaG);
      camaG.connect(dg);
      cama.start();
      this.droneNodes.push(cama, camaG);
    });
    SUSSURROS_URL.forEach((u) => void this.carregarGravacao(u));

    this.agendarProximoEstalador();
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
    this.sessao += 1;
    for (const s of Array.from(this.sussurrosTocando)) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    this.sussurrosTocando.clear();
    if (this.clickerTimer) {
      clearTimeout(this.clickerTimer);
      this.clickerTimer = null;
    }
    if (this.droneGain && this.ctx) {
      const g = this.droneGain;
      const nodes = this.droneNodes;
      this.droneGain = null;
      this.droneNodes = [];
      try {
        g.gain.cancelScheduledValues(this.ctx.currentTime);
        g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      } catch {
        // ignore
      }
      setTimeout(() => {
        for (const n of nodes) {
          try {
            if ("stop" in n && typeof (n as OscillatorNode).stop === "function") {
              (n as OscillatorNode).stop();
            }
            n.disconnect();
          } catch {
            // ignore
          }
        }
        try {
          g.disconnect();
        } catch {
          // ignore
        }
      }, 260);
    }
    this.agendarSuspensao(this.sessao);
  }

  /**
   * Depois do fade do drone, suspende o AudioContext para liberar a sessão de áudio
   * do celular. Se algum efeito curto tocou há pouco, espera ele terminar; qualquer
   * som novo chama garantirContexto(), que dá resume() automaticamente.
   */
  private agendarSuspensao(sessao: number, tentativas = 0): void {
    if (this.suspenderTimer) clearTimeout(this.suspenderTimer);
    this.suspenderTimer = setTimeout(() => {
      this.suspenderTimer = null;
      if (this.ativo || sessao !== this.sessao || !this.ctx) return;
      if (Date.now() - this.ultimoUsoCtxMs < 2500 && tentativas < 8) {
        this.agendarSuspensao(sessao, tentativas + 1);
        return;
      }
      if (this.ctx.state === "running") {
        void this.ctx.suspend().catch(() => {});
      }
    }, 1500);
  }
}

export const gargantaAudio = new GargantaAudioEngine();
