/**
 * Música de fundo do site (trilhas em src/lib/musicas.ts).
 *
 * - Um único <audio> para o site todo, fora do React: trocar de página não reinicia a música.
 * - Continua tocando com a aba em segundo plano (o elemento <audio> não é suspenso pelo
 *   navegador; quem é suspenso é o AudioContext dos efeitos, por isso a música não passa por ele).
 * - Com várias abas do SW3 abertas, só UMA toca (trava `navigator.locks`); quando ela fecha,
 *   a próxima aba assume do ponto em que a música estava.
 * - Recarregar a página continua a música de onde parou (posição salva no navegador).
 * - Tenta tocar assim que o site abre. Se o navegador bloquear (regra de todos eles: som só
 *   depois de um gesto), começa no primeiro clique, toque ou tecla em qualquer lugar do site.
 *   Sem tela de "Entrar": o dono pediu para não aparecer (08/12/2026).
 * - Não toca dentro da Garganta (o abismo tem clima próprio): some com fade e volta de onde parou.
 * - Obedece ao Mudo e aos volumes Geral × Música de Ajustes → Sons.
 */
import { Sons } from "@/lib/sons";
import { TRILHAS, VOLUME_MAX_MUSICA } from "@/lib/musicas";

const CHAVE_POS = "sw3.musica.pos.v1";
/** "1" = o jogador pausou a música (Ajustes ou controles do sistema). Vale para todas as abas. */
const CHAVE_PAUSA = "sw3.musica.pausada";
const NOME_TRAVA = "sw3-musica";
/** Eventos que o navegador aceita como gesto para liberar áudio (touchstart/pointerdown não contam). */
const GESTOS = ["click", "keydown", "pointerup", "touchend"] as const;

type Posicao = { id: string; t: number };

let audio: HTMLAudioElement | null = null;
let iniciada = false;
let lider = false;
let indice = 0;
let pausaManual = false;
let falhasSeguidas = 0;
/** O navegador recusou tocar sem um gesto da pessoa (a TelaEntrada aparece). */
let bloqueada = false;
/** Dentro da Garganta: sem música. */
let silenciada = false;
let fade: ReturnType<typeof setInterval> | null = null;
const ouvintes = new Set<() => void>();

function marcarBloqueada(valor: boolean) {
  if (bloqueada === valor) return;
  bloqueada = valor;
  ouvintes.forEach((fn) => fn());
}

const trilha = () => TRILHAS[indice % TRILHAS.length];

function lerPosicao(): Posicao | null {
  try {
    const p = JSON.parse(window.localStorage.getItem(CHAVE_POS) || "null") as Posicao | null;
    return p && typeof p.id === "string" && Number.isFinite(p.t) ? p : null;
  } catch {
    return null;
  }
}

function salvarPosicao() {
  if (!audio || !lider || !TRILHAS.length) return;
  try {
    const pos: Posicao = { id: trilha().id, t: audio.currentTime || 0 };
    window.localStorage.setItem(CHAVE_POS, JSON.stringify(pos));
  } catch {
    /* aba anônima / navegador interno */
  }
}

function lerPausa(): boolean {
  try {
    return window.localStorage.getItem(CHAVE_PAUSA) === "1";
  } catch {
    return false;
  }
}

/** Pausa ou retoma a música em todas as abas; a escolha fica salva. */
function setPausada(pausar: boolean) {
  try {
    if (pausar) window.localStorage.setItem(CHAVE_PAUSA, "1");
    else window.localStorage.removeItem(CHAVE_PAUSA);
  } catch {
    /* aba anônima: vale só para esta aba */
  }
  pausaManual = pausar;
  sincronizar();
  window.dispatchEvent(new Event("sw3:musica"));
}

function estaPausada(): boolean {
  return typeof window !== "undefined" && (iniciada ? pausaManual : lerPausa());
}

function volumeAlvo(): number {
  const p = Sons.getPrefs();
  if (p.mudo) return 0;
  const v = p.geral * p.musica * VOLUME_MAX_MUSICA * (trilha().volume ?? 1);
  return Math.min(1, Math.max(0, v));
}

/**
 * A Cloudflare não atende pedidos parciais (Range) nos arquivos estáticos: tocando direto da URL,
 * o navegador não consegue pular para o meio (continuar de onde parou) e o loop pode baixar tudo de
 * novo. Por isso a faixa é baixada inteira uma vez (fica 1 ano no cache) e toca de uma cópia local.
 */
async function fonteLocal(arquivo: string): Promise<string> {
  try {
    const r = await fetch(arquivo, { cache: "force-cache" });
    if (!r.ok) throw new Error(String(r.status));
    return URL.createObjectURL(await r.blob());
  } catch {
    return arquivo; // sem a cópia local ainda toca, só não retoma do meio
  }
}

let geracao = 0;
let urlLocal: string | null = null;
let pronta = false;

function carregarTrilha(i: number, inicio = 0) {
  if (!audio) return;
  indice = ((i % TRILHAS.length) + TRILHAS.length) % TRILHAS.length;
  audio.loop = TRILHAS.length === 1;
  atualizarMediaSession();
  pronta = false;
  const minha = ++geracao;
  void fonteLocal(trilha().arquivo).then((src) => {
    if (!audio || minha !== geracao) {
      if (src.startsWith("blob:")) URL.revokeObjectURL(src);
      return;
    }
    if (urlLocal) URL.revokeObjectURL(urlLocal);
    urlLocal = src.startsWith("blob:") ? src : null;
    audio.src = src;
    pronta = true;
    if (inicio > 0) aplicarInicio(audio, inicio);
    sincronizar();
  });
}

function aplicarInicio(a: HTMLAudioElement, inicio: number) {
  a.addEventListener(
      "loadedmetadata",
      () => {
        try {
          if (Number.isFinite(a.duration) && inicio < a.duration - 1) a.currentTime = inicio;
        } catch {
          /* começa do início */
        }
      },
      { once: true },
    );
}

/** Liga/desliga e ajusta o volume conforme as preferências. Seguro de chamar a qualquer hora. */
function sincronizar() {
  if (!audio || !lider) return;
  if (!pronta) {
    pedirTrilhaSeForTocar(); // ligou a música / saiu da pausa: agora sim baixa
    return;
  }
  if (fade) {
    clearInterval(fade);
    fade = null;
  }
  const v = volumeAlvo();
  if (silenciada) {
    if (!audio.paused) apagarComFade(audio);
    return;
  }
  audio.volume = v; // no iPhone o volume é do aparelho (a propriedade é ignorada); Mudo funciona
  if (v === 0 || pausaManual) {
    marcarBloqueada(false); // nada a liberar: a TelaEntrada some
    if (!audio.paused) audio.pause();
    return;
  }
  if (audio.paused) {
    audio.play().then(
      () => marcarBloqueada(false),
      (e: unknown) => {
        if (silenciada) return;
        // bloqueado: a TelaEntrada pede o clique (e qualquer gesto tenta de novo)
        if ((e as { name?: string } | null)?.name === "NotAllowedError") marcarBloqueada(true);
      },
    );
  }
}

/** Baixa o volume em ~0,6 s e pausa (no iPhone, onde o volume é do aparelho, só pausa). */
function apagarComFade(a: HTMLAudioElement) {
  const passo = Math.max(0.02, a.volume / 12);
  fade = setInterval(() => {
    const novo = a.volume - passo;
    if (novo <= 0.01 || a.volume === 1) {
      if (fade) clearInterval(fade);
      fade = null;
      a.pause();
      salvarPosicao();
      return;
    }
    a.volume = novo;
  }, 50);
}

/** Entrar/sair da Garganta (SonsGlobais). */
function setSilenciada(valor: boolean) {
  if (silenciada === valor) return;
  silenciada = valor;
  if (valor) marcarBloqueada(false); // nada a liberar: a TelaEntrada não aparece no abismo
  sincronizar();
}

/**
 * Sem esperar a faixa baixar: o navegador já deixa tocar sem gesto? (Chrome libera para quem
 * visita muito o site ou deu "Som: permitir"; Safari e celulares quase nunca.)
 */
function autoplayBloqueado(): boolean {
  const nav = navigator as Navigator & {
    getAutoplayPolicy?: (tipo: "mediaelement") => string;
    userActivation?: { hasBeenActive: boolean };
  };
  if (nav.userActivation?.hasBeenActive) return false;
  try {
    if (nav.getAutoplayPolicy) return nav.getAutoplayPolicy("mediaelement") !== "allowed";
  } catch {
    /* segue para o teste abaixo */
  }
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return false;
    const teste = new Ctx();
    const suspenso = teste.state !== "running";
    void teste.close().catch(() => {});
    return suspenso;
  } catch {
    return false;
  }
}

/**
 * Chamado DENTRO de um gesto (clique, tecla). Se a faixa ainda está baixando, toca direto do
 * arquivo: o Safari só aceita o play() no próprio gesto, não depois do download terminar.
 */
function destravar() {
  if (!audio || !lider || pausaManual || silenciada || volumeAlvo() === 0) return;
  if (!pronta) {
    geracao += 1; // descarta o download em andamento
    trilhaPedida = true;
    audio.src = trilha().arquivo;
    pronta = true;
    const pos = lerPosicao();
    if (pos && pos.id === trilha().id && pos.t > 0) aplicarInicio(audio, pos.t);
  }
  sincronizar();
}

function atualizarMediaSession() {
  const ms = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
  if (!ms || typeof MediaMetadata === "undefined") return;
  try {
    ms.metadata = new MediaMetadata({ title: trilha().titulo, artist: "Loja SW3" });
  } catch {
    /* opcional */
  }
}

function ligarMediaSession() {
  const ms = navigator.mediaSession;
  if (!ms) return;
  try {
    // Pausar pelos controles do sistema (fone, tela de bloqueio) vale até dar play de novo;
    // sem isso, o próximo clique no site religaria a música sozinho.
    ms.setActionHandler("pause", () => setPausada(true));
    ms.setActionHandler("play", () => setPausada(false));
    if (TRILHAS.length > 1) {
      ms.setActionHandler("nexttrack", () => {
        carregarTrilha(indice + 1);
        sincronizar();
      });
    }
  } catch {
    /* navegador sem suporte a alguma ação */
  }
}

/**
 * A faixa (~8,5 MB) só é baixada quando vai tocar de verdade: música ligada, não pausada,
 * fora da Garganta e com o navegador liberando o som. Com o autoplay bloqueado (quase todo
 * celular), espera o primeiro toque: destravar() toca direto do arquivo nesse gesto.
 */
let trilhaPedida = false;
function pedirTrilhaSeForTocar() {
  if (trilhaPedida || pronta || !audio || !lider) return;
  if (volumeAlvo() === 0 || pausaManual || silenciada) return;
  if (!navigator.userActivation?.hasBeenActive && autoplayBloqueado()) return;
  trilhaPedida = true;
  const pos = lerPosicao();
  const i = pos ? TRILHAS.findIndex((t) => t.id === pos.id) : -1;
  carregarTrilha(i >= 0 ? i : 0, i >= 0 && pos ? pos.t : 0);
}

function virarLider() {
  if (lider || !audio) return;
  lider = true;
  indice = Math.max(0, TRILHAS.findIndex((t) => t.id === lerPosicao()?.id));
  atualizarMediaSession();
  pedirTrilhaSeForTocar();
  ligarMediaSession();
  // Mostra a TelaEntrada (o toque que libera o som) sem esperar o play() falhar.
  if (volumeAlvo() > 0 && !pausaManual && !silenciada && autoplayBloqueado()) marcarBloqueada(true);
  setInterval(() => {
    if (audio && !audio.paused) salvarPosicao();
  }, 3000);
  sincronizar();
}

/** Chame uma vez no cliente (SonsGlobais). */
function iniciar() {
  if (iniciada || typeof window === "undefined" || !TRILHAS.length) return;
  iniciada = true;
  audio = new Audio();
  audio.preload = "none";

  audio.addEventListener("ended", () => {
    // só acontece com 2+ trilhas (com uma, loop = true)
    carregarTrilha(indice + 1);
    sincronizar();
  });
  audio.addEventListener("playing", () => {
    falhasSeguidas = 0;
    marcarBloqueada(false);
  });
  audio.addEventListener("error", () => {
    // arquivo sumiu ou formato não suportado: pula para a próxima; desiste após uma volta inteira
    falhasSeguidas += 1;
    if (TRILHAS.length > 1 && falhasSeguidas < TRILHAS.length) {
      carregarTrilha(indice + 1);
      sincronizar();
    }
  });

  pausaManual = lerPausa();
  window.addEventListener("sw3:sons-prefs", sincronizar);
  window.addEventListener("storage", (e) => {
    if (e.key !== CHAVE_PAUSA) return;
    pausaManual = lerPausa();
    sincronizar();
    window.dispatchEvent(new Event("sw3:musica"));
  });
  GESTOS.forEach((ev) => window.addEventListener(ev, destravar, { capture: true, passive: true }));
  window.addEventListener("pagehide", salvarPosicao);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) salvarPosicao(); // celular pode matar a aba em segundo plano sem pagehide
  });

  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks?.request) {
    virarLider();
    return;
  }
  // A trava fica presa enquanto esta aba existir; as outras abas esperam na fila.
  void locks
    .request(NOME_TRAVA, () => {
      virarLider();
      return new Promise<void>(() => {});
    })
    .catch(() => virarLider());
}

/** Para a TelaEntrada (useSyncExternalStore). */
function assinar(fn: () => void) {
  ouvintes.add(fn);
  return () => {
    ouvintes.delete(fn);
  };
}

/** Fecha a TelaEntrada sem tocar. */
function dispensar() {
  marcarBloqueada(false);
}

export const Musica = {
  iniciar,
  setPausada,
  estaPausada,
  destravar,
  setSilenciada,
  dispensar,
  assinar,
  estaBloqueada: () => bloqueada,
};
