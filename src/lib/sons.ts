/**
 * Sons — gerenciador ÚNICO de efeitos sonoros do SW3 (Álbum de Sons v1.0, ver SONS-CREDITOS.md).
 * Port em TypeScript do `sons.js` do álbum, seguro para SSR (nada roda no servidor).
 *
 *   Sons.tocar("loja_comprar");
 *   Sons.tocar("ui_aba_papel");                 // sorteia entre ui_aba_papel_1/2/3 sem repetir o último
 *   Sons.loop("garganta_ambiente_loop", { fadeIn: 3 });  Sons.pararLoop("garganta_ambiente_loop", 2);
 *   Sons.setVolume("efeitos", 0.7);             // geral, música, interface, efeitos e ambiente
 *   Sons.setMudo(true);
 *
 * Atalhos no HTML: data-som="ui_clique" (clique) e data-som-hover="ui_hover" (hover, só com mouse).
 *
 * - Nada é baixado no carregamento: o áudio só nasce depois do 1º toque/clique/tecla.
 * - OGG/Opus onde há suporte, MP3 no resto (Safari/iPhone antigos, navegadores internos).
 * - Anti-spam por som, limite de vozes, pausa com a aba oculta e soneca do AudioContext quando
 *   nada toca (libera a sessão de áudio do celular).
 * - Falhou? O site segue e o console fica limpo.
 *
 * Efeitos sintetizados à parte (ex.: Estaladores da Garganta) usam `Sons.contexto()` e
 * `Sons.saida(grupo)`, para obedecer ao mesmo Mudo e aos mesmos volumes.
 */

export type GrupoVolume = "interface" | "efeitos" | "ambiente";
export type GrupoPref = "geral" | "musica" | GrupoVolume;
export type PrefsSons = Record<GrupoPref, number> & { mudo: boolean };

type InfoSom = { id: string; grupoVolume?: GrupoVolume; loop?: boolean; duracao?: number };
type OpcoesTocar = {
  volume?: number;
  variar?: boolean;
  tom?: number;
  atraso?: number;
  pan?: number;
  /** Som de apoio (ex.: toast): não toca se um som principal disparou há < 0,6 s, ou logo depois. */
  secundario?: boolean;
};
type OpcoesLoop = { fadeIn?: number; volume?: number };
type HandleLoop = { src: AudioBufferSourceNode | null; gain: GainNode | null; parado: boolean; volume: number };

/** Mude a versão para invalidar o cache longo de /sons/* quando os arquivos forem regerados. */
const VERSAO = "1";
const BASE = "/sons/";
const CHAVE = "sw3.sons.v1";
const PADRAO: PrefsSons = { geral: 0.6, musica: 0.5, interface: 0.8, efeitos: 1.0, ambiente: 0.5, mudo: false };
const GAP_PADRAO = 0.045; // s mínimos entre dois disparos do mesmo som
const GAP_ESPECIAL: Record<string, number> = {
  ui_hover: 0.09,
  ui_clique: 0.06,
  spin_tique: 0.012,
  ui_toast_sino: 0.8,
  loja_moeda: 0.25,
  garganta_tentaculo: 1.4,
  garganta_criatura_respirar: 4,
  garganta_fenda_estalo: 0.6,
  missao_pergaminho_abrir: 1.0,
};
const MAX_VOZES = 4;
const SONECA_MS = 4000;

let ctx: AudioContext | null = null;
let manifest: Record<string, InfoSom> | null = null;
let manifestPromise: Promise<Record<string, InfoSom>> | null = null;
let formato: "ogg" | "mp3" = "mp3";
const grupos: Partial<Record<GrupoPref, GainNode>> = {};
const buffers = new Map<string, AudioBuffer>();
const carregando = new Map<string, Promise<AudioBuffer | null>>();
const ultimoDisparo = new Map<string, number>();
const vozes = new Map<string, Set<AudioBufferSourceNode>>();
const loops = new Map<string, HandleLoop>();
const ultimoDaFamilia = new Map<string, string>();
let prefs: PrefsSons = { ...PADRAO };
let prefsLidas = false;
let destravado = false;
let iniciado = false;
let usoExterno = 0; // ms do último uso por síntese externa (adia a soneca)
let sonecaTimer: ReturnType<typeof setTimeout> | null = null;
let ultimoPrincipalMs = -1e9;
const JANELA_PRINCIPAL_MS = 600;
/** Sons que "ganham" de um toast da mesma ação: resultados, combate, lootbox, spin (prioridade ≤ 4). */
const ehPrincipal = (id: string) => prioridade(id) <= 4;
/** Pedidos antes do 1º toque: loops esperam; sons curtos só valem se o toque vier logo (1,5 s). */
const fila: Array<[string, OpcoesTocar | OpcoesLoop, "som" | "loop", number]> = [];
const VALIDADE_FILA_MS = 1500;

const noNavegador = () => typeof window !== "undefined";

/* ---------------- preferências ---------------- */
function lerPrefs(): PrefsSons {
  try {
    const p = JSON.parse(window.localStorage.getItem(CHAVE) || "null") as Partial<PrefsSons> | null;
    return { ...PADRAO, ...(p || {}) };
  } catch {
    return { ...PADRAO };
  }
}
function garantirPrefs() {
  if (!prefsLidas && noNavegador()) {
    prefs = lerPrefs();
    prefsLidas = true;
  }
}
function salvarPrefs() {
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify(prefs));
  } catch {
    /* aba anônima / navegador interno */
  }
  window.dispatchEvent(new CustomEvent("sw3:sons-prefs", { detail: { ...prefs } }));
}

/* ---------------- infraestrutura ---------------- */
function suportaOpus(): boolean {
  try {
    const a = document.createElement("audio");
    return !!a.canPlayType && a.canPlayType('audio/ogg; codecs="opus"').replace(/no/, "") !== "";
  } catch {
    return false;
  }
}

function criarContexto(): AudioContext | null {
  if (ctx) return ctx;
  if (!noNavegador()) return null;
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC({ latencyHint: "interactive" });
  } catch {
    return null;
  }
  formato = suportaOpus() ? "ogg" : "mp3";
  const geral = ctx.createGain();
  geral.connect(ctx.destination);
  grupos.geral = geral;
  for (const g of ["interface", "efeitos", "ambiente"] as const) {
    const n = ctx.createGain();
    n.connect(geral);
    grupos[g] = n;
  }
  aplicarVolumes(0);
  return ctx;
}

function aplicarVolumes(rampa = 0.08) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const set = (node: GainNode | undefined, v: number) => {
    if (!node) return;
    try {
      node.gain.cancelScheduledValues(t);
      node.gain.setTargetAtTime(v, t, rampa || 0.001);
    } catch {
      node.gain.value = v;
    }
  };
  set(grupos.geral, prefs.mudo ? 0 : prefs.geral);
  set(grupos.interface, prefs.interface);
  set(grupos.efeitos, prefs.efeitos);
  set(grupos.ambiente, prefs.ambiente);
}

/** Acorda o contexto (depois de soneca ou aba oculta) e adia a próxima soneca. */
function acordar() {
  if (!ctx) return;
  if (sonecaTimer) {
    clearTimeout(sonecaTimer);
    sonecaTimer = null;
  }
  if (ctx.state !== "running" && !document.hidden) void ctx.resume().catch(() => {});
}

function haSomAtivo() {
  if (loops.size > 0) return true;
  for (const s of vozes.values()) if (s.size > 0) return true;
  return Date.now() - usoExterno < SONECA_MS;
}

function agendarSoneca() {
  if (!ctx || sonecaTimer) return;
  sonecaTimer = setTimeout(function checar() {
    sonecaTimer = null;
    if (!ctx) return;
    if (haSomAtivo()) {
      sonecaTimer = setTimeout(checar, SONECA_MS);
      return;
    }
    if (ctx.state === "running") void ctx.suspend().catch(() => {});
  }, SONECA_MS);
}

function carregarManifest(): Promise<Record<string, InfoSom>> {
  if (manifest) return Promise.resolve(manifest);
  if (!manifestPromise) {
    manifestPromise = fetch(`${BASE}sons-manifest.json?v=${VERSAO}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ sons?: InfoSom[] }>) : null))
      .then((m) => {
        const mapa: Record<string, InfoSom> = {};
        for (const s of m?.sons || []) mapa[s.id] = s;
        manifest = mapa;
        return mapa;
      })
      .catch(() => {
        manifestPromise = null; // tenta de novo no próximo som
        return {};
      });
  }
  return manifestPromise;
}

function decodificar(ab: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((ok, erro) => ctx!.decodeAudioData(ab, ok, erro));
}

function carregarBuffer(id: string): Promise<AudioBuffer | null> {
  const pronto = buffers.get(id);
  if (pronto) return Promise.resolve(pronto);
  const emCurso = carregando.get(id);
  if (emCurso) return emCurso;
  if (!ctx) return Promise.resolve(null);
  const baixar = (ext: "ogg" | "mp3") =>
    fetch(`${BASE}${ext}/${id}.${ext}?v=${VERSAO}`).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    });
  const p = baixar(formato)
    .then(decodificar)
    .catch(() => {
      // o navegador disse que toca Opus mas não decodificou: tenta MP3 uma vez
      if (formato === "ogg") return baixar("mp3").then(decodificar);
      throw new Error("sem áudio");
    })
    .then((buf) => {
      buffers.set(id, buf);
      carregando.delete(id);
      return buf;
    })
    .catch(() => {
      carregando.delete(id);
      return null;
    });
  carregando.set(id, p);
  return p;
}

function destravar() {
  if (destravado) return;
  garantirPrefs();
  if (!criarContexto() || !ctx) return;
  destravado = true;
  try {
    // buffer silencioso destrava o áudio no iOS
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
  } catch {
    /* ok */
  }
  acordar();
  void carregarManifest().then(() => {
    // pré-carrega os sons de interface mais comuns (são minúsculos)
    ["ui_clique", "ui_aba_papel_1", "ui_aba_papel_2", "ui_aba_papel_3", "ui_modal_abrir", "ui_modal_fechar"].forEach(
      (id) => void carregarBuffer(id),
    );
    while (fila.length) {
      const [id, o, tipo, quando] = fila.shift()!;
      if (tipo === "loop") loop(id, o as OpcoesLoop);
      else if (performance.now() - quando < VALIDADE_FILA_MS) tocar(id, o as OpcoesTocar);
    }
    agendarSoneca();
  });
}

function resolverId(id: string): string | null {
  if (manifest?.[id]) return id;
  // família: ui_aba_papel → ui_aba_papel_1, _2, _3 (sorteia sem repetir o último)
  const fam = Object.keys(manifest || {}).filter((k) => k.startsWith(id + "_") && /_\d+$/.test(k));
  if (!fam.length) return null;
  const anterior = ultimoDaFamilia.get(id);
  const opcoes = fam.length > 1 ? fam.filter((k) => k !== anterior) : fam;
  const escolhido = opcoes[Math.floor(Math.random() * opcoes.length)];
  ultimoDaFamilia.set(id, escolhido);
  return escolhido;
}

/* ---------------- API ---------------- */
/** Toca um som. opts: volume (1), variar (true: leve variação de tom/volume), tom (semitons), atraso (s), pan (-1..1). */
export type ControleSom = { parar: (fadeOut?: number) => void };
const CONTROLE_NULO: ControleSom = { parar: () => {} };

/** Prioridade (guia §3): 1 = mais importante. Dentro de 80 ms, só o mais importante toca. */
function prioridade(id: string): number {
  if (id.startsWith("loot_revelar") || id.startsWith("spin_resultado") || id === "missao_concluida") return 1;
  if (id === "loot_romper" || id.startsWith("loot_rachar")) return 2;
  if (id.startsWith("combate_")) return 3;
  if (
    id === "loja_comprar" || id === "garganta_comprar" || id.startsWith("loja_cupom") ||
    id === "loja_saldo_insuficiente" || id === "ui_erro" || id === "ui_sucesso" ||
    (id.startsWith("missao_") && !id.startsWith("missao_pergaminho"))
  ) return 4;
  if (id.startsWith("ui_aba_papel") || id === "garganta_aba_papel" || id.startsWith("ui_modal") || id.startsWith("missao_pergaminho")) return 5;
  if (id === "ui_toast_sino" || id === "ui_notificacao_staff" || id === "loja_moeda" || id === "loja_inventario_kunai") return 6;
  if (id === "ui_clique" || id === "ui_hover" || id === "spin_tique") return 8;
  return 7;
}
const JANELA_PRIORIDADE_MS = 80;
let ultimoEvento: { prio: number; t: number; controle: ControleSom } | null = null;

/** Dentro do Mercado Negro: troca os sons normais pelos garganta_* e cala sino/koto (guia §1.8). */
let modoGarganta = false;
function setModoGarganta(ativo: boolean) {
  modoGarganta = ativo;
}
function traduzir(id: string): string | null {
  if (!modoGarganta) return id;
  if (id === "ui_aba_papel") return "garganta_aba_papel";
  if (id === "loja_comprar") return "garganta_comprar";
  if (id === "ui_toast_sino" || id === "ui_sucesso" || id === "missao_concluida" || id === "loja_cupom_resgatar") return null;
  return id;
}

/**
 * Toca um som e devolve um controle `{ parar(fadeOut) }`.
 * opts: volume (1), variar (true), tom (semitons), atraso (s), pan (-1..1), secundario (toast).
 */
function tocar(idPedido: string, opts: OpcoesTocar = {}): ControleSom {
  if (!noNavegador()) return CONTROLE_NULO;
  garantirPrefs();
  if (prefs.mudo) return CONTROLE_NULO;
  const id = traduzir(idPedido);
  if (!id) return CONTROLE_NULO;
  if (opts.secundario) {
    // espera um instante: se o som principal da mesma ação vier logo antes/depois, ele ganha
    if (performance.now() - ultimoPrincipalMs < JANELA_PRINCIPAL_MS) return CONTROLE_NULO;
    const pedido = performance.now();
    setTimeout(() => {
      if (ultimoPrincipalMs < pedido) tocar(id, { ...opts, secundario: false });
    }, 120);
    return CONTROLE_NULO;
  }
  if (!destravado) {
    if (fila.filter((f) => f[2] === "som").length < 3) fila.push([id, opts, "som", performance.now()]);
    return CONTROLE_NULO;
  }
  if (!ctx) return CONTROLE_NULO;
  if (!manifest) {
    const pendente = { cancelado: false };
    void carregarManifest().then((m) => {
      if (!pendente.cancelado && Object.keys(m).length) tocar(id, opts);
    });
    return { parar: () => { pendente.cancelado = true; } };
  }
  const real = resolverId(id);
  if (!real) return CONTROLE_NULO;
  const info = manifest[real];

  // prioridade: sons agendados com atraso (ex.: "revelar tudo") já vêm escalonados
  const prio = prioridade(real);
  const agoraMs = performance.now();
  if (!opts.atraso && ultimoEvento && agoraMs - ultimoEvento.t < JANELA_PRIORIDADE_MS && prio < 8) {
    if (ultimoEvento.prio < prio) return CONTROLE_NULO;
    if (ultimoEvento.prio > prio && ultimoEvento.prio < 8) ultimoEvento.controle.parar(0.03);
  }
  if (ehPrincipal(real)) ultimoPrincipalMs = agoraMs;

  acordar();
  const agora = ctx.currentTime;
  const gap = GAP_ESPECIAL[real] ?? GAP_ESPECIAL[id] ?? GAP_PADRAO;
  if (agora - (ultimoDisparo.get(real) ?? -999) < gap) return CONTROLE_NULO;
  ultimoDisparo.set(real, agora);
  const ativos = vozes.get(real) ?? new Set<AudioBufferSourceNode>();
  vozes.set(real, ativos);
  if (ativos.size >= MAX_VOZES) {
    const maisAntigo = ativos.values().next().value;
    if (maisAntigo) {
      try {
        maisAntigo.stop();
      } catch {
        /* ok */
      }
      ativos.delete(maisAntigo);
    }
  }

  const estado: { src: AudioBufferSourceNode | null; g: GainNode | null; cancelado: boolean } = {
    src: null,
    g: null,
    cancelado: false,
  };
  const controle: ControleSom = {
    parar(fadeOut = 0.1) {
      estado.cancelado = true;
      if (!estado.src || !estado.g || !ctx) return;
      const t = ctx.currentTime;
      try {
        estado.g.gain.cancelScheduledValues(t);
        estado.g.gain.setTargetAtTime(0, t, Math.max(fadeOut, 0.005) / 3);
        estado.src.stop(t + fadeOut + 0.05);
      } catch {
        /* ok */
      }
    },
  };
  if (prio < 8 && !opts.atraso) ultimoEvento = { prio, t: agoraMs, controle };

  void carregarBuffer(real).then((buf) => {
    if (!buf || !ctx || prefs.mudo || estado.cancelado) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const variar = opts.variar !== false;
    const semitons = (opts.tom || 0) + (variar ? (Math.random() * 2 - 1) * 0.6 : 0);
    src.playbackRate.value = Math.pow(2, semitons / 12);
    const g = ctx.createGain();
    g.gain.value = (opts.volume ?? 1) * (variar ? 0.9 + Math.random() * 0.15 : 1);
    let ultimo: AudioNode = src.connect(g);
    let pan: StereoPannerNode | null = null;
    if (typeof opts.pan === "number" && typeof ctx.createStereoPanner === "function") {
      pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, opts.pan));
      ultimo = g.connect(pan);
    }
    ultimo.connect(grupos[info?.grupoVolume ?? "efeitos"] ?? grupos.efeitos!);
    ativos.add(src);
    estado.src = src;
    estado.g = g;
    src.onended = () => {
      ativos.delete(src);
      try {
        g.disconnect();
        pan?.disconnect();
      } catch {
        /* ok */
      }
      agendarSoneca();
    };
    src.start(ctx.currentTime + (opts.atraso || 0));
  });
  return controle;
}

/** Inicia um loop (ambiente, vento do spin, flutuação da lootbox, coração da fenda). Idempotente. */
function loop(id: string, { fadeIn = 1.0, volume = 1 }: OpcoesLoop = {}) {
  if (!noNavegador()) return;
  garantirPrefs();
  if (prefs.mudo) return; // mudo: nem acorda o áudio (quem desmuta pede o loop de novo)
  if (!destravado) {
    if (!fila.some((f) => f[0] === id && f[2] === "loop")) fila.push([id, { fadeIn, volume }, "loop", performance.now()]);
    return;
  }
  if (!ctx || loops.has(id)) return;
  const handle: HandleLoop = { src: null, gain: null, parado: false, volume };
  loops.set(id, handle);
  acordar();
  void carregarManifest()
    .then(() => carregarBuffer(id))
    .then((buf) => {
      if (!buf || !ctx || handle.parado) return;
      const info = manifest?.[id];
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(handle.volume, ctx.currentTime, Math.max(fadeIn, 0.01) / 3);
      src.connect(g).connect(grupos[info?.grupoVolume ?? "ambiente"] ?? grupos.ambiente!);
      src.start();
      handle.src = src;
      handle.gain = g;
    });
}

/** Ajusta o volume de um loop em andamento (ex.: vento do spin acompanhando a velocidade). */
function volumeLoop(id: string, volume: number, rampa = 0.08) {
  const h = loops.get(id);
  if (!h) return;
  h.volume = Math.max(0, volume);
  if (!h.gain || !ctx) return;
  try {
    h.gain.gain.setTargetAtTime(h.volume, ctx.currentTime, Math.max(rampa, 0.005));
  } catch {
    /* ok */
  }
}

function pararLoop(id: string, fadeOut = 1.0) {
  // loop pedido antes do 1º toque e ainda na fila: só remove
  for (let i = fila.length - 1; i >= 0; i--) if (fila[i][0] === id && fila[i][2] === "loop") fila.splice(i, 1);
  const h = loops.get(id);
  if (!h) return;
  h.parado = true;
  loops.delete(id);
  if (!h.src || !h.gain || !ctx) return;
  const t = ctx.currentTime;
  const src = h.src;
  const g = h.gain;
  try {
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, Math.max(fadeOut, 0.01) / 3);
    src.stop(t + fadeOut + 0.1);
    src.onended = () => {
      try {
        g.disconnect();
      } catch {
        /* ok */
      }
      agendarSoneca();
    };
  } catch {
    /* ok */
  }
}

function pararTudo() {
  fila.length = 0;
  for (const id of [...loops.keys()]) pararLoop(id, 0.3);
  for (const set of vozes.values())
    for (const s of set) {
      try {
        s.stop();
      } catch {
        /* ok */
      }
    }
  vozes.clear();
}

/** Pré-carrega sons que vão tocar em seguida (ex.: ao abrir a lootbox). */
function preparar(ids: string[] = []) {
  if (!destravado || !ctx) return;
  void carregarManifest().then(() =>
    ids.forEach((i) => {
      if (manifest?.[i]) {
        void carregarBuffer(i);
        return;
      }
      // família inteira (ex.: "garganta_sussurro")
      Object.keys(manifest || {})
        .filter((k) => k.startsWith(i + "_") && /_\d+$/.test(k))
        .forEach((k) => void carregarBuffer(k));
    }),
  );
}

/** Quanto tempo (ms) desde o último som principal (resultado, combate, lootbox, spin...). */
function msDesdePrincipal(): number {
  return performance.now() - ultimoPrincipalMs;
}

function setVolume(grupo: GrupoPref, valor: number) {
  if (!(grupo in PADRAO) || grupo === ("mudo" as string)) return;
  garantirPrefs();
  prefs[grupo] = Math.min(1, Math.max(0, Number(valor) || 0));
  aplicarVolumes();
  salvarPrefs();
}
function setMudo(m: boolean) {
  garantirPrefs();
  prefs.mudo = !!m;
  aplicarVolumes();
  salvarPrefs();
  if (prefs.mudo) pararTudo();
}
function getPrefs(): PrefsSons {
  garantirPrefs();
  return { ...prefs };
}

/** AudioContext compartilhado (só depois do 1º toque) para síntese externa; acorda o contexto. */
function contexto(): AudioContext | null {
  if (!destravado || !ctx) return null;
  garantirPrefs();
  if (prefs.mudo) return null;
  usoExterno = Date.now();
  acordar();
  agendarSoneca();
  return ctx;
}
/** Nó de saída de um grupo de volume, para conectar síntese externa. */
function saida(grupo: GrupoVolume): GainNode | null {
  return grupos[grupo] ?? null;
}

/* ---------------- ligações automáticas ---------------- */
const temMouse = () => window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

/** Chame uma vez no cliente (SonsGlobais). Liga o destravamento, data-som, data-som-hover e a aba oculta. */
function iniciar() {
  if (iniciado || !noNavegador()) return;
  iniciado = true;
  garantirPrefs();
  const primeiro = () => destravar();
  (["pointerdown", "keydown", "touchstart"] as const).forEach((ev) =>
    window.addEventListener(ev, primeiro, { once: true, passive: true, capture: true }),
  );

  document.addEventListener(
    "click",
    (e) => {
      const el = (e.target as Element | null)?.closest?.("[data-som]") as HTMLElement | null;
      if (el && !(el as HTMLButtonElement).disabled && el.getAttribute("aria-disabled") !== "true" && el.dataset.som)
        tocar(el.dataset.som);
    },
    { passive: true },
  );

  document.addEventListener(
    "pointerover",
    (e) => {
      if (!temMouse()) return;
      const el = (e.target as Element | null)?.closest?.("[data-som-hover]") as HTMLElement | null;
      if (el && !el.contains(e.relatedTarget as Node | null) && el.dataset.somHover) tocar(el.dataset.somHover);
    },
    { passive: true },
  );

  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else if (haSomAtivo()) void ctx.resume().catch(() => {});
  });

  // sincroniza entre abas abertas
  window.addEventListener("storage", (e) => {
    if (e.key === CHAVE) {
      prefs = lerPrefs();
      aplicarVolumes();
      window.dispatchEvent(new CustomEvent("sw3:sons-prefs", { detail: { ...prefs } }));
    }
  });
}

export const Sons = {
  iniciar,
  tocar,
  loop,
  volumeLoop,
  pararLoop,
  pararTudo,
  preparar,
  setVolume,
  setMudo,
  getPrefs,
  destravar,
  contexto,
  saida,
  setModoGarganta,
  msDesdePrincipal,
};
export default Sons;
