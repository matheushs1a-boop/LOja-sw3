"use client";

import "./garganta-global.css";
import { useEffect, useRef, useState } from "react";
import { emitirTickGarganta, lerAlvoFenda } from "@/lib/garganta-tick";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";
import {
  ABISMO_PREFS_EVENT,
  GARGANTA_ABISMO_CFG,
  ROSTO_EASTER_KEY,
  carregarPrefsAbismo,
  obterPrefsAbismoAtuais,
  ruidoSuave1D,
  type AbismoPrefs,
} from "@/lib/garganta-abismo-config";
import { gargantaAudio } from "@/lib/garganta-audio";
import { motorTentaculos } from "@/lib/garganta-tentaculos";
import { CriaturasGarganta } from "@/components/garganta/CriaturasGarganta";
import { avisarEntidadeGarganta } from "@/components/garganta/SombraEntidade";
import "./parede.css";
import { sortearFrasesDaVisita, trocarUmaFrase, type FraseNaParede } from "@/lib/garganta-frases";

interface PosOlho {
  id: string;
  top: string;
  left?: string;
  right?: string;
  escala: number;
  rot: number;
  nivelMin: 1 | 2 | 3;
}

const OLHOS_ESPALHADOS: PosOlho[] = [
  { id: "e1", top: "14%", left: "1.2%", escala: 1.05, rot: -8, nivelMin: 1 },
  { id: "e2", top: "22%", right: "1.4%", escala: 1.15, rot: 11, nivelMin: 1 },
  { id: "e3", top: "64%", left: "0.8%", escala: 0.92, rot: 7, nivelMin: 1 },
  { id: "e4", top: "74%", right: "1.1%", escala: 1.0, rot: -12, nivelMin: 1 },
  { id: "e5", top: "41%", left: "1.8%", escala: 0.78, rot: 16, nivelMin: 2 },
  { id: "e6", top: "47%", right: "2.1%", escala: 0.84, rot: -15, nivelMin: 2 },
  { id: "e7", top: "86%", left: "4.5%", escala: 0.72, rot: -5, nivelMin: 2 },
  { id: "e8", top: "11%", right: "9%", escala: 0.68, rot: 9, nivelMin: 3 },
  { id: "e9", top: "87%", right: "6%", escala: 0.88, rot: 14, nivelMin: 3 },
  { id: "e10", top: "30%", left: "5.5%", escala: 0.65, rot: -19, nivelMin: 3 },
];

const SUSSURROS = [
  "ESTÁ OLHANDO PARA VOCÊ",
  "NÃO PISQUE",
  "ATRÁS DE VOCÊ",
  "O ECO CHEGOU ANTES DA SUA VOZ",
  "ELES NÃO SAEM DA FENDA",
  "AS PAREDES APRENDERAM SEU NOME",
  "ALGO SORRIU NO ESCURO",
];

const SUSSURROS_CURSOR = [
  "mais perto",
  "você já pagou?",
  "não olhe pra trás",
  "fica",
  "não pisca",
  "ele está contando",
];

/** Quantas frases da parede aparecem por visita (sorteadas de src/lib/garganta-frases.ts). */
const QTD_FRASES_DESKTOP = 6;
const QTD_FRASES_MOBILE = 3;

const MQ_TOUCH = "(hover: none) and (pointer: coarse)";
const MQ_REDUCED = "(prefers-reduced-motion: reduce)";

interface DeviceOrientationEventComPermissao {
  requestPermission?: () => Promise<"granted" | "denied">;
}

function escutarMediaQuery(mq: MediaQueryList, onChange: () => void): () => void {
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }
  mq.addListener(onChange);
  return () => mq.removeListener(onChange);
}

/** Cria sprite offscreen cacheado 256×256 para o recorte suave da lanterna (criado 1 única vez). */
function criarSpriteLanterna(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const size = 256;
  const off = document.createElement("canvas");
  off.width = size;
  off.height = size;
  const ctx = off.getContext("2d");
  if (!ctx) return null;
  const meio = size / 2;
  const grad = ctx.createRadialGradient(meio, meio, 0, meio, meio, meio);
  grad.addColorStop(0, "rgba(0, 0, 0, 1)");
  grad.addColorStop(0.48, "rgba(0, 0, 0, 0.72)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return off;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Segredos escondidos revelados SOMENTE onde o feixe da lanterna passa por cima.
 * As frases escritas na parede são sorteadas a cada visita (ver garganta-frases.ts).
 */
const SEGREDOS_LANTERNA = [
  { id: "s6", tipo: "olho", txt: "", top: "26%", left: "78%", rot: 8 },
  { id: "s7", tipo: "olho", txt: "", top: "58%", left: "11%", rot: -12 },
  { id: "s8", tipo: "mao", txt: "", top: "82%", right: "11%", rot: -18 },
  { id: "s9", tipo: "rabisco", txt: "/// 666 ///", top: "44%", right: "10%", rot: -7 },
];

/** Zonas distintas para a Presença que observa (nunca no mesmo lugar duas vezes). */
const ZONAS_PRESENCA = [
  { top: "34%", left: "22%", scale: 1.05 },
  { top: "42%", left: "74%", scale: 1.15 },
  { top: "62%", left: "48%", scale: 1.25 },
  { top: "28%", left: "58%", scale: 0.96 },
  { top: "58%", left: "18%", scale: 1.1 },
  { top: "54%", left: "80%", scale: 1.02 },
];

const FAVICON_OLHO_ABERTO =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#050505"/><path d="M6 32 Q32 10 58 32 Q32 54 6 32 Z" fill="#ede9e0"/><circle cx="32" cy="32" r="10" fill="#050505"/><circle cx="29" cy="29" r="3" fill="#ffffff"/></svg>',
  );

const FAVICON_OLHO_FECHADO =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#050505"/><path d="M8 32 Q32 46 56 32" stroke="#ede9e0" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M18 39 L15 46 M32 41 L32 49 M46 39 L49 46" stroke="#ede9e0" stroke-width="2.5" stroke-linecap="round"/></svg>',
  );


interface FendaFundo {
  id: number;
  top: number;
  left: number;
  rot: number;
  escala: number;
}

interface SussurroCursor {
  id: number;
  texto: string;
  x: number;
  y: number;
}

/**
 * Motor unificado de atmosfera da Garganta (UM único loop requestAnimationFrame):
 * - Cursor "lanterninha fraca" + camada secreta + rosto easter egg clicável
 * - Olhos laterais + trava no ocioso + Presença no fundo (20s+)
 * - Fendas finas brancas aleatórias com tentáculos minúsculos
 * - Sussurros fugazes próximos à lanterna
 * - Easter egg de teclado ("abismo") + aba do navegador (title + favicon olho)
 * - Cards encolhendo sob a lanterna + Dōjutsu Sem Dono seguindo cursor e fechando sob luz
 * - Tentáculos ativos nos cards no mesmo rAF (pausa em document.hidden).
 */
export function GargantaHorrorLayer() {
  const pathname = usePathname();
  const { dentroDaGarganta, gargantaConfig, usuarioAtual } = useApp();

  const [frases, setFrases] = useState<(FraseNaParede & { saindo?: boolean })[]>([]);
  const [sussurroIdx, setSussurroIdx] = useState(0);
  const [olhosTravados, setOlhosTravados] = useState(false);
  const [abismoDesperto, setAbismoDesperto] = useState(false);
  const [presencaZonaIdx, setPresencaZonaIdx] = useState<number | null>(null);
  const [fendas, setFendas] = useState<FendaFundo[]>([]);
  const [sussurroCursor, setSussurroCursor] = useState<SussurroCursor | null>(null);
  const [rostoSumiu, setRostoSumiu] = useState(true);
  const [rostoSaindo, setRostoSaindo] = useState(false);
  const [isMobileTouch, setIsMobileTouch] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [precisaPermissaoIOS, setPrecisaPermissaoIOS] = useState(false);
  const [permissaoMovimento, setPermissaoMovimento] = useState<"pendente" | "ativo" | "negado">("pendente");

  const lanternaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const segredosLayerRef = useRef<HTMLDivElement | null>(null);
  const brasaRef = useRef<HTMLDivElement | null>(null);
  const olhosRefs = useRef<(HTMLDivElement | null)[]>([]);
  const olhosTravadosRef = useRef(false);
  useEffect(() => {
    olhosTravadosRef.current = olhosTravados;
  }, [olhosTravados]);
  const rostoBtnRef = useRef<HTMLButtonElement | null>(null);
  const ultimaPresencaIdxRef = useRef(-1);
  const prefsRef = useRef<AbismoPrefs>(obterPrefsAbismoAtuais());
  const blackoutAteRef = useRef(0);
  const curPosRef = useRef({ x: 0, y: 0 });
  const cacheInvalidoRef = useRef(true);
  const inclinacaoRef = useRef({ ativa: false, dx: 0, dy: 0, recalibrar: true });

  const ativo = dentroDaGarganta && !pathname?.startsWith("/admin");

  // Detecta toque e preferência de movimento reduzido via media query (sem user-agent)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mqTouch = window.matchMedia(MQ_TOUCH);
    const mqRed = window.matchMedia(MQ_REDUCED);
    const sincronizar = () => {
      setIsMobileTouch(mqTouch.matches);
      setReducedMotion(mqRed.matches);
      const ctor =
        typeof window.DeviceOrientationEvent !== "undefined"
          ? (window.DeviceOrientationEvent as unknown as DeviceOrientationEventComPermissao)
          : null;
      setPrecisaPermissaoIOS(Boolean(ctor && typeof ctor.requestPermission === "function"));
      cacheInvalidoRef.current = true;
    };
    const t = window.setTimeout(sincronizar, 0);
    const pararTouch = escutarMediaQuery(mqTouch, sincronizar);
    const pararRed = escutarMediaQuery(mqRed, sincronizar);
    return () => {
      window.clearTimeout(t);
      pararTouch();
      pararRed();
    };
  }, []);

  // Invalida cache de olhos/rosto quando mudam sem reiniciar a posição da lanterna
  useEffect(() => {
    cacheInvalidoRef.current = true;
  }, [gargantaConfig.intensidade, isMobileTouch, rostoSumiu]);

  const movimentoAutorizado =
    ativo &&
    isMobileTouch &&
    !reducedMotion &&
    (precisaPermissaoIOS ? permissaoMovimento === "ativo" : permissaoMovimento !== "negado");

  const mostrarBotaoMovimento =
    ativo &&
    isMobileTouch &&
    !reducedMotion &&
    precisaPermissaoIOS &&
    permissaoMovimento === "pendente";

  // Escuta inclinação do aparelho (DeviceOrientationEvent) quando autorizada e não reduzida
  useEffect(() => {
    const inc = inclinacaoRef.current;
    if (
      !movimentoAutorizado ||
      typeof window === "undefined" ||
      typeof window.DeviceOrientationEvent === "undefined"
    ) {
      inc.ativa = false;
      inc.dx = 0;
      inc.dy = 0;
      return;
    }

    let baseBeta: number | null = null;
    let baseGamma: number | null = null;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null || !Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) {
        return;
      }
      if (inc.recalibrar || baseBeta === null || baseGamma === null) {
        baseBeta = e.beta;
        baseGamma = e.gamma;
        inc.recalibrar = false;
      }
      const dGamma = clamp(e.gamma - baseGamma, -35, 35);
      const dBeta = clamp(e.beta - baseBeta, -30, 30);
      inc.ativa = true;
      inc.dx = (dGamma / 35) * (window.innerWidth * 0.28);
      inc.dy = (dBeta / 30) * (window.innerHeight * 0.22);
    };

    window.addEventListener("deviceorientation", onOrientation, { passive: true });
    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      inc.ativa = false;
      inc.dx = 0;
      inc.dy = 0;
    };
  }, [movimentoAutorizado]);

  const ativarMovimentoIOS = async () => {
    if (typeof window === "undefined" || typeof window.DeviceOrientationEvent === "undefined") {
      setPermissaoMovimento("negado");
      return;
    }
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventComPermissao;
    if (typeof ctor.requestPermission !== "function") {
      setPermissaoMovimento("ativo");
      return;
    }
    try {
      const res = await ctor.requestPermission();
      inclinacaoRef.current.recalibrar = true;
      setPermissaoMovimento(res === "granted" ? "ativo" : "negado");
    } catch {
      setPermissaoMovimento("negado");
    }
  };

  // Carrega preferências por usuário e escuta atualizações em tempo real do painel da staff
  useEffect(() => {
    const iniciais = carregarPrefsAbismo(usuarioAtual?.usuario);
    prefsRef.current = iniciais;
    gargantaAudio.definirVolumeMaster(iniciais.volumeSom);

    const onPrefs = (e: Event) => {
      const detail = (e as CustomEvent<AbismoPrefs>).detail;
      if (!detail) return;
      prefsRef.current = detail;
      gargantaAudio.definirVolumeMaster(detail.volumeSom);
    };
    window.addEventListener(ABISMO_PREFS_EVENT, onPrefs);
    return () => window.removeEventListener(ABISMO_PREFS_EVENT, onPrefs);
  }, [usuarioAtual?.usuario]);

  // Verifica se o rosto escondido na lanterna já foi descoberto (localStorage)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      setRostoSumiu(window.localStorage.getItem(ROSTO_EASTER_KEY) === "1");
    } catch {
      setRostoSumiu(false);
    }
  }, []);

  // Frases da parede: novas a cada visita; no mobile, metade das frases.
  useEffect(() => {
    if (!ativo) {
      setFrases([]);
      return;
    }
    const qtdFrases = isMobileTouch ? QTD_FRASES_MOBILE : QTD_FRASES_DESKTOP;
    // Sorteio só no navegador (localStorage), depois da montagem.
    const t0 = setTimeout(() => setFrases(sortearFrasesDaVisita(qtdFrases)), 0);
    const reduced = window.matchMedia(MQ_REDUCED).matches;
    if (reduced) return () => clearTimeout(t0);
    let troca: ReturnType<typeof setTimeout> | null = null;
    let limpa: ReturnType<typeof setTimeout> | null = null;
    const fatorEspera = isMobileTouch ? 1.6 : 1;
    const agendar = () => {
      troca = setTimeout(() => {
        if (!document.hidden) {
          setFrases((atuais) => {
            const vivas = atuais.filter((f) => !f.saindo);
            const novas = trocarUmaFrase(vivas);
            const saiu = vivas.find((f) => !novas.includes(f));
            return saiu ? [...novas, { ...saiu, saindo: true }] : novas;
          });
          limpa = setTimeout(() => setFrases((atuais) => atuais.filter((f) => !f.saindo)), 2200);
          gargantaAudio.fraseNova(); // frase nova surgindo: sussurra em ~50% das vezes
        }
        agendar();
      }, (14000 + Math.random() * 12000) * fatorEspera);
    };
    agendar();
    return () => {
      clearTimeout(t0);
      if (troca) clearTimeout(troca);
      if (limpa) clearTimeout(limpa);
    };
  }, [ativo, isMobileTouch]);

  // Aba do navegador: muda title ("não volte" / "ele te viu") e favicon (olho aberto/fechado)
  useEffect(() => {
    if (!ativo || typeof document === "undefined") return;
    const tituloOriginal = document.title;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    let criouLink = false;
    const hrefOriginal = link?.getAttribute("href") ?? "";
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
      criouLink = true;
    }
    link.href = FAVICON_OLHO_ABERTO;
    const titulosFora = ["não volte", "ele te viu"];
    let idx = 0;

    const onVis = () => {
      if (!link) return;
      if (document.hidden) {
        document.title = titulosFora[idx % titulosFora.length];
        idx += 1;
        link.href = FAVICON_OLHO_FECHADO;
      } else {
        document.title = tituloOriginal;
        link.href = FAVICON_OLHO_ABERTO;
      }
    };

    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      document.title = tituloOriginal;
      if (criouLink && link) {
        link.remove();
      } else if (link && hrefOriginal) {
        link.setAttribute("href", hrefOriginal);
      }
    };
  }, [ativo]);

  // Easter egg de teclado: digitar "abismo" em qualquer lugar fora de inputs
  useEffect(() => {
    if (!ativo) return;
    const palavra = GARGANTA_ABISMO_CFG.extras.palavraSecreta;
    let buffer = "";
    let despertoTimer: ReturnType<typeof setTimeout> | null = null;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key.length !== 1) return;
      buffer = (buffer + e.key.toLowerCase()).slice(-palavra.length);
      if (buffer === palavra) {
        buffer = "";
        setAbismoDesperto(true);
        blackoutAteRef.current = performance.now() + 2000;
        gargantaAudio.tocarEstalador({ agressivo: true, volume: 0.72 });
        avisarEntidadeGarganta({
          expressao: "arregalado",
          fala: "você pronunciou o nome do abismo... olhe o que emergiu na prateleira.",
          duracaoMs: 5200,
        });
        window.dispatchEvent(new CustomEvent("sw3-abismo-segredo-desbloqueado"));
        if (despertoTimer) clearTimeout(despertoTimer);
        despertoTimer = setTimeout(() => setAbismoDesperto(false), 2600);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (despertoTimer) clearTimeout(despertoTimer);
    };
  }, [ativo]);

  // Fendas finas brancas aleatórias no fundo (metade da frequência/quantidade no mobile)
  useEffect(() => {
    if (!ativo) {
      setFendas([]);
      return;
    }
    const reduced = window.matchMedia(MQ_REDUCED).matches;
    if (reduced) return;

    let spawnTimer: ReturnType<typeof setTimeout> | null = null;
    const removeTimers: ReturnType<typeof setTimeout>[] = [];
    let seq = 1;
    const fatorMobile = isMobileTouch ? 2 : 1;

    const agendar = () => {
      const wait = (5500 + Math.random() * 8500) * fatorMobile;
      spawnTimer = setTimeout(() => {
        if (!document.hidden) {
          const id = seq++;
          const nova: FendaFundo = {
            id,
            top: 14 + Math.random() * 70,
            left: 8 + Math.random() * 82,
            rot: (Math.random() - 0.5) * 64,
            escala: 0.78 + Math.random() * 0.5,
          };
          setFendas((prev) => (isMobileTouch ? [nova] : [...prev.slice(-2), nova]));
          const rt = setTimeout(() => {
            setFendas((prev) => prev.filter((f) => f.id !== id));
          }, 4200 + Math.random() * 2400);
          removeTimers.push(rt);
        }
        agendar();
      }, wait);
    };

    agendar();
    return () => {
      if (spawnTimer) clearTimeout(spawnTimer);
      removeTimers.forEach(clearTimeout);
    };
  }, [ativo, isMobileTouch]);

  // Sussurros fugazes próximos à lanterna (metade da frequência no mobile)
  useEffect(() => {
    if (!ativo) {
      setSussurroCursor(null);
      return;
    }
    const reduced = window.matchMedia(MQ_REDUCED).matches;
    if (reduced) return;

    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;
    let seq = 1;
    const fatorMobile = isMobileTouch ? 2 : 1;

    const agendar = () => {
      const wait = (5200 + Math.random() * 7200) * fatorMobile;
      t1 = setTimeout(() => {
        if (!document.hidden) {
          const pos = curPosRef.current;
          const ox = (Math.random() < 0.5 ? -1 : 1) * (46 + Math.random() * 52);
          const oy = (Math.random() - 0.5) * 76;
          const x = Math.max(24, Math.min(window.innerWidth - 150, pos.x + ox));
          const y = Math.max(48, Math.min(window.innerHeight - 40, pos.y + oy));
          setSussurroCursor({
            id: seq++,
            texto: SUSSURROS_CURSOR[Math.floor(Math.random() * SUSSURROS_CURSOR.length)],
            x,
            y,
          });
          t2 = setTimeout(() => setSussurroCursor(null), 2300);
        }
        agendar();
      }, wait);
    };

    agendar();
    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [ativo, isMobileTouch]);

  // LOOP ÚNICO requestAnimationFrame (lanterna em canvas cacheado + máscara via CSS vars + olhos + cards + tentáculos)
  useEffect(() => {
    if (!ativo) {
      motorTentaculos.limparTudo();
      setOlhosTravados(false);
      setPresencaZonaIdx(null);
      return;
    }

    const cfgL = GARGANTA_ABISMO_CFG.lanterna;
    const mqTouch = window.matchMedia(MQ_TOUCH);
    const mqReduced = window.matchMedia(MQ_REDUCED);
    let isTouchPrimary = mqTouch.matches;
    let reduced = mqReduced.matches;

    const canvas = lanternaCanvasRef.current;
    const ctx = canvas?.getContext("2d") ?? null;
    const spriteLanterna = criarSpriteLanterna();

    // Geometria cacheada (recalculada SOMENTE em resize / orientationchange / visualViewport)
    let containerLeft = 0;
    let containerTop = 0;
    let viewW = window.innerWidth || 1;
    let viewH = window.innerHeight || 1;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let scrollXCache = window.scrollX;
    let scrollYCache = window.scrollY;
    let scrollDirty = true;

    const medirContainer = () => {
      const rect = canvas?.getBoundingClientRect();
      containerLeft = rect ? rect.left : 0;
      containerTop = rect ? rect.top : 0;
      const w = rect && rect.width > 0 ? rect.width : window.innerWidth || 1;
      const h = rect && rect.height > 0 ? rect.height : window.innerHeight || 1;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = w;
      viewH = h;
      if (canvas) {
        const bw = Math.max(1, Math.round(w * dpr));
        const bh = Math.max(1, Math.round(h * dpr));
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
        }
      }
    };

    medirContainer();

    // Posição inicial: centro exato no mobile (nunca 0,0 nem fora da tela)
    let alvoX = viewW * 0.5;
    let alvoY = isTouchPrimary ? viewH * 0.5 : viewH * 0.36;
    let curX = alvoX;
    let curY = alvoY;
    let repousoX = alvoX;
    let repousoY = alvoY;
    let mouseRealX = alvoX;
    let mouseRealY = alvoY;
    let interativoHover = false;
    let ultimoHoverTarget: EventTarget | null = null;
    curPosRef.current = { x: curX, y: curY };

    // Estado de toque (Pointer Events puros)
    let activePointerId: number | null = null;
    let tocando = false;
    let ultimoToqueMs = performance.now();
    let ultimoMovimentoMs = performance.now();
    let olhosTravadosLocal = false;
    let presencaAtivaLocal = false;

    // Caches de elementos DOM (zero querySelector / getBoundingClientRect no rAF)
    interface OlhoCache {
      pupila: SVGGElement;
      cx: number;
      cy: number;
      tx: number;
      ty: number;
    }
    interface CardCache {
      card: HTMLElement;
      docLeft: number;
      docTop: number;
      w: number;
      h: number;
      dojutsu: boolean;
      pupila: SVGGElement | null;
      sobLuz: boolean;
      perto: number;
      px: string;
      py: string;
      dojTx: number;
      dojTy: number;
    }

    let olhosCache: OlhoCache[] = [];
    let rostoCentro: { cx: number; cy: number; iluminado: boolean | null } | null = null;
    let entOlhosEl: HTMLElement | null = null;
    let entLastTx = Number.NaN;
    let entLastTy = Number.NaN;
    let cardsCache: CardCache[] = [];

    const reconstruirCacheFixos = () => {
      const novosOlhos: OlhoCache[] = [];
      for (let i = 0; i < olhosRefs.current.length; i++) {
        const el = olhosRefs.current[i];
        if (!el || !el.isConnected) continue;
        const pupila = el.querySelector<SVGGElement>(".gg-pupila");
        if (!pupila) continue;
        const r = el.getBoundingClientRect();
        novosOlhos.push({
          pupila,
          cx: r.left - containerLeft + r.width / 2,
          cy: r.top - containerTop + r.height / 2,
          tx: Number.NaN,
          ty: Number.NaN,
        });
      }
      olhosCache = novosOlhos;

      const rostoBtn = rostoBtnRef.current;
      if (rostoBtn && rostoBtn.isConnected) {
        const rr = rostoBtn.getBoundingClientRect();
        rostoCentro = {
          cx: rr.left - containerLeft + rr.width / 2,
          cy: rr.top - containerTop + rr.height / 2,
          iluminado: null,
        };
      } else {
        rostoCentro = null;
      }

      entOlhosEl = document.getElementById("ggEntOlhosReact");
      cacheInvalidoRef.current = false;
    };

    const reconstruirCacheCards = () => {
      const sx = window.scrollX;
      const sy = window.scrollY;
      scrollXCache = sx;
      scrollYCache = sy;
      const els = document.querySelectorAll<HTMLElement>(".gg-loja .gg-card");
      const lista: CardCache[] = [];
      els.forEach((card) => {
        const r = card.getBoundingClientRect();
        const dojutsu = card.dataset.ggDojutsu === "1";
        lista.push({
          card,
          docLeft: r.left + sx,
          docTop: r.top + sy,
          w: r.width,
          h: r.height,
          dojutsu,
          pupila: dojutsu ? card.querySelector<SVGGElement>(".gg-dojutsu-pupila") : null,
          sobLuz: card.classList.contains("gg-sob-luz"),
          perto: -1,
          px: "",
          py: "",
          dojTx: Number.NaN,
          dojTy: Number.NaN,
        });
      });
      cardsCache = lista;
      scrollDirty = true;
    };

    // Estado anterior de pintura para evitar redesenho / escrita DOM redundante
    const ultimoCanvas = {
      x: Number.NaN,
      y: Number.NaN,
      r: Number.NaN,
      centroOp: Number.NaN,
      foraOp: Number.NaN,
      w: 0,
      h: 0,
      dpr: 0,
    };
    const ultimoSegredo = { x: Number.NaN, y: Number.NaN, r: Number.NaN, op: Number.NaN };
    const ultimaBrasa = { x: Number.NaN, y: Number.NaN, hover: false, falha: false };
    let ultimoCardCurX = Number.NaN;
    let ultimoCardCurY = Number.NaN;
    let ultimoCardBlackout = false;

    const recalcularGeometria = () => {
      const oldW = Math.max(1, viewW);
      const oldH = Math.max(1, viewH);
      const fracCurX = curX / oldW;
      const fracCurY = curY / oldH;
      const fracAlvoX = alvoX / oldW;
      const fracAlvoY = alvoY / oldH;
      const fracRepX = repousoX / oldW;
      const fracRepY = repousoY / oldH;

      medirContainer();

      // Mantém a luz na posição proporcional correta ao girar a tela / redimensionar
      curX = clamp(fracCurX * viewW, 0, viewW);
      curY = clamp(fracCurY * viewH, 0, viewH);
      alvoX = clamp(fracAlvoX * viewW, 0, viewW);
      alvoY = clamp(fracAlvoY * viewH, 0, viewH);
      repousoX = clamp(fracRepX * viewW, 0, viewW);
      repousoY = clamp(fracRepY * viewH, 0, viewH);
      curPosRef.current.x = curX;
      curPosRef.current.y = curY;

      // Força redesenho no próximo frame e atualiza caches
      ultimoCanvas.w = 0;
      inclinacaoRef.current.recalibrar = true;
      reconstruirCacheFixos();
      reconstruirCacheCards();
    };

    reconstruirCacheFixos();
    reconstruirCacheCards();

    // Observa mudanças na grade de cards (ex: item secreto/admin) com debounce leve
    let cardsTimer: ReturnType<typeof setTimeout> | null = null;
    const agendarCacheCards = () => {
      if (cardsTimer) clearTimeout(cardsTimer);
      cardsTimer = setTimeout(() => {
        cardsTimer = null;
        reconstruirCacheCards();
      }, 140);
    };
    const lojaEl = document.querySelector(".gg-loja");
    const observer =
      lojaEl && typeof MutationObserver !== "undefined"
        ? new MutationObserver(agendarCacheCards)
        : null;
    if (observer && lojaEl) {
      observer.observe(lojaEl, { childList: true, subtree: true });
    }

    // Falha rápida da lanterna (80–200ms)
    let falhaAteMs = 0;
    let proximaFalhaMs =
      performance.now() +
      cfgL.falhaIntervaloMinMs +
      Math.random() * (cfgL.falhaIntervaloMaxMs - cfgL.falhaIntervaloMinMs);

    // Dōjutsu Sem Dono: tempo sob a luz até piscar e fechar
    let dojutsuLuzMs = 0;
    let dojutsuFechadoAte = 0;
    let ultimoFrameMs = performance.now();

    const registrarAtividade = (agora: number) => {
      ultimoMovimentoMs = agora;
      if (olhosTravadosLocal) {
        olhosTravadosLocal = false;
        setOlhosTravados(false);
      }
      if (presencaAtivaLocal) {
        presencaAtivaLocal = false;
        setPresencaZonaIdx(null);
      }
    };

    // Handlers leves: só guardam posição alvo (zero layout/query/setState pesado no pointermove)
    const onPointerDown = (e: PointerEvent) => {
      const agora = performance.now();
      const lx = clamp(e.clientX - containerLeft, 0, viewW);
      if (e.pointerType === "touch") {
        if (activePointerId !== null && e.pointerId !== activePointerId) return;
        const ly = clamp(e.clientY - containerTop - cfgL.deslocamentoToqueY, 0, viewH);
        activePointerId = e.pointerId;
        tocando = true;
        ultimoToqueMs = agora;
        alvoX = lx;
        alvoY = ly;
        repousoX = lx;
        repousoY = ly;
        mouseRealX = lx;
        mouseRealY = ly;
        ultimoMovimentoMs = agora;
        return;
      }
      const ly = clamp(e.clientY - containerTop, 0, viewH);
      alvoX = lx;
      alvoY = ly;
      mouseRealX = lx;
      mouseRealY = ly;
      ultimoMovimentoMs = agora;
    };

    const onPointerMove = (e: PointerEvent) => {
      const lx = clamp(e.clientX - containerLeft, 0, viewW);
      if (e.pointerType === "touch") {
        if (activePointerId !== null && e.pointerId !== activePointerId) return;
        const ly = clamp(e.clientY - containerTop - cfgL.deslocamentoToqueY, 0, viewH);
        const agora = performance.now();
        tocando = true;
        ultimoToqueMs = agora;
        ultimoMovimentoMs = agora;
        alvoX = lx;
        alvoY = ly;
        repousoX = lx;
        repousoY = ly;
        mouseRealX = lx;
        mouseRealY = ly;
        return;
      }
      const ly = clamp(e.clientY - containerTop, 0, viewH);
      const dx = lx - mouseRealX;
      const dy = ly - mouseRealY;
      mouseRealX = lx;
      mouseRealY = ly;
      alvoX = lx;
      alvoY = ly;
      if (dx * dx + dy * dy >= 16) {
        ultimoMovimentoMs = performance.now();
      }
    };

    const onPointerUpOuCancel = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      activePointerId = null;
      tocando = false;
      ultimoToqueMs = performance.now();
      repousoX = alvoX;
      repousoY = alvoY;
      inclinacaoRef.current.recalibrar = true;
    };

    const onPointerOver = (e: PointerEvent) => {
      if (isTouchPrimary || e.pointerType === "touch") return;
      if (e.target === ultimoHoverTarget) return;
      ultimoHoverTarget = e.target;
      const target = e.target as HTMLElement | null;
      interativoHover = Boolean(
        target?.closest?.("a, button, input, select, textarea, .gg-card, [role='button']"),
      );
    };

    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || typeof el.getBoundingClientRect !== "function") return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const fx = clamp(r.left - containerLeft + r.width / 2, 0, viewW);
      const fy = clamp(r.top - containerTop + r.height / 2, 0, viewH);
      alvoX = fx;
      alvoY = fy;
      repousoX = fx;
      repousoY = fy;
      ultimoMovimentoMs = performance.now();
    };

    const onScroll = () => {
      scrollXCache = window.scrollX;
      scrollYCache = window.scrollY;
      scrollDirty = true;
      ultimoMovimentoMs = performance.now();
    };

    const onMediaChange = () => {
      const eraTouch = isTouchPrimary;
      isTouchPrimary = mqTouch.matches;
      reduced = mqReduced.matches;
      if (isTouchPrimary && !eraTouch) {
        alvoX = viewW * 0.5;
        alvoY = viewH * 0.5;
        repousoX = alvoX;
        repousoY = alvoY;
      }
      ultimoCanvas.w = 0;
    };

    const pararMqTouch = escutarMediaQuery(mqTouch, onMediaChange);
    const pararMqReduced = escutarMediaQuery(mqReduced, onMediaChange);

    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUpOuCancel, { passive: true });
    window.addEventListener("pointercancel", onPointerUpOuCancel, { passive: true });
    window.addEventListener("pointerover", onPointerOver, { passive: true });
    window.addEventListener("focusin", onFocusIn, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", recalcularGeometria, { passive: true });
    window.addEventListener("orientationchange", recalcularGeometria, { passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener("resize", recalcularGeometria, { passive: true });

    let rafId = 0;

    const frame = (agoraMs: number) => {
      rafId = 0;
      if (document.hidden) return;

      if (cacheInvalidoRef.current) {
        reconstruirCacheFixos();
      }

      const dt = Math.min(60, Math.max(4, agoraMs - ultimoFrameMs));
      ultimoFrameMs = agoraMs;

      const tSeg = agoraMs / 1000;
      const prefs = prefsRef.current;

      // Controle de ociosidade por timestamp (zero clearTimeout/setState no pointermove)
      const ociosoMs = agoraMs - ultimoMovimentoMs;
      if (ociosoMs < GARGANTA_ABISMO_CFG.olhos.idleFocoMs) {
        if (olhosTravadosLocal || presencaAtivaLocal) {
          registrarAtividade(ultimoMovimentoMs);
        }
      } else {
        if (!olhosTravadosLocal) {
          olhosTravadosLocal = true;
          setOlhosTravados(true);
        }
        if (
          !presencaAtivaLocal &&
          !reduced &&
          prefs.sustos &&
          prefs.sustoSilhueta &&
          ociosoMs >= GARGANTA_ABISMO_CFG.extras.presencaIdleMs
        ) {
          presencaAtivaLocal = true;
          let idx = Math.floor(Math.random() * ZONAS_PRESENCA.length);
          if (idx === ultimaPresencaIdxRef.current) {
            idx =
              (idx + 1 + Math.floor(Math.random() * (ZONAS_PRESENCA.length - 1))) %
              ZONAS_PRESENCA.length;
          }
          ultimaPresencaIdxRef.current = idx;
          setPresencaZonaIdx(idx);
          gargantaAudio.criaturaRespirar();
        }
      }

      // Comportamento no celular: fica onde parou e após 2.5s respira/flutua devagar (ou segue inclinação)
      let fatorLuz = 1;
      let fatorRaioResp = 1;
      if (isTouchPrimary && !tocando) {
        const semToqueMs = agoraMs - ultimoToqueMs;
        const inc = inclinacaoRef.current;
        const tiltX = !reduced && inc.ativa ? inc.dx : 0;
        const tiltY = !reduced && inc.ativa ? inc.dy : 0;

        if (!reduced && semToqueMs >= cfgL.ociosoRespiracaoMs) {
          const idlePosMs = semToqueMs - cfgL.ociosoRespiracaoMs;
          const rampa = Math.min(1, idlePosMs / 1400);
          const ondaResp = Math.sin(idlePosMs * 0.0022);
          fatorRaioResp = 1 + ondaResp * 0.075 * rampa;
          fatorLuz = 0.94 + ondaResp * 0.06 * rampa;

          const ampX = Math.min(viewW * 0.12, 46) * rampa;
          const ampY = Math.min(viewH * 0.09, 36) * rampa;
          const driftX = Math.sin(idlePosMs * 0.00055) * ampX;
          const driftY = Math.cos(idlePosMs * 0.00043) * ampY;

          alvoX = clamp(repousoX + tiltX + driftX, 24, viewW - 24);
          alvoY = clamp(repousoY + tiltY + driftY, 24, viewH - 24);
        } else {
          alvoX = clamp(repousoX + tiltX, 0, viewW);
          alvoY = clamp(repousoY + tiltY, 0, viewH);
        }
      }

      // Lerp responsivo independente de taxa de atualização (60/120/144Hz); fator 1 em reduced-motion
      const lerpBase = reduced ? 1 : isTouchPrimary ? (tocando ? cfgL.lerpToque : 0.18) : cfgL.lerp;
      const fatorLerp = lerpBase >= 1 ? 1 : 1 - Math.pow(1 - lerpBase, dt / 16.667);
      curX += (alvoX - curX) * fatorLerp;
      curY += (alvoY - curY) * fatorLerp;
      if (Math.abs(alvoX - curX) < 0.08) curX = alvoX;
      if (Math.abs(alvoY - curY) < 0.08) curY = alvoY;
      curPosRef.current.x = curX;
      curPosRef.current.y = curY;

      // Raio proporcional no mobile (min(vw, vh) * 0.35), mantendo ajuste staff no desktop e mobile
      const escalaStaff = prefs.raioLanterna / cfgL.raioBase;
      const menorLado = Math.min(viewW, viewH);
      const raioBaseDyn = isTouchPrimary
        ? clamp(menorLado * cfgL.fatorRaioMobile * escalaStaff, 96, menorLado * 0.48)
        : prefs.raioLanterna;

      let raioAtual = raioBaseDyn * fatorRaioResp;
      const emBlackoutAbismo = agoraMs < blackoutAteRef.current;

      if (emBlackoutAbismo) {
        fatorLuz = 0.02;
        raioAtual = 40;
      } else if (!reduced) {
        const n1 = ruidoSuave1D(tSeg * 6.5);
        const n2 = ruidoSuave1D(tSeg * 19.3 + 41.7) * 0.45;
        const flicker = (n1 + n2) * cfgL.flickerForca * Math.max(0.35, prefs.freqGlitch);
        const raioAlvo = raioAtual + flicker * (isTouchPrimary ? 44 : 80);
        raioAtual = clamp(raioAlvo, raioBaseDyn * 0.78, raioBaseDyn * 1.18);
        fatorLuz *= Math.max(0.68, 1 + flicker * (isTouchPrimary ? 0.28 : 0.42));

        if (agoraMs >= proximaFalhaMs) {
          const durFalha =
            cfgL.falhaMinMs + Math.random() * (cfgL.falhaMaxMs - cfgL.falhaMinMs);
          falhaAteMs = agoraMs + durFalha;
          proximaFalhaMs =
            agoraMs +
            cfgL.falhaIntervaloMinMs +
            Math.random() * (cfgL.falhaIntervaloMaxMs - cfgL.falhaIntervaloMinMs);
        }
        if (agoraMs < falhaAteMs) {
          fatorLuz *= 0.24;
          raioAtual *= 0.68;
        }
      }

      // 1) Atualiza canvas da lanterna (gradiente pré-cacheado, redesenha só quando muda)
      if (ctx && spriteLanterna) {
        const centroOp = emBlackoutAbismo
          ? 0.99
          : clamp(1 - 0.88 * fatorLuz, 0.08, 0.88);
        const foraOp = emBlackoutAbismo ? 0.99 : prefs.escuridao;
        const mudouCanvas =
          Math.abs(curX - ultimoCanvas.x) >= 0.25 ||
          Math.abs(curY - ultimoCanvas.y) >= 0.25 ||
          Math.abs(raioAtual - ultimoCanvas.r) >= 0.4 ||
          Math.abs(centroOp - ultimoCanvas.centroOp) >= 0.004 ||
          Math.abs(foraOp - ultimoCanvas.foraOp) >= 0.004 ||
          viewW !== ultimoCanvas.w ||
          viewH !== ultimoCanvas.h ||
          dpr !== ultimoCanvas.dpr;

        if (mudouCanvas) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
          ctx.clearRect(0, 0, viewW, viewH);
          ctx.fillStyle = `rgba(0, 0, 0, ${foraOp.toFixed(3)})`;
          ctx.fillRect(0, 0, viewW, viewH);

          const cutAlpha = clamp((foraOp - centroOp) / Math.max(0.01, foraOp), 0, 1);
          if (cutAlpha > 0.005 && raioAtual > 1) {
            ctx.globalCompositeOperation = "destination-out";
            ctx.globalAlpha = cutAlpha;
            ctx.drawImage(
              spriteLanterna,
              curX - raioAtual,
              curY - raioAtual,
              raioAtual * 2,
              raioAtual * 2,
            );
          }

          ultimoCanvas.x = curX;
          ultimoCanvas.y = curY;
          ultimoCanvas.r = raioAtual;
          ultimoCanvas.centroOp = centroOp;
          ultimoCanvas.foraOp = foraOp;
          ultimoCanvas.w = viewW;
          ultimoCanvas.h = viewH;
          ultimoCanvas.dpr = dpr;
        }
      }

      // 2) Atualiza máscara da camada secreta só por variáveis CSS (sem reconstruir string radial-gradient)
      const seg = segredosLayerRef.current;
      if (seg) {
        const segOp = Math.min(0.92, fatorLuz);
        const segR = Math.round(raioAtual * 0.96);
        if (Math.abs(segOp - ultimoSegredo.op) >= 0.015) {
          seg.style.opacity = segOp.toFixed(2);
          ultimoSegredo.op = segOp;
        }
        if (Math.abs(curX - ultimoSegredo.x) >= 0.4) {
          seg.style.setProperty("--gg-lx", `${curX.toFixed(1)}px`);
          ultimoSegredo.x = curX;
        }
        if (Math.abs(curY - ultimoSegredo.y) >= 0.4) {
          seg.style.setProperty("--gg-ly", `${curY.toFixed(1)}px`);
          ultimoSegredo.y = curY;
        }
        if (Math.abs(segR - ultimoSegredo.r) >= 1) {
          seg.style.setProperty("--gg-lr", `${segR}px`);
          ultimoSegredo.r = segR;
        }
      }

      // 2b) Libera clique no rosto escondido SOMENTE quando a lanterna ilumina ele (posição cacheada)
      const rostoBtn = rostoBtnRef.current;
      if (rostoBtn && rostoCentro) {
        const distR = Math.hypot(curX - rostoCentro.cx, curY - rostoCentro.cy);
        const iluminado = !emBlackoutAbismo && distR < raioAtual * 0.95;
        if (rostoCentro.iluminado !== iluminado) {
          rostoCentro.iluminado = iluminado;
          rostoBtn.style.pointerEvents = iluminado ? "auto" : "none";
          rostoBtn.style.opacity = iluminado ? "0.88" : "0";
        }
      }

      // 3) Pontinho/brasa discreto do cursor (desktop apenas; usa apenas transform/class)
      const brasa = brasaRef.current;
      if (brasa && !isTouchPrimary) {
        const emFalha = agoraMs < falhaAteMs || emBlackoutAbismo;
        if (
          Math.abs(mouseRealX - ultimaBrasa.x) >= 0.25 ||
          Math.abs(mouseRealY - ultimaBrasa.y) >= 0.25 ||
          interativoHover !== ultimaBrasa.hover
        ) {
          brasa.style.transform = `translate3d(${mouseRealX.toFixed(1)}px, ${mouseRealY.toFixed(1)}px, 0) scale(${interativoHover ? 1.9 : 1})`;
          ultimaBrasa.x = mouseRealX;
          ultimaBrasa.y = mouseRealY;
          if (interativoHover !== ultimaBrasa.hover) {
            brasa.classList.toggle("is-hover", interativoHover);
            ultimaBrasa.hover = interativoHover;
          }
        }
        if (emFalha !== ultimaBrasa.falha) {
          brasa.classList.toggle("is-falha", emFalha);
          ultimaBrasa.falha = emFalha;
        }
      }

      // 4) Rastreamento dos olhos laterais (geometria e refs cacheadas; zero getBoundingClientRect)
      for (let i = 0; i < olhosCache.length; i++) {
        const o = olhosCache[i];
        const dx = curX - o.cx;
        const dy = curY - o.cy;
        const ang = Math.atan2(dy, dx);
        const dist = olhosTravadosRef.current ? 1 : Math.min(1, Math.hypot(dx, dy) / 340);
        const tx = Math.round(Math.cos(ang) * 9.5 * dist * 10) / 10;
        const ty = Math.round(Math.sin(ang) * 5.2 * dist * 10) / 10;
        if (tx !== o.tx || ty !== o.ty) {
          o.tx = tx;
          o.ty = ty;
          o.pupila.setAttribute("transform", `translate(${tx}, ${ty})`);
        }
      }

      if (!entOlhosEl || !entOlhosEl.isConnected) {
        entOlhosEl = document.getElementById("ggEntOlhosReact");
      }
      if (entOlhosEl) {
        const fenda = lerAlvoFenda();
        const f = fenda ? clamp(fenda.forca, 0, 1) : 0;
        const olharX = fenda ? curX * (1 - f) + fenda.x * f : curX;
        const olharY = fenda ? curY * (1 - f) + fenda.y * f : curY;
        const tx = Math.round(((olharX / Math.max(1, viewW) - 0.5) * 10) * 10) / 10;
        const ty = Math.round(((olharY / Math.max(1, viewH) - 0.5) * 7) * 10) / 10;
        if (tx !== entLastTx || ty !== entLastTy) {
          entLastTx = tx;
          entLastTy = ty;
          entOlhosEl.setAttribute("transform", `translate(${tx}, ${ty})`);
        }
      }

      // 4b) Cards sob a lanterna + Dōjutsu Sem Dono (usando rects cacheados + scrollCache, sem reflow!)
      const precisaAtualizarCards =
        !reduced &&
        cardsCache.length > 0 &&
        (scrollDirty ||
          emBlackoutAbismo !== ultimoCardBlackout ||
          Math.abs(curX - ultimoCardCurX) >= 1.5 ||
          Math.abs(curY - ultimoCardCurY) >= 1.5 ||
          dojutsuLuzMs > 0 ||
          dojutsuFechadoAte > 0);

      if (precisaAtualizarCards) {
        scrollDirty = false;
        ultimoCardCurX = curX;
        ultimoCardCurY = curY;
        ultimoCardBlackout = emBlackoutAbismo;

        for (let i = 0; i < cardsCache.length; i++) {
          const item = cardsCache[i];
          const cx = item.docLeft - scrollXCache - containerLeft + item.w / 2;
          const cy = item.docTop - scrollYCache - containerTop + item.h / 2;
          const sobLuz =
            !emBlackoutAbismo &&
            Math.hypot(curX - cx, curY - cy) < raioAtual + Math.min(item.w, item.h) * 0.35;

          if (sobLuz !== item.sobLuz) {
            item.sobLuz = sobLuz;
            item.card.classList.toggle("gg-sob-luz", sobLuz);
          }

          // Tentáculos reativos ao ponteiro nos cards (desktop; poupado no mobile)
          if (!isTouchPrimary) {
            const pxNum = clamp((mouseRealX - cx) / (item.w / 2 + 90), -1, 1);
            const pyNum = clamp((mouseRealY - cy) / (item.h / 2 + 90), -1, 1);
            const fora = Math.max(
              Math.abs(mouseRealX - cx) - item.w / 2,
              Math.abs(mouseRealY - cy) - item.h / 2,
            );
            const perto = clamp(1 - fora / 150, 0, 1);
            const pxStr = pxNum.toFixed(2);
            const pyStr = pyNum.toFixed(2);
            if (Math.abs(item.perto - perto) > 0.02 || (perto > 0 && (item.px !== pxStr || item.py !== pyStr))) {
              item.perto = perto;
              item.px = pxStr;
              item.py = pyStr;
              const pertoStr = perto.toFixed(2);
              item.card.style.setProperty("--gg-perto", pertoStr);
              item.card.style.setProperty("--gg-px", pxStr);
              item.card.style.setProperty("--gg-py", pyStr);
            }
          }

          // Dōjutsu Sem Dono: olho do card segue a luz e fecha se ficar tempo demais iluminado
          if (item.dojutsu) {
            if (item.pupila) {
              const ang = Math.atan2(curY - cy, curX - cx);
              const dist = Math.min(1, Math.hypot(curX - cx, curY - cy) / 260);
              const tx = Math.round(Math.cos(ang) * 6.5 * dist * 10) / 10;
              const ty = Math.round(Math.sin(ang) * 4.2 * dist * 10) / 10;
              if (tx !== item.dojTx || ty !== item.dojTy) {
                item.dojTx = tx;
                item.dojTy = ty;
                item.pupila.setAttribute("transform", `translate(${tx}, ${ty})`);
              }
            }
            if (sobLuz && agoraMs > dojutsuFechadoAte) {
              dojutsuLuzMs += dt;
              if (dojutsuLuzMs >= 2400) {
                dojutsuLuzMs = 0;
                dojutsuFechadoAte = agoraMs + 3400;
                item.card.classList.add("is-olho-fechado");
              }
            } else if (!sobLuz) {
              dojutsuLuzMs = Math.max(0, dojutsuLuzMs - dt * 0.5);
            }
            if (dojutsuFechadoAte > 0 && agoraMs >= dojutsuFechadoAte) {
              dojutsuFechadoAte = 0;
              item.card.classList.remove("is-olho-fechado");
            }
          }
        }
      }

      // 5) Atualiza todos os canvases de tentáculos ativos no mesmo rAF!
      if (motorTentaculos.temAtivos()) {
        motorTentaculos.atualizar(agoraMs, mouseRealX + containerLeft, mouseRealY + containerTop);
      }

      // 6) Quem pegou carona no loop único (ex.: fenda viva) desenha no mesmo frame.
      emitirTickGarganta(agoraMs);

      rafId = requestAnimationFrame(frame);
    };

    const iniciarLoop = () => {
      if (rafId || document.hidden) return;
      ultimoFrameMs = performance.now();
      rafId = requestAnimationFrame(frame);
    };

    const pararLoop = () => {
      if (!rafId) return;
      cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        pararLoop();
      } else {
        iniciarLoop();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    iniciarLoop();

    return () => {
      pararLoop();
      pararMqTouch();
      pararMqReduced();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUpOuCancel);
      window.removeEventListener("pointercancel", onPointerUpOuCancel);
      window.removeEventListener("pointerover", onPointerOver);
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", recalcularGeometria);
      window.removeEventListener("orientationchange", recalcularGeometria);
      vv?.removeEventListener("resize", recalcularGeometria);
      observer?.disconnect();
      if (cardsTimer) clearTimeout(cardsTimer);
      motorTentaculos.limparTudo();
    };
  }, [ativo]);

  // Piscadas aleatórias independentes nos olhos laterais
  useEffect(() => {
    if (!ativo) return;
    // Set (não array): cada timer sai ao disparar, então a lista não cresce sem parar.
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const agendar = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };
    olhosRefs.current.forEach((el) => {
      if (!el) return;
      const piscar = () => {
        const wait = 2400 + Math.random() * 5200;
        agendar(() => {
          if (!document.hidden && el) {
            el.classList.add("is-piscando");
            agendar(() => el.classList.remove("is-piscando"), 150);
          }
          piscar();
        }, wait);
      };
      piscar();
    });
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, [ativo, gargantaConfig.intensidade]);

  // Timer do rosto oculto sumindo: limpo se a camada desmontar antes.
  const rostoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (rostoTimerRef.current) clearTimeout(rostoTimerRef.current);
    },
    [],
  );

  // Sussurros nos cantos
  useEffect(() => {
    if (!ativo) return;
    const id = setInterval(() => {
      setSussurroIdx((i) => (i + 1) % SUSSURROS.length);
    }, 4800);
    return () => clearInterval(id);
  }, [ativo]);

  const clicarRostoOculto = () => {
    if (rostoSumiu || rostoSaindo) return;
    setRostoSaindo(true);
    gargantaAudio.tocarSussurroFantasma();
    avisarEntidadeGarganta({
      expressao: "encolhido",
      fala: "você me achou no escuro... nunca mais vou voltar para aquele canto.",
      duracaoMs: 4200,
    });
    try {
      window.localStorage.setItem(ROSTO_EASTER_KEY, "1");
    } catch {
      // ignore
    }
    if (rostoTimerRef.current) clearTimeout(rostoTimerRef.current);
    rostoTimerRef.current = setTimeout(() => {
      rostoTimerRef.current = null;
      setRostoSumiu(true);
    }, 900);
  };

  if (!ativo) return null;

  const nivel =
    gargantaConfig.intensidade === "abismo"
      ? 3
      : gargantaConfig.intensidade === "pesadelo"
        ? 2
        : 1;

  const olhosFiltrados = OLHOS_ESPALHADOS.filter((o) => o.nivelMin <= nivel);
  const olhos = isMobileTouch
    ? olhosFiltrados.slice(0, Math.max(2, Math.ceil(olhosFiltrados.length / 2)))
    : olhosFiltrados;
  const zonaPresenca = presencaZonaIdx !== null ? ZONAS_PRESENCA[presencaZonaIdx] : null;

  return (
    <>
      {/* Camada de fundo do abismo */}
      <div
        className={`gg-horror-layer gg-int-${gargantaConfig.intensidade}${olhosTravados ? " is-olhos-travados" : ""}${abismoDesperto ? " is-abismo-desperto" : ""}`}
        aria-hidden="true"
      >
        <div className="gg-sigilo-fundo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/arte/garganta/sigilo-olhos.webp" alt="" width={900} height={459} decoding="async" />
        </div>
        <div className="gg-ruido" />

        {/* Presença que observa (após 20s+ ocioso, bem devagar atrás dos cards) */}
        {zonaPresenca ? (
          <div
            className="gg-presenca-fundo"
            style={{
              top: zonaPresenca.top,
              left: zonaPresenca.left,
              transform: `translate(-50%, -50%) scale(${zonaPresenca.scale})`,
            }}
          >
            <svg viewBox="0 0 280 220" fill="none">
              <path
                d="M28 220 C24 148 54 102 78 82 C72 42 104 8 140 8 C176 8 208 42 202 82 C226 102 256 148 252 220 Z"
                fill="#020202"
                stroke="rgba(242,238,228,0.22)"
                strokeWidth="1.6"
              />
              <path d="M84 86 Q108 66 130 86 Q108 104 84 86 Z" fill="#ede9e0" opacity="0.88" />
              <path d="M150 86 Q172 66 196 86 Q172 104 150 86 Z" fill="#ede9e0" opacity="0.88" />
              <circle cx="108" cy="86" r="3.5" fill="#000" />
              <circle cx="172" cy="86" r="3.5" fill="#000" />
            </svg>
          </div>
        ) : null}

        {/* Fendas finas brancas aleatórias no fundo com tentáculos minúsculos dentro */}
        {fendas.map((f) => (
          <div
            key={f.id}
            className="gg-fenda-fundo"
            style={{
              top: `${f.top}%`,
              left: `${f.left}%`,
              transform: `rotate(${f.rot}deg) scale(${f.escala})`,
            }}
          >
            <svg viewBox="0 0 140 100" fill="none">
              <line x1="4" y1="50" x2="136" y2="50" stroke="rgba(232,228,218,0.45)" strokeWidth="0.8" />
              <path
                d="M22 46 L36 36 L44 38 L52 24 L68 25 L72 40 L84 18 L100 20 L106 42 L118 46 L118 55 L106 60 L98 76 L82 74 L74 62 L62 72 L46 68 L36 58 L22 54 Z"
                fill="rgba(222,218,208,0.32)"
              />
              <path
                d="M28 47 H40 V39 H52 V28 H66 V43 H85 V22 H98 V44 H112 V54 H100 V72 H85 V59 H66 V67 H50 V57 H28 Z"
                fill="#020202"
              />
              <path
                d="M40 8 V92 M52 4 V86 M66 12 V94 M85 3 V96 M98 7 V90"
                stroke="rgba(232,228,218,0.4)"
                strokeWidth="0.7"
              />
              <path className="gg-mini-tent t1" d="M58 28 Q62 16 56 10" stroke="#ede9e0" strokeWidth="0.9" fill="none" />
              <path className="gg-mini-tent t2" d="M90 22 Q96 12 92 6" stroke="#ede9e0" strokeWidth="0.9" fill="none" />
              <path className="gg-mini-tent t3" d="M92 72 Q98 84 90 92" stroke="#ede9e0" strokeWidth="0.9" fill="none" />
            </svg>
          </div>
        ))}

        {/* Segunda camada secreta: revelada SOMENTE quando a lanterna passa por cima */}
        <div ref={segredosLayerRef} className="gg-segredos-camada">
          {SEGREDOS_LANTERNA.map((seg) => (
            <div
              key={seg.id}
              className={`gg-segredo gg-segredo-${seg.tipo}`}
              style={{
                top: seg.top,
                left: seg.left,
                right: seg.right,
                transform: `rotate(${seg.rot}deg)`,
              }}
            >
              {seg.tipo === "olho" ? (
                <svg viewBox="0 0 90 48" width="84" height="44" fill="none">
                  <path d="M6 24 Q45 2 84 24 Q45 46 6 24 Z" stroke="#e8e4dc" strokeWidth="1.6" fill="#050505" />
                  <circle cx="45" cy="24" r="8" fill="#e8e4dc" />
                  <circle cx="45" cy="24" r="3.5" fill="#000000" />
                </svg>
              ) : seg.tipo === "mao" ? (
                <svg viewBox="0 0 90 110" width="82" height="100" fill="none">
                  <path
                    d="M36 105 L34 62 L18 38 C16 32 22 30 25 35 L38 52 L34 20 C33 14 40 14 41 20 L45 48 L49 12 C50 6 57 7 56 14 L54 48 L64 22 C66 16 72 19 69 26 L60 56 L76 46 C81 43 84 49 78 54 L60 72 L58 105 Z"
                    fill="rgba(230,226,218,0.22)"
                    stroke="rgba(230,226,218,0.45)"
                    strokeWidth="1.2"
                  />
                </svg>
              ) : (
                <span>{seg.txt}</span>
              )}
            </div>
          ))}
          {frases.map((f) => (
            <div
              key={f.id}
              className={`gg-segredo gg-segredo-frase gg-frase-tinta${f.saindo ? " is-sumindo" : ""}`}
              style={{
                top: `${f.top}%`,
                left: f.left !== undefined ? `${f.left}%` : undefined,
                right: f.right !== undefined ? `${f.right}%` : undefined,
                transform: `rotate(${f.rot.toFixed(1)}deg)`,
                ["--op" as string]: f.opacidade.toFixed(2),
                ["--atraso" as string]: `${f.atraso.toFixed(2)}s`,
              }}
            >
              <span>{f.txt}</span>
            </div>
          ))}
        </div>

        <CriaturasGarganta intensidade={gargantaConfig.intensidade} />

        {/* Olhos laterais que seguem o cursor e piscam aleatoriamente */}
        <div className="gg-olhos-camada">
          {olhos.map((spec, idx) => (
            <div
              key={spec.id}
              ref={(el) => {
                olhosRefs.current[idx] = el;
              }}
              className="gg-olho-wrap"
              style={{
                top: spec.top,
                left: spec.left,
                right: spec.right,
                transform: `rotate(${spec.rot}deg) scale(${spec.escala})`,
              }}
            >
              <svg className="gg-olho-svg" viewBox="0 0 120 68" fill="none">
                <path
                  d="M4 34 L22 20 L38 14 L60 8 L86 15 L104 24 L116 34 L100 48 L78 56 L58 60 L32 54 L14 45 Z"
                  fill="#000000"
                  stroke="#ffffff"
                  strokeWidth="1.2"
                  strokeOpacity="0.32"
                />
                <path
                  d="M16 34 Q60 6 104 34 Q60 62 16 34 Z"
                  fill="#e9e9e9"
                  stroke="#050505"
                  strokeWidth="3"
                />
                <path
                  d="M21 33 L35 29 L41 32 M25 38 L38 40 M99 33 L84 28 L77 31 M94 39 L82 41 L76 38 M56 16 L59 23 M65 52 L63 45"
                  stroke="#111111"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                  opacity="0.78"
                />
                <g className="gg-pupila">
                  <circle cx="60" cy="34" r="14.5" fill="#181818" stroke="#000000" strokeWidth="2" />
                  <circle cx="60" cy="34" r="10.5" fill="none" stroke="#cfcfcf" strokeWidth="0.9" strokeDasharray="2 3" />
                  <circle cx="60" cy="34" r="6.2" fill="#000000" />
                  <circle cx="56" cy="30" r="2.2" fill="#ffffff" />
                  <circle cx="64" cy="37" r="1" fill="#ffffff" opacity="0.65" />
                </g>
                <path d="M14 34 Q60 5 106 34" stroke="#000000" strokeWidth="4.2" fill="none" />
                <path
                  d="M28 21 L22 10 M44 15 L41 4 M60 12 L60 1 M76 15 L79 4 M92 21 L98 10"
                  stroke="#ffffff"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  opacity="0.45"
                />
              </svg>
            </div>
          ))}
        </div>

        <div className="gg-sussurro" key={sussurroIdx}>
          {SUSSURROS[sussurroIdx]}
        </div>
      </div>

      {/* Easter egg da lanterna: rosto de contorno branco oculto (some pra sempre ao clicar) */}
      {!rostoSumiu ? (
        <button
          ref={rostoBtnRef}
          type="button"
          className={`gg-rosto-oculto${rostoSaindo ? " is-saindo" : ""}`}
          onClick={clicarRostoOculto}
          aria-label="Rosto desenhado no escuro"
          title="..."
        >
          <svg viewBox="0 0 110 140" fill="none">
            <path
              d="M55 12 C28 12 16 40 18 72 C20 102 36 128 55 130 C74 128 90 102 92 72 C94 40 82 12 55 12 Z"
              stroke="rgba(242,238,228,0.82)"
              strokeWidth="1.4"
            />
            <path d="M30 58 Q40 48 48 58 Q40 66 30 58 Z" stroke="rgba(242,238,228,0.9)" strokeWidth="1.3" />
            <path d="M62 58 Q70 48 80 58 Q70 66 62 58 Z" stroke="rgba(242,238,228,0.9)" strokeWidth="1.3" />
            <circle cx="39" cy="58" r="2.2" fill="#f2eee4" />
            <circle cx="71" cy="58" r="2.2" fill="#f2eee4" />
            <path d="M55 66 L52 84 L58 84" stroke="rgba(242,238,228,0.65)" strokeWidth="1.1" />
            <path d="M36 98 Q55 114 74 98" stroke="rgba(242,238,228,0.85)" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M44 102 L44 107 M51 104 L51 109 M59 104 L59 109 M66 102 L66 107" stroke="rgba(242,238,228,0.7)" strokeWidth="1.1" />
          </svg>
        </button>
      ) : null}

      {/* Sussurros fugazes próximos à lanterna */}
      {sussurroCursor ? (
        <span
          key={sussurroCursor.id}
          className="gg-sussurro-cursor"
          style={{ left: sussurroCursor.x, top: sussurroCursor.y }}
          aria-hidden="true"
        >
          {sussurroCursor.texto}
        </span>
      ) : null}

      {/* Camada de escuridão fixa da "Lanterninha Fraca" em canvas cacheado cobrindo 100dvh */}
      <canvas ref={lanternaCanvasRef} className="gg-lanterna-overlay" aria-hidden="true" />
      <div className="gg-vinheta-pesada" aria-hidden="true" />

      {/* Permissão opcional de movimento/inclinação no iOS */}
      {mostrarBotaoMovimento ? (
        <button
          type="button"
          className="gg-btn-movimento"
          onClick={ativarMovimentoIOS}
        >
          Ativar movimento
        </button>
      ) : null}

      {/* Cursor customizado (brasa discreta — desktop apenas) */}
      <div ref={brasaRef} className="gg-cursor-brasa" aria-hidden="true" />

    </>
  );
}
