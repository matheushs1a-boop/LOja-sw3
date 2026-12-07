"use client";

/**
 * Motor unificado de efeitos sonoros da Loja SW3 (Shinobi World 3) — MODO TESTE.
 *
 * - 100% Web Audio API procedural (0 KB de arquivos extras, 100% original).
 * - Um único AudioContext compartilhado, criado/destravado somente após a primeira interação do usuário.
 * - Variação natural de tom (±5%) e volume em cada toque para nunca soar mecânico.
 * - Anti-spam por som, teto dinâmico suave (compressor), pausa automática quando a aba fica oculta.
 * - Falha silenciosamente se o navegador bloquear ou não suportar Web Audio API (zero erros no console).
 */

export type CategoriaSom = "interface" | "efeitos" | "ambiente";

export type NomeSom =
  // Navegação e interface
  | "aba"
  | "modal-abrir"
  | "modal-fechar"
  | "hover"
  | "sucesso"
  | "erro"
  // Missões e Combate
  | "pergaminho-abrir"
  | "pergaminho-fechar"
  | "carimbo"
  | "combate-turno"
  | "combate-boss"
  | "combate-dano"
  | "combate-cura"
  // Loja
  | "compra"
  | "inventario"
  | "cupom"
  // Spin de Clãs
  | "spin-clique"
  | "spin-vento"
  | "spin-resultado"
  | "spin-resultado-raro"
  // Lootbox
  | "lootbox-rachar"
  | "lootbox-carregar"
  | "lootbox-romper"
  | "lootbox-romper-raro"
  // Mercado Negro ("A Garganta")
  | "garganta-fenda"
  | "garganta-compra"
  | "garganta-aba"
  | "garganta-tentaculo"
  | "garganta-sussurro";

export interface OpcoesSom {
  /** Intensidade extra (ex.: nível de rachadura 1..3 ou carga 0..1). */
  intensidade?: number;
  /** Pan estéreo opcional (-1 esquerda .. 1 direita). */
  pan?: number;
  /** Multiplicador opcional de volume (0..1.5). */
  volume?: number;
}

export interface PreferenciasSom {
  mudo: boolean;
  /** Volume geral 0..1 (padrão 0.40). */
  geral: number;
  /** Volume de interface 0..1 (padrão 0.40). */
  interface: number;
  /** Volume de efeitos 0..1 (padrão 0.45). */
  efeitos: number;
  /** Volume de ambiente do Mercado Negro 0..1 (padrão 0.25). */
  ambiente: number;
}

export const PREFS_SOM_PADRAO: PreferenciasSom = {
  mudo: false,
  geral: 0.4,
  interface: 0.4,
  efeitos: 0.45,
  ambiente: 0.25,
};

const STORAGE_KEY = "sw3-sons-prefs-v1";
const PREFS_EVENT = "sw3-sons-prefs-change";

const CATEGORIA_DO_SOM: Record<NomeSom, CategoriaSom> = {
  aba: "interface",
  "modal-abrir": "interface",
  "modal-fechar": "interface",
  hover: "interface",
  sucesso: "interface",
  erro: "interface",
  "pergaminho-abrir": "efeitos",
  "pergaminho-fechar": "efeitos",
  carimbo: "efeitos",
  "combate-turno": "efeitos",
  "combate-boss": "efeitos",
  "combate-dano": "efeitos",
  "combate-cura": "efeitos",
  compra: "efeitos",
  inventario: "efeitos",
  cupom: "efeitos",
  "spin-clique": "efeitos",
  "spin-vento": "efeitos",
  "spin-resultado": "efeitos",
  "spin-resultado-raro": "efeitos",
  "lootbox-rachar": "efeitos",
  "lootbox-carregar": "efeitos",
  "lootbox-romper": "efeitos",
  "lootbox-romper-raro": "efeitos",
  "garganta-fenda": "efeitos",
  "garganta-compra": "efeitos",
  "garganta-aba": "interface",
  "garganta-tentaculo": "efeitos",
  "garganta-sussurro": "ambiente",
};

const COOLDOWN_MS: Partial<Record<NomeSom, number>> = {
  hover: 85,
  "spin-clique": 22,
  "lootbox-carregar": 90,
  "garganta-tentaculo": 140,
  "garganta-sussurro": 1800,
};

function clamp01(n: unknown, fallback: number): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

function normalizarPrefs(raw: Partial<PreferenciasSom> | null | undefined): PreferenciasSom {
  return {
    mudo: Boolean(raw?.mudo ?? PREFS_SOM_PADRAO.mudo),
    geral: clamp01(raw?.geral, PREFS_SOM_PADRAO.geral),
    interface: clamp01(raw?.interface, PREFS_SOM_PADRAO.interface),
    efeitos: clamp01(raw?.efeitos, PREFS_SOM_PADRAO.efeitos),
    ambiente: clamp01(raw?.ambiente, PREFS_SOM_PADRAO.ambiente),
  };
}

class MotorSonsSW3 {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private catGains: Record<CategoriaSom, GainNode | null> = {
    interface: null,
    efeitos: null,
    ambiente: null,
  };
  private noiseBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;

  private prefs: PreferenciasSom = { ...PREFS_SOM_PADRAO };
  private prefsCarregadas = false;
  private interagiu = false;
  private listenersInstalados = false;
  private ultimoToque = new Map<NomeSom, number>();

  // Loops contínuos (pausados quando document.hidden)
  private orbitaLoop: {
    o1: OscillatorNode;
    o2: OscillatorNode;
    filtro: BiquadFilterNode;
    gain: GainNode;
  } | null = null;

  private flutuaLoop: {
    o1: OscillatorNode;
    lfo: OscillatorNode;
    lfoGain: GainNode;
    gain: GainNode;
  } | null = null;

  private gargantaLoop: {
    nodes: AudioNode[];
    gain: GainNode;
    sussurroTimer: ReturnType<typeof setTimeout> | null;
    ativo: boolean;
  } | null = null;

  public carregarPrefs(): PreferenciasSom {
    if (this.prefsCarregadas) return { ...this.prefs };
    this.prefsCarregadas = true;
    if (typeof window === "undefined") return { ...this.prefs };
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        this.prefs = normalizarPrefs(JSON.parse(raw) as Partial<PreferenciasSom>);
      }
    } catch {
      this.prefs = { ...PREFS_SOM_PADRAO };
    }
    this.instalarListenersGlobais();
    this.aplicarGanhos();
    return { ...this.prefs };
  }

  public obterPrefs(): PreferenciasSom {
    return this.carregarPrefs();
  }

  public salvarPrefs(parcial: Partial<PreferenciasSom>): PreferenciasSom {
    const atual = this.carregarPrefs();
    const prox = normalizarPrefs({ ...atual, ...parcial });
    this.prefs = prox;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prox));
      } catch {
        // storage bloqueado: segue em memória
      }
      try {
        window.dispatchEvent(new CustomEvent<PreferenciasSom>(PREFS_EVENT, { detail: prox }));
      } catch {
        // ignore
      }
    }
    this.aplicarGanhos();
    return { ...prox };
  }

  public assinarPrefs(cb: (prefs: PreferenciasSom) => void): () => void {
    this.carregarPrefs();
    if (typeof window === "undefined") return () => {};
    const onEv = (e: Event) => {
      const d = (e as CustomEvent<PreferenciasSom>).detail;
      if (d) cb(d);
    };
    window.addEventListener(PREFS_EVENT, onEv);
    return () => window.removeEventListener(PREFS_EVENT, onEv);
  }

  private instalarListenersGlobais(): void {
    if (this.listenersInstalados || typeof window === "undefined") return;
    this.listenersInstalados = true;

    const destravar = () => {
      this.interagiu = true;
      if (this.ctx && this.ctx.state === "suspended" && !document.hidden) {
        void this.ctx.resume().catch(() => {});
      }
    };

    window.addEventListener("pointerdown", destravar, { passive: true });
    window.addEventListener("touchstart", destravar, { passive: true });
    window.addEventListener("keydown", destravar, { passive: true });

    document.addEventListener("visibilitychange", () => {
      try {
        if (!this.ctx) return;
        if (document.hidden) {
          if (this.ctx.state === "running") {
            void this.ctx.suspend().catch(() => {});
          }
        } else if (this.interagiu && !this.prefs.mudo) {
          if (this.ctx.state === "suspended") {
            void this.ctx.resume().catch(() => {});
          }
        }
      } catch {
        // ignore
      }
    });
  }

  private garantirContexto(exigirInteracao = true): AudioContext | null {
    if (typeof window === "undefined") return null;
    this.carregarPrefs();
    if (typeof document !== "undefined" && document.hidden) return null;
    if (exigirInteracao && !this.interagiu) {
      // Marca como interagido caso chamado diretamente de um handler de clique/toque.
      const ua = (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean; isActive?: boolean } }).userActivation;
      if (ua && !ua.hasBeenActive && !ua.isActive) return null;
      this.interagiu = true;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -16;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 6;
        this.compressor.attack.value = 0.005;
        this.compressor.release.value = 0.14;

        this.masterGain = this.ctx.createGain();
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);

        (["interface", "efeitos", "ambiente"] as CategoriaSom[]).forEach((cat) => {
          const g = this.ctx!.createGain();
          g.connect(this.masterGain!);
          this.catGains[cat] = g;
        });

        this.criarBuffersRuido(this.ctx);
        this.aplicarGanhos();
      }

      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private criarBuffersRuido(ctx: AudioContext): void {
    const len = Math.floor(ctx.sampleRate * 2.2);
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;
    this.noiseBuf = white;

    // Ruído rosa suave (Paul Kellet) para papel, vento, fumaça e sussurros naturais
    const pink = ctx.createBuffer(1, len, ctx.sampleRate);
    const pd = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    this.pinkBuf = pink;
  }

  private aplicarGanhos(): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const master = this.prefs.mudo ? 0 : this.prefs.geral;
      this.masterGain.gain.setTargetAtTime(master, now, 0.03);
      (["interface", "efeitos", "ambiente"] as CategoriaSom[]).forEach((cat) => {
        const g = this.catGains[cat];
        if (g) g.gain.setTargetAtTime(this.prefs[cat], now, 0.03);
      });
    } catch {
      // ignore
    }
  }

  private criarSaida(ctx: AudioContext, cat: CategoriaSom, pan?: number, volMult = 1): GainNode {
    const dest = this.catGains[cat] ?? this.masterGain ?? ctx.destination;
    const g = ctx.createGain();
    g.gain.value = Math.max(0, Math.min(1.5, volMult));
    if (typeof pan === "number" && typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      p.connect(dest);
    } else {
      g.connect(dest);
    }
    return g;
  }

  /** Variação orgânica de ±5% no pitch. */
  private pitchRand(): number {
    return 0.95 + Math.random() * 0.1;
  }

  /** Variação orgânica sutil no volume. */
  private volRand(): number {
    return 0.92 + Math.random() * 0.14;
  }

  public tocarHover(): void {
    if (typeof window === "undefined") return;
    try {
      if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    } catch {
      return;
    }
    this.tocar("hover");
  }

  public testarCategoria(cat: CategoriaSom): void {
    this.interagiu = true;
    if (cat === "interface") {
      this.tocar("sucesso");
    } else if (cat === "efeitos") {
      this.tocar("compra");
    } else {
      this.tocar("garganta-sussurro", { volume: 1.2 });
    }
  }

  public tocar(nome: NomeSom, opcoes?: OpcoesSom): void {
    try {
      const prefs = this.carregarPrefs();
      if (prefs.mudo || prefs.geral <= 0.005) return;
      const cat = CATEGORIA_DO_SOM[nome];
      if (prefs[cat] <= 0.005) return;

      // Anti-spam
      const agora = performance.now();
      const cooldown = COOLDOWN_MS[nome] ?? 45;
      const ant = this.ultimoToque.get(nome) ?? 0;
      if (agora - ant < cooldown) return;
      this.ultimoToque.set(nome, agora);

      const ctx = this.garantirContexto(nome === "hover");
      if (!ctx || !this.noiseBuf || !this.pinkBuf) return;

      const p = this.pitchRand();
      const v = this.volRand() * (opcoes?.volume ?? 1);
      const out = this.criarSaida(ctx, cat, opcoes?.pan, v);
      const t = ctx.currentTime;
      const nivel = opcoes?.intensidade ?? 1;

      switch (nome) {
        case "aba":
          this.somPapel(ctx, out, t, p, 0.13, 1900, 3200, 0.28);
          break;
        case "modal-abrir":
          this.somPufFumaca(ctx, out, t, p);
          break;
        case "modal-fechar":
          this.somPapel(ctx, out, t, p, 0.11, 2400, 950, 0.24);
          break;
        case "hover":
          this.somMadeiraCurta(ctx, out, t, p, 0.095, 1180);
          break;
        case "sucesso":
          this.somSinoSuave(ctx, out, t, p, [784, 1174.66], 0.65, 0.18);
          break;
        case "erro":
          this.somErro(ctx, out, t, p);
          break;
        case "pergaminho-abrir":
          this.somPergaminho(ctx, out, t, p, true);
          break;
        case "pergaminho-fechar":
          this.somPergaminho(ctx, out, t, p, false);
          break;
        case "carimbo":
          this.somCarimboHanko(ctx, out, t, p, 0.38);
          break;
        case "combate-turno":
          this.somTaiko(ctx, out, t, p, 112, 0.48, 0.42);
          break;
        case "combate-boss":
          this.somTaikoBoss(ctx, out, t, p);
          break;
        case "combate-dano":
          this.somImpactoSeco(ctx, out, t, p);
          break;
        case "combate-cura":
          this.somCuraChakra(ctx, out, t, p);
          break;
        case "compra":
          this.somMoedasRyo(ctx, out, t, p, false);
          this.somCarimboHanko(ctx, out, t + 0.16, p, 0.34);
          break;
        case "inventario":
          this.somKunaiGuardar(ctx, out, t, p);
          break;
        case "cupom":
          this.somPapelRasgando(ctx, out, t, p);
          this.somSinoSuave(ctx, out, t + 0.11, p, [987.77, 1479.98, 1975.5], 0.78, 0.17);
          break;
        case "spin-clique":
          this.somMadeiraCurta(ctx, out, t, p * (0.94 + Math.min(1, nivel) * 0.16), 0.26, 980);
          break;
        case "spin-vento":
          this.somVentoShuriken(ctx, out, t, p, 0.55);
          break;
        case "spin-resultado":
          this.somTaiko(ctx, out, t, p, 102, 0.58, 0.45);
          this.somSinoSuave(ctx, out, t + 0.05, p, [659.25, 987.77, 1318.5], 0.95, 0.2);
          break;
        case "spin-resultado-raro":
          this.somTaiko(ctx, out, t, p, 84, 0.75, 0.5);
          this.somGongo(ctx, out, t + 0.04, p, 1.8, 0.26);
          this.somSinoSuave(ctx, out, t + 0.1, p, [523.25, 659.25, 783.99, 1046.5, 1567.98], 1.55, 0.18);
          break;
        case "lootbox-rachar":
          this.somRachaduraPedra(ctx, out, t, p, Math.max(1, Math.min(4, nivel)));
          break;
        case "lootbox-carregar":
          this.somCargaEsfera(ctx, out, t, p, Math.max(0, Math.min(1, nivel)));
          break;
        case "lootbox-romper":
          this.somEstouroEsfera(ctx, out, t, p, false);
          break;
        case "lootbox-romper-raro":
          this.somEstouroEsfera(ctx, out, t, p, true);
          this.somTaiko(ctx, out, t, p, 82, 0.72, 0.46);
          this.somGongo(ctx, out, t + 0.05, p, 2.0, 0.25);
          this.somSinoSuave(ctx, out, t + 0.12, p, [587.33, 880, 1174.66, 1760], 1.65, 0.17);
          break;
        case "garganta-fenda":
          this.somFendaRangido(ctx, out, t, p);
          break;
        case "garganta-compra":
          this.somMoedasRyo(ctx, out, t, p * 0.78, true);
          this.somSussurroSintetizado(ctx, out, t + 0.08, p, 0.85, 0.34);
          break;
        case "garganta-aba":
          this.somPapel(ctx, out, t, p * 0.75, 0.22, 620, 380, 0.26);
          break;
        case "garganta-tentaculo":
          this.somTentaculoSombra(ctx, out, t, p);
          break;
        case "garganta-sussurro":
          this.somSussurroSintetizado(ctx, out, t, p, 1.15, 0.24);
          break;
      }
    } catch {
      // Falha silenciosa garantida
    }
  }

  /* ===================== Loops contínuos (Lootbox & Mercado Negro) ===================== */

  /** Zumbido de chakra durante a órbita das esferas da lootbox. */
  public iniciarOrbitaChakra(): void {
    try {
      this.pararOrbitaChakra();
      const prefs = this.carregarPrefs();
      if (prefs.mudo || prefs.geral <= 0.005 || prefs.efeitos <= 0.005) return;
      const ctx = this.garantirContexto(false);
      if (!ctx) return;
      const dest = this.catGains.efeitos ?? this.masterGain ?? ctx.destination;
      const now = ctx.currentTime;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.18);

      const filtro = ctx.createBiquadFilter();
      filtro.type = "bandpass";
      filtro.frequency.setValueAtTime(220, now);
      filtro.Q.value = 3.2;

      const o1 = ctx.createOscillator();
      o1.type = "triangle";
      o1.frequency.setValueAtTime(125, now);

      const o2 = ctx.createOscillator();
      o2.type = "sine";
      o2.frequency.setValueAtTime(252, now);

      o1.connect(filtro);
      o2.connect(filtro);
      filtro.connect(gain);
      gain.connect(dest);
      o1.start(now);
      o2.start(now);

      this.orbitaLoop = { o1, o2, filtro, gain };
    } catch {
      // ignore
    }
  }

  /** Ajusta tom do zumbido conforme a velocidade angular (0 = parando, 1 = pico). */
  public atualizarOrbitaChakra(vel0a1: number): void {
    if (!this.orbitaLoop || !this.ctx) return;
    try {
      const v = Math.max(0, Math.min(1, vel0a1));
      const now = this.ctx.currentTime;
      const base = 115 + v * 210;
      this.orbitaLoop.o1.frequency.setTargetAtTime(base, now, 0.06);
      this.orbitaLoop.o2.frequency.setTargetAtTime(base * 2.01, now, 0.06);
      this.orbitaLoop.filtro.frequency.setTargetAtTime(260 + v * 720, now, 0.06);
      this.orbitaLoop.gain.gain.setTargetAtTime(0.04 + v * 0.13, now, 0.06);
    } catch {
      // ignore
    }
  }

  public pararOrbitaChakra(): void {
    if (!this.orbitaLoop) return;
    const loop = this.orbitaLoop;
    this.orbitaLoop = null;
    try {
      const now = this.ctx?.currentTime ?? 0;
      loop.gain.gain.setTargetAtTime(0.0001, now, 0.08);
      setTimeout(() => {
        try {
          loop.o1.stop();
          loop.o2.stop();
          loop.o1.disconnect();
          loop.o2.disconnect();
          loop.filtro.disconnect();
          loop.gain.disconnect();
        } catch {
          // ignore
        }
      }, 280);
    } catch {
      // ignore
    }
  }

  /** Zumbido bem baixo contínuo enquanto as esferas flutuam paradas. */
  public iniciarFlutuacaoChakra(): void {
    try {
      if (this.flutuaLoop) return;
      const prefs = this.carregarPrefs();
      if (prefs.mudo || prefs.geral <= 0.005 || prefs.efeitos <= 0.005) return;
      const ctx = this.garantirContexto(false);
      if (!ctx) return;
      const dest = this.catGains.efeitos ?? this.masterGain ?? ctx.destination;
      const now = ctx.currentTime;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.55);

      const o1 = ctx.createOscillator();
      o1.type = "sine";
      o1.frequency.value = 98;

      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.value = 0.65;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 3.2;

      lfo.connect(lfoGain);
      lfoGain.connect(o1.frequency);
      o1.connect(gain);
      gain.connect(dest);

      o1.start(now);
      lfo.start(now);
      this.flutuaLoop = { o1, lfo, lfoGain, gain };
    } catch {
      // ignore
    }
  }

  public pararFlutuacaoChakra(): void {
    if (!this.flutuaLoop) return;
    const loop = this.flutuaLoop;
    this.flutuaLoop = null;
    try {
      const now = this.ctx?.currentTime ?? 0;
      loop.gain.gain.setTargetAtTime(0.0001, now, 0.1);
      setTimeout(() => {
        try {
          loop.o1.stop();
          loop.lfo.stop();
          loop.o1.disconnect();
          loop.lfo.disconnect();
          loop.lfoGain.disconnect();
          loop.gain.disconnect();
        } catch {
          // ignore
        }
      }, 300);
    } catch {
      // ignore
    }
  }

  /** Ambiente sombrio do Mercado Negro: drone grave contínuo + sussurros quase inaudíveis. */
  public iniciarAmbienteGarganta(): void {
    try {
      if (this.gargantaLoop?.ativo) return;
      const ctx = this.garantirContexto(false);
      if (!ctx || !this.pinkBuf) return;
      const dest = this.catGains.ambiente ?? this.masterGain ?? ctx.destination;
      const now = ctx.currentTime;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 1.4);
      gain.connect(dest);

      // Drone subgrave binaural opressivo (39Hz + 41.2Hz)
      const o1 = ctx.createOscillator();
      o1.type = "sine";
      o1.frequency.value = 39;

      const o2 = ctx.createOscillator();
      o2.type = "triangle";
      o2.frequency.value = 41.2;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 96;

      o1.connect(lp);
      o2.connect(lp);
      lp.connect(gain);
      o1.start(now);
      o2.start(now);

      // Ar frio vazando nas sombras
      const air = ctx.createBufferSource();
      air.buffer = this.pinkBuf;
      air.loop = true;
      const airBp = ctx.createBiquadFilter();
      airBp.type = "bandpass";
      airBp.frequency.value = 480;
      airBp.Q.value = 5.5;
      const airG = ctx.createGain();
      airG.gain.value = 0.08;
      air.connect(airBp);
      airBp.connect(airG);
      airG.connect(gain);
      air.start(now);

      const estado = {
        nodes: [o1, o2, lp, air, airBp, airG],
        gain,
        sussurroTimer: null as ReturnType<typeof setTimeout> | null,
        ativo: true,
      };
      this.gargantaLoop = estado;

      const agendarSussurro = () => {
        if (!estado.ativo) return;
        const espera = 7500 + Math.random() * 11500;
        estado.sussurroTimer = setTimeout(() => {
          if (!estado.ativo) return;
          if (typeof document === "undefined" || !document.hidden) {
            this.tocar("garganta-sussurro", {
              pan: (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.4),
              volume: 0.55,
            });
          }
          agendarSussurro();
        }, espera);
      };
      agendarSussurro();
    } catch {
      // ignore
    }
  }

  public pararAmbienteGarganta(): void {
    if (!this.gargantaLoop) return;
    const loop = this.gargantaLoop;
    loop.ativo = false;
    this.gargantaLoop = null;
    if (loop.sussurroTimer) clearTimeout(loop.sussurroTimer);
    try {
      const now = this.ctx?.currentTime ?? 0;
      loop.gain.gain.setTargetAtTime(0.0001, now, 0.12);
      setTimeout(() => {
        for (const n of loop.nodes) {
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
          loop.gain.disconnect();
        } catch {
          // ignore
        }
      }, 360);
    } catch {
      // ignore
    }
  }

  /* ===================== Síntese Procedural (Estética Ninja Japonesa) ===================== */

  private somPapel(
    ctx: AudioContext,
    out: GainNode,
    t: number,
    p: number,
    dur: number,
    fIni: number,
    fFim: number,
    vol: number,
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.pinkBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(fIni * p, t);
    bp.frequency.exponentialRampToValueAtTime(Math.max(120, fFim * p), t + dur);
    bp.Q.value = 1.8;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.9, dur + 0.03);
  }

  private somPufFumaca(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    // Sopro de fumaça ninja (ruído rosa low-pass descendente + micro sub thump)
    const src = ctx.createBufferSource();
    src.buffer = this.pinkBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1650 * p, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    src.connect(lp);
    lp.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.7, 0.28);

    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(145 * p, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.18, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(og);
    og.connect(out);
    o.start(t);
    o.stop(t + 0.14);
  }

  private somMadeiraCurta(
    ctx: AudioContext,
    out: GainNode,
    t: number,
    p: number,
    vol: number,
    freqBase: number,
  ): void {
    // Hyōshigi / tique seco de madeira japonesa
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(freqBase * p, t);
    o.frequency.exponentialRampToValueAtTime(freqBase * 0.56 * p, t + 0.032);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freqBase * 1.15 * p;
    bp.Q.value = 4.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
    o.connect(bp);
    bp.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.05);
  }

  private somSinoSuave(
    ctx: AudioContext,
    out: GainNode,
    t: number,
    p: number,
    notas: number[],
    dur: number,
    vol: number,
  ): void {
    notas.forEach((f, idx) => {
      const inicio = t + idx * 0.055;
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f * p, inicio);

      const oHarm = ctx.createOscillator();
      oHarm.type = "sine";
      oHarm.frequency.setValueAtTime(f * 2.756 * p, inicio); // parcial metálico típico de sino japonês

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, inicio);
      g.gain.linearRampToValueAtTime(vol / (1 + idx * 0.18), inicio + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, inicio + dur);

      const gH = ctx.createGain();
      gH.gain.setValueAtTime(0.0001, inicio);
      gH.gain.linearRampToValueAtTime((vol * 0.24) / (1 + idx * 0.2), inicio + 0.008);
      gH.gain.exponentialRampToValueAtTime(0.0001, inicio + dur * 0.48);

      o.connect(g);
      g.connect(out);
      oHarm.connect(gH);
      gH.connect(out);
      o.start(inicio);
      o.stop(inicio + dur + 0.04);
      oHarm.start(inicio);
      oHarm.stop(inicio + dur * 0.52);
    });
  }

  private somErro(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    // Batida surda de madeira + nota grave curta
    this.somMadeiraCurta(ctx, out, t, p * 0.72, 0.28, 340);
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(168 * p, t + 0.02);
    o.frequency.exponentialRampToValueAtTime(112 * p, t + 0.22);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 380;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t + 0.02);
    g.gain.linearRampToValueAtTime(0.24, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(lp);
    lp.connect(g);
    g.connect(out);
    o.start(t + 0.02);
    o.stop(t + 0.26);
  }

  private somPergaminho(ctx: AudioContext, out: GainNode, t: number, p: number, abrindo: boolean): void {
    const dur = abrindo ? 0.36 : 0.22;
    // Farfalhar do papel desenrolando / enrolando
    this.somPapel(
      ctx,
      out,
      t,
      p,
      dur,
      abrindo ? 950 : 2100,
      abrindo ? 2600 : 880,
      abrindo ? 0.34 : 0.26,
    );
    // Atrito suave de madeira dos rolos (2–3 micro-cliques)
    const cliques = abrindo ? [0.02, 0.14, 0.28] : [0.02, 0.13];
    cliques.forEach((dt, i) => {
      this.somMadeiraCurta(ctx, out, t + dt, p * (0.85 + i * 0.1), 0.14, 620);
    });
  }

  private somCarimboHanko(ctx: AudioContext, out: GainNode, t: number, p: number, vol: number): void {
    // Golpe firme de carimbo de madeira sobre papel
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(185 * p, t);
    o.frequency.exponentialRampToValueAtTime(54, t + 0.095);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.15);

    this.somPapel(ctx, out, t, p, 0.055, 1600, 700, vol * 0.55);
  }

  private somTaiko(
    ctx: AudioContext,
    out: GainNode,
    t: number,
    p: number,
    freq: number,
    dur: number,
    vol: number,
  ): void {
    // Membrana ressonante de taiko + ataque de baqueta bachi
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * 1.65 * p, t);
    o.frequency.exponentialRampToValueAtTime(freq * p, t + 0.065);
    o.frequency.exponentialRampToValueAtTime(freq * 0.72 * p, t + dur);

    const o2 = ctx.createOscillator();
    o2.type = "triangle";
    o2.frequency.setValueAtTime(freq * 2.1 * p, t);
    o2.frequency.exponentialRampToValueAtTime(freq * 1.4 * p, t + dur * 0.4);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(640, t);
    lp.frequency.exponentialRampToValueAtTime(170, t + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    o.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.04);
    o2.start(t);
    o2.stop(t + dur * 0.45);

    // Ataque seco da baqueta na pele
    this.somPapel(ctx, out, t, p, 0.045, 920, 340, vol * 0.55);
  }

  private somTaikoBoss(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    this.somTaiko(ctx, out, t, p, 64, 0.92, 0.52);
    // Ronco baixo ameaçador
    const r = ctx.createOscillator();
    r.type = "sawtooth";
    r.frequency.setValueAtTime(58 * p, t + 0.04);
    r.frequency.exponentialRampToValueAtTime(34 * p, t + 0.85);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 140;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t + 0.04);
    g.gain.linearRampToValueAtTime(0.22, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    r.connect(lp);
    lp.connect(g);
    g.connect(out);
    r.start(t + 0.04);
    r.stop(t + 0.94);
  }

  private somImpactoSeco(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(210 * p, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.15);

    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1250 * p;
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    n.connect(bp);
    bp.connect(ng);
    ng.connect(out);
    n.start(t, Math.random() * 0.5, 0.09);
  }

  private somCuraChakra(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    [293.66, 440, 587.33].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f * 0.84 * p, t + i * 0.04);
      o.frequency.exponentialRampToValueAtTime(f * 1.28 * p, t + 0.62);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.04);
      g.gain.linearRampToValueAtTime(0.11 / (1 + i * 0.25), t + 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
      o.connect(g);
      g.connect(out);
      o.start(t + i * 0.04);
      o.stop(t + 0.72);
    });
  }

  private somMoedasRyo(ctx: AudioContext, out: GainNode, t: number, p: number, sombrio: boolean): void {
    const freqs = sombrio ? [1540, 2110, 1890] : [2350, 3140, 2790];
    freqs.forEach((f, i) => {
      const dt = i * 0.048;
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f * p, t + dt);
      const o2 = ctx.createOscillator();
      o2.type = "triangle";
      o2.frequency.setValueAtTime(f * 1.51 * p, t + dt);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.linearRampToValueAtTime(0.16, t + dt + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.26);
      o.connect(g);
      o2.connect(g);
      g.connect(out);
      o.start(t + dt);
      o.stop(t + dt + 0.28);
      o2.start(t + dt);
      o2.stop(t + dt + 0.2);
    });
  }

  private somKunaiGuardar(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    // Metal deslizando na bainha + clique seco final
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(4200 * p, t);
    bp.frequency.exponentialRampToValueAtTime(1850 * p, t + 0.18);
    bp.Q.value = 9.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    n.connect(bp);
    bp.connect(g);
    g.connect(out);
    n.start(t, Math.random() * 0.8, 0.22);

    this.somMadeiraCurta(ctx, out, t + 0.16, p * 1.15, 0.2, 1340);
  }

  private somPapelRasgando(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    for (let i = 0; i < 3; i++) {
      this.somPapel(ctx, out, t + i * 0.036, p, 0.085, 2900 - i * 420, 1100, 0.24);
    }
  }

  private somVentoShuriken(ctx: AudioContext, out: GainNode, t: number, p: number, dur: number): void {
    const n = ctx.createBufferSource();
    n.buffer = this.pinkBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(480 * p, t);
    bp.frequency.exponentialRampToValueAtTime(2200 * p, t + dur * 0.35);
    bp.frequency.exponentialRampToValueAtTime(620 * p, t + dur);
    bp.Q.value = 3.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    n.connect(bp);
    bp.connect(g);
    g.connect(out);
    n.start(t, Math.random() * 0.6, dur + 0.04);
  }

  private somGongo(ctx: AudioContext, out: GainNode, t: number, p: number, dur: number, vol: number): void {
    const parciais = [1, 1.41, 1.98, 2.63, 3.19];
    const base = 138 * p;
    parciais.forEach((mult, idx) => {
      const o = ctx.createOscillator();
      o.type = idx === 0 ? "sine" : "triangle";
      o.frequency.setValueAtTime(base * mult, t);
      o.frequency.exponentialRampToValueAtTime(base * mult * 0.97, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol / (1 + idx * 0.65), t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (1 - idx * 0.1));
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
  }

  private somRachaduraPedra(ctx: AudioContext, out: GainNode, t: number, p: number, nivel: number): void {
    const forca = 0.2 + nivel * 0.09;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime((2200 + nivel * 460) * p, t);
    bp.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(forca, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095 + nivel * 0.015);
    n.connect(bp);
    bp.connect(g);
    g.connect(out);
    n.start(t, Math.random() * 0.8, 0.16);

    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime((820 + nivel * 180) * p, t);
    o.frequency.exponentialRampToValueAtTime(220 * p, t + 0.08);
    const og = ctx.createGain();
    og.gain.setValueAtTime(forca * 0.45, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(og);
    og.connect(out);
    o.start(t);
    o.stop(t + 0.1);
  }

  private somCargaEsfera(ctx: AudioContext, out: GainNode, t: number, p: number, carga: number): void {
    const f = (165 + carga * 340) * p;
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.18, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07 + carga * 0.09, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.18);
  }

  private somEstouroEsfera(ctx: AudioContext, out: GainNode, t: number, p: number, raro: boolean): void {
    // Estouro de energia + vento
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime((raro ? 140 : 120) * p, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.34);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(raro ? 0.42 : 0.32, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.42);

    this.somVentoShuriken(ctx, out, t, p, raro ? 0.72 : 0.48);
  }

  private somFendaRangido(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    // Rangidos e estalos baixos de rachadura abrindo
    for (let i = 0; i < 4; i++) {
      const dt = i * (0.07 + Math.random() * 0.05);
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime((520 + i * 240) * p, t + dt);
      bp.Q.value = 6.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.linearRampToValueAtTime(0.18, t + dt + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.055);
      n.connect(bp);
      bp.connect(g);
      g.connect(out);
      n.start(t + dt, Math.random() * 0.7, 0.08);
    }

    const r = ctx.createOscillator();
    r.type = "sawtooth";
    r.frequency.setValueAtTime(86 * p, t);
    r.frequency.exponentialRampToValueAtTime(38 * p, t + 0.45);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 180;
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.linearRampToValueAtTime(0.18, t + 0.06);
    rg.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
    r.connect(lp);
    lp.connect(rg);
    rg.connect(out);
    r.start(t);
    r.stop(t + 0.52);
  }

  private somTentaculoSombra(ctx: AudioContext, out: GainNode, t: number, p: number): void {
    const n = ctx.createBufferSource();
    n.buffer = this.pinkBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(240 * p, t);
    bp.frequency.exponentialRampToValueAtTime(760 * p, t + 0.14);
    bp.frequency.exponentialRampToValueAtTime(260 * p, t + 0.3);
    bp.Q.value = 5.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    n.connect(bp);
    bp.connect(g);
    g.connect(out);
    n.start(t, Math.random() * 0.7, 0.36);
  }

  private somSussurroSintetizado(
    ctx: AudioContext,
    out: GainNode,
    t: number,
    p: number,
    dur: number,
    vol: number,
  ): void {
    // Formantes vocálicos filtrados sobre ruído rosa (sussurro fantasmagórico 100% procedural)
    const src = ctx.createBufferSource();
    src.buffer = this.pinkBuf;

    const f1 = ctx.createBiquadFilter();
    f1.type = "bandpass";
    f1.frequency.setValueAtTime(1150 * p, t);
    f1.frequency.exponentialRampToValueAtTime(520 * p, t + dur);
    f1.Q.value = 7.5;

    const f2 = ctx.createBiquadFilter();
    f2.type = "bandpass";
    f2.frequency.setValueAtTime(2100 * p, t);
    f2.frequency.exponentialRampToValueAtTime(980 * p, t + dur);
    f2.Q.value = 9.0;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(f1);
    src.connect(f2);
    f1.connect(g);
    f2.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.8, dur + 0.05);
  }
}

export const motorSons = new MotorSonsSW3();

/** Função principal única usada pelo site inteiro para disparar sons. */
export function tocar(nome: NomeSom, opcoes?: OpcoesSom): void {
  motorSons.tocar(nome, opcoes);
}

/** Tique discreto de madeira só em dispositivos com mouse/hover (nunca no toque). */
export function tocarHover(): void {
  motorSons.tocarHover();
}
