"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { CSSProperties, PointerEvent as PE } from "react";
import { NarutoText } from "@/components/NarutoText";
import {
  ehRaro,
  textoPremio,
  type PremioSorteado,
  type ResultadoAbertura,
} from "@/lib/lootbox";
import type { Raridade } from "@/types";
import { CenaLootbox, hexParaRgb, type Luz, type Rgb } from "./cena";
import { calcularLayout, type PosEsfera } from "./layout";
import { gerarTrincas } from "./trincas";
import { Sons, type ControleSom } from "@/lib/sons";
import "./lootbox.css";

type Resposta =
  { ok: true; resultado: ResultadoAbertura } | { ok: false; mensagem: string };

export interface CabecalhoLootbox {
  nome: string;
  cor: string;
  raridade: Raridade;
  esferas: number;
}

const ROTULO_RARIDADE: Record<Raridade, string> = {
  comum: "Comum",
  raro: "Raro",
  epico: "Épico",
  lendario: "Lendário",
};
const ICONE: Record<PremioSorteado["tipo"], string> = {
  sryo: "両",
  stoken: "札",
  xp: "経",
  item: "品",
  rp: "巻",
};
const MOEDA_IMG: Partial<Record<PremioSorteado["tipo"], string>> = {
  sryo: "/arte/s-ryo.webp",
  stoken: "/arte/s-token.webp",
};
const DESCRICAO: Record<PremioSorteado["tipo"], string> = {
  sryo: "S Ryō, a moeda da loja. Já está no seu saldo.",
  stoken: "S Token, a moeda especial. Já está no seu saldo.",
  xp: "Experiência do seu ninja. Já foi somada.",
  item: "Item do bot Iro. Já está no seu inventário.",
  rp: "Prêmio de RP. A staff foi avisada e entrega no RP.",
};
/** Cor da luz por raridade: comum branco, raro azul, épico roxo, lendário dourado. */
const COR_RARIDADE: Record<Raridade, Rgb> = {
  comum: [245, 241, 230],
  raro: [80, 160, 255],
  epico: [176, 112, 255],
  lendario: [255, 178, 56],
};
const css = (c: Rgb) => `rgb(${c[0]},${c[1]},${c[2]})`;

type Estado = "fechada" | "hesitando" | "estourando" | "revelada";

// Coreografia (segundos)
const T_NASCE = 0.15;
const T_ORBITA = 0.45;
const DUR_ORBITA = 1.85;
const VOLTAS = 1.6;
const T_SEGURAR = 0.28; // acima disso o toque vira "segurar"
const DUR_CARGA = 1.0;

interface Sim {
  x: number;
  y: number;
  hover: number;
  tiltX: number;
  tiltY: number;
  kick: number;
  pouso: number; // instante em que pousou (s); -1 = ainda orbitando
  fase: number;
  ritmo: number;
  carga: number;
  segurando: boolean;
  inicioSegurar: number;
  esperando: boolean;
}

const ease3 = (u: number) =>
  u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const vibrar = (p: number | number[]) => {
  try {
    navigator.vibrate?.(p);
  } catch {
    // sem suporte
  }
};

function prefereMenosMovimento() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}
function ehMovel() {
  return (
    typeof window !== "undefined" &&
    (Boolean(window.matchMedia?.("(pointer: coarse)").matches) ||
      window.innerWidth < 700)
  );
}

export function AberturaLootbox({
  cabecalho,
  abrir,
  restantes,
  onFechar,
  onAbrirOutra,
}: {
  cabecalho: CabecalhoLootbox;
  /** Chama o servidor (abrir_lootbox). O sorteio já está salvo quando a resposta chega. */
  abrir: () => Promise<Resposta>;
  /** Quantas lootboxes do mesmo tipo sobram além desta (antes da resposta). */
  restantes: number;
  onFechar: () => void;
  onAbrirOutra?: () => void;
}) {
  const [calmo] = useState(prefereMenosMovimento);
  const [movel] = useState(ehMovel);
  const [semente] = useState(() => Math.floor(Math.random() * 1e9));
  const [resultado, setResultado] = useState<ResultadoAbertura | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const total = Math.max(
    1,
    Math.min(8, resultado?.premios.length ?? cabecalho.esferas),
  );
  const toquesNecessarios = calmo ? 1 : total > 4 ? 2 : 3;
  const [pos, setPos] = useState<PosEsfera[]>([]);
  const [estados, setEstados] = useState<Estado[]>(() =>
    Array(8).fill("fechada"),
  );
  const [toques, setToques] = useState<number[]>(() => Array(8).fill(0));
  const [trincas, setTrincas] = useState<string[][]>(() =>
    Array.from({ length: 8 }, () => []),
  );
  const [pronto, setPronto] = useState(calmo);
  const [raios, setRaios] = useState<{ i: number; chave: number } | null>(null);
  const [viradas, setViradas] = useState<Set<number>>(new Set());
  const [resumo, setResumo] = useState(false);
  const [som, setSom] = useState(true);
  const [aviso, setAviso] = useState("");
  const [pausado, setPausado] = useState(false);

  const raiz = useRef<HTMLDivElement>(null);
  const palco = useRef<HTMLDivElement>(null);
  const pedra = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cena = useRef<CenaLootbox | null>(null);
  const esfEl = useRef<(HTMLButtonElement | null)[]>([]);
  const inclEl = useRef<(HTMLSpanElement | null)[]>([]);
  const coroaEl = useRef<(HTMLSpanElement | null)[]>([]);
  const anelEl = useRef<(SVGCircleElement | null)[]>([]);
  const fileira = useRef<HTMLDivElement>(null);
  const sim = useRef<Sim[]>([]);
  const posRef = useRef<PosEsfera[]>([]);
  const estadosRef = useRef<Estado[]>(estados);
  const resultadoRef = useRef<ResultadoAbertura | null>(null);
  const prontoRef = useRef(pronto);
  /** Revelar tudo em andamento: romper e revelar mais baixos (guia de sons §2.5). */
  const emRevelarTudo = useRef(false);
  const somOrbita = useRef<ControleSom | null>(null);
  const somCarga = useRef<ControleSom | null>(null);
  const pular = useRef(false);
  const relogio = useRef(0);
  const ponteiro = useRef<{ x: number; y: number; ativo: boolean }>({
    x: 0,
    y: 0,
    ativo: false,
  });
  const paralaxeAlvo = useRef({ x: 0, y: 0 });
  const timers = useRef<number[]>([]);
  const chamou = useRef(false);
  const romperRef = useRef<(i: number) => void>(() => {});
  const revelando = useRef(false);
  /** Esfera que rompeu pelo último toque (o romper espera a rachadura). */
  const rompeuNoToque = useRef(-1);
  /** Quando cada card apareceu: o toque que quebrou a esfera não vira o card sem querer. */
  const reveladaEm = useRef<number[]>([]);

  const [corBase] = useState(() => hexParaRgb(cabecalho.cor));
  const tituloId = "lbx-titulo";

  const depois = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);

  useEffect(() => {
    estadosRef.current = estados;
  }, [estados]);
  useEffect(() => {
    prontoRef.current = pronto;
  }, [pronto]);
  // Som: segue o Mudo global (Ajustes); o botão da tela liga/desliga o mesmo Mudo.
  useEffect(() => {
    const ler = () => setSom(!Sons.getPrefs().mudo);
    const t = window.setTimeout(ler, 0);
    window.addEventListener("sw3:sons-prefs", ler);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("sw3:sons-prefs", ler);
    };
  }, []);

  // Entrada da tela: fumaça, prepara os sons da abertura e a órbita começa junto com as esferas.
  // Ao fechar: nenhum loop ou som longo fica tocando.
  useEffect(() => {
    Sons.preparar([
      "loot_chakra_orbita",
      "loot_chakra_flutuar_loop",
      "loot_pulso_pronto",
      "loot_rachar",
      "loot_carregar",
      "loot_romper",
      "loot_revelar_comum",
      "loot_revelar_raro",
      "loot_revelar_epico",
      "loot_revelar_lendario",
    ]);
    Sons.tocar("ninja_fumaca_grande", { volume: 0.7 });
    // Sem animação (reduzir movimento): as esferas já nascem paradas, flutuando.
    if (calmo) Sons.loop("loot_chakra_flutuar_loop", { fadeIn: 1.5 });
    const t = calmo
      ? 0
      : window.setTimeout(() => {
          somOrbita.current = Sons.tocar("loot_chakra_orbita");
        }, T_ORBITA * 1000);
    return () => {
      if (t) window.clearTimeout(t);
      somOrbita.current?.parar(0.3);
      somCarga.current?.parar(0.1);
      Sons.pararLoop("loot_chakra_flutuar_loop", 1);
    };
  }, [calmo]);

  // Uma chamada só ao servidor (abrir_lootbox também é idempotente).
  useEffect(() => {
    if (chamou.current) return;
    chamou.current = true;
    abrir()
      .then((r) => {
        if (!r.ok) {
          Sons.pararLoop("loot_chakra_flutuar_loop", 0.6);
          Sons.tocar("ui_erro");
          return setErro(r.mensagem);
        }
        resultadoRef.current = r.resultado;
        setResultado(r.resultado);
        // Esferas que já levaram o último toque estouram agora, uma de cada vez.
        let k = 0;
        sim.current.forEach((s, i) => {
          if (s.esperando) {
            s.esperando = false;
            timers.current.push(
              window.setTimeout(() => romperRef.current(i), 220 * k++),
            );
          }
        });
      })
      .catch(() => {
        Sons.pararLoop("loot_chakra_flutuar_loop", 0.6);
        Sons.tocar("ui_erro");
        setErro(
          "Falha de conexão. Sua lootbox continua guardada: tente de novo.",
        );
      });
  }, [abrir]);

  // Layout das esferas (e de novo se a tela mudar de tamanho).
  useEffect(() => {
    const calc = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const p = calcularLayout(
        total,
        w,
        h,
        w < 600 ? 112 : 128,
        w < 600 ? 104 : 112,
        semente,
      );
      posRef.current = p;
      setPos(p);
      cena.current?.redimensionar(w, h);
    };
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, [total, semente]);

  // Cena + loop único de animação (canvas e esferas no mesmo requestAnimationFrame).
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    let c: CenaLootbox;
    try {
      c = new CenaLootbox(cv, { calmo, movel });
    } catch {
      return;
    }
    cena.current = c;
    c.redimensionar(window.innerWidth, window.innerHeight);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    raiz.current?.focus();

    sim.current = Array.from({ length: 8 }, () => ({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      hover: 0,
      tiltX: 0,
      tiltY: 0,
      kick: 0,
      pouso: calmo ? 0 : -1,
      fase: Math.random() * Math.PI * 2,
      ritmo: 0.9 + Math.random() * 0.7,
      carga: 0,
      segurando: false,
      inicioSegurar: 0,
      esperando: false,
    }));

    let raf = 0;
    let ultimo = performance.now();
    let todasPousaram = calmo;
    const par = { x: 0, y: 0 };

    const quadro = (agora: number) => {
      const dt = Math.min(0.05, (agora - ultimo) / 1000);
      ultimo = agora;
      relogio.current += dt;
      const t = relogio.current;
      const w = window.innerWidth;
      const P = posRef.current;
      const n = P.length;
      const centro = {
        x: w / 2,
        y: n ? P.reduce((s, p) => s + p.y, 0) / n : window.innerHeight / 2,
      };
      const R = Math.min(w, window.innerHeight) * 0.34;
      if (!calmo) {
        par.x += (paralaxeAlvo.current.x - par.x) * Math.min(1, dt * 4);
        par.y += (paralaxeAlvo.current.y - par.y) * Math.min(1, dt * 4);
      }
      c.paralaxe = par;
      c.acender = calmo ? 1 : ss(0, 0.6, t);
      if (pedra.current && !calmo)
        pedra.current.style.transform = `translate3d(${(-par.x * 8).toFixed(1)}px, ${(-par.y * 6).toFixed(1)}px, 0)`;

      const est = estadosRef.current;
      const luzes: Luz[] = [];
      let atrator: { x: number; y: number; forca: number } | null = null;
      let alguemOrbitando = false;
      let sombra = 0;

      for (let i = 0; i < n; i++) {
        const s = sim.current[i];
        const p = P[i];
        const e = est[i];
        let x = p.x;
        let y = p.y;
        let escala = 1;
        let opac = 1;

        if (!calmo && s.pouso < 0) {
          // Nasce no centro, gira em órbita (todas no mesmo sentido) e desliza em espiral até o lugar.
          const ini = T_ORBITA + i * 0.02;
          const dur = DUR_ORBITA + i * 0.07;
          const u = pular.current
            ? 1
            : Math.min(1, Math.max(0, (t - ini) / dur));
          const rf = Math.hypot(p.x - centro.x, p.y - centro.y);
          const af = Math.atan2(p.y - centro.y, p.x - centro.x);
          const a = af - VOLTAS * Math.PI * 2 * (1 - ease3(u));
          const r =
            u < 0.55
              ? R * ss(0, 0.2, u)
              : R + (rf - R) * ease3((u - 0.55) / 0.45);
          x = centro.x + Math.cos(a) * r;
          y = centro.y + Math.sin(a) * r;
          const nasce = ss(T_NASCE, T_ORBITA + 0.2, t);
          escala = pular.current
            ? 1
            : (0.12 + 0.88 * ss(0, 0.6, u)) * Math.max(0.05, nasce);
          opac = pular.current ? 1 : Math.min(1, nasce * 1.4);
          if (u < 1) {
            alguemOrbitando = true;
            c.registrarRastro(i, x, y);
          } else {
            s.pouso = t;
          }
        }

        if (s.pouso >= 0 && !calmo) {
          // Pouso (quique de escala) e flutuação sobe-e-desce, cada uma num ritmo e fase.
          const tau = t - s.pouso;
          escala *= 1 + 0.14 * Math.exp(-6 * tau) * Math.sin(16 * tau);
          y += Math.sin(t * s.ritmo * 1.6 + s.fase) * 7 * ss(0, 0.6, tau);
          x += Math.cos(t * s.ritmo + s.fase) * 2.5 * ss(0, 0.6, tau);
        }

        // Aproximar: cresce, halo mais forte e inclina para o ponteiro.
        let alvoHover = 0;
        let tx = 0;
        let ty = 0;
        if (
          !calmo &&
          ponteiro.current.ativo &&
          e === "fechada" &&
          prontoRef.current
        ) {
          const ddx = ponteiro.current.x - x;
          const ddy = ponteiro.current.y - y;
          const dist = Math.hypot(ddx, ddy);
          alvoHover = Math.max(
            0,
            Math.min(1, 1 - (dist - p.d / 2) / (p.d * 0.9)),
          );
          tx = Math.max(-1, Math.min(1, ddx / p.d)) * 16 * alvoHover;
          ty = -Math.max(-1, Math.min(1, ddy / p.d)) * 16 * alvoHover;
          if (alvoHover > 0.25 && (!atrator || alvoHover > atrator.forca))
            atrator = { x, y, forca: alvoHover };
        }
        s.hover += (alvoHover - s.hover) * Math.min(1, dt * 8);
        s.tiltX += (tx - s.tiltX) * Math.min(1, dt * 8);
        s.tiltY += (ty - s.tiltY) * Math.min(1, dt * 8);

        // Segurar: carrega até romper.
        if (s.segurando && t - s.inicioSegurar > T_SEGURAR && e === "fechada") {
          s.carga = Math.min(1, s.carga + dt / DUR_CARGA);
          if (s.carga >= 1) {
            s.segurando = false;
            romperRef.current(i);
          }
        } else if (!s.segurando && s.carga > 0 && e === "fechada") {
          s.carga = Math.max(0, s.carga - dt * 2.5);
        }
        s.kick = Math.max(0, s.kick - dt * 5);
        const hesitando = e === "hesitando";
        if (hesitando) sombra = 1;
        const tremor = calmo
          ? 0
          : s.kick * 3 +
            s.carga * 4 +
            (hesitando ? 6 : 0) +
            (s.esperando ? 1.5 : 0);
        const ox = tremor ? (Math.random() - 0.5) * tremor : 0;
        const oy = tremor ? (Math.random() - 0.5) * tremor : 0;

        s.x = x;
        s.y = y;
        const pxp = calmo ? 0 : par.x * 14;
        const pyp = calmo ? 0 : par.y * 10;
        const el = esfEl.current[i];
        if (el) {
          el.style.transform = `translate3d(${(x - p.d / 2 + pxp).toFixed(1)}px, ${(y - p.d / 2 + pyp).toFixed(1)}px, 0) scale(${escala.toFixed(3)})`;
          el.style.opacity = String(opac);
        }
        const inc = inclEl.current[i];
        if (inc) {
          inc.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0) rotateX(${s.tiltY.toFixed(1)}deg) rotateY(${s.tiltX.toFixed(1)}deg) scale(${(1 + 0.09 * s.hover + 0.05 * s.carga).toFixed(3)})`;
        }
        const co = coroaEl.current[i];
        if (co)
          co.style.opacity = String(
            Math.min(1, 0.72 + 0.28 * s.hover + 0.3 * s.carga + s.kick * 0.3),
          );
        const anel = anelEl.current[i];
        if (anel) anel.style.strokeDashoffset = String(100 - s.carga * 100);

        // Luz desta esfera (ilumina a pedra em volta).
        const premio = resultadoRef.current?.premios[i];
        if (e === "revelada") {
          if (premio)
            luzes.push({
              x: x + pxp,
              y: y + pyp,
              r: p.d * 1.6,
              cor: COR_RARIDADE[premio.raridade],
              forca: 0.55,
            });
        } else if (e !== "estourando") {
          luzes.push({
            x: x + pxp,
            y: y + pyp,
            r:
              p.d *
              (2.1 + s.hover * 0.4 + s.carga * 0.6) *
              Math.max(0.3, escala),
            cor: hesitando && premio ? COR_RARIDADE[premio.raridade] : corBase,
            forca:
              (0.85 + 0.35 * s.hover + 0.6 * s.carga + s.kick * 0.5) *
              (hesitando ? 0.6 + Math.random() * 0.9 : 1) *
              opac,
          });
        }
      }
      if (!calmo && t < T_ORBITA + 0.35) {
        // Ponto de luz no centro, de onde as esferas nascem.
        luzes.push({
          x: centro.x,
          y: centro.y,
          r: 170 * ss(0.05, 0.4, t),
          cor: corBase,
          forca: 1.4 * (1 - ss(0.4, 0.8, t)),
        });
      }
      c.luzes = luzes;
      c.atrator = atrator;
      c.sombra += (sombra - c.sombra) * Math.min(1, dt * 5);
      c.desenhar(dt);

      if (
        !todasPousaram &&
        n > 0 &&
        !alguemOrbitando &&
        sim.current.slice(0, n).every((s) => s.pouso >= 0)
      ) {
        todasPousaram = true;
        c.limparRastros();
        c.onda(centro.x, centro.y, corBase, false); // pulso: "pode tocar"
        somOrbita.current?.parar(0.5);
        Sons.tocar("loot_pulso_pronto");
        Sons.loop("loot_chakra_flutuar_loop", { fadeIn: 1.5 });
        setPronto(true);
      }
      raf = requestAnimationFrame(quadro);
    };

    const iniciar = () => {
      cancelAnimationFrame(raf);
      ultimo = performance.now();
      raf = requestAnimationFrame(quadro);
    };
    // Aba escondida: o loop para de vez (nada roda em segundo plano).
    const vis = () => {
      setPausado(document.hidden);
      if (document.hidden) cancelAnimationFrame(raf);
      else iniciar();
    };
    document.addEventListener("visibilitychange", vis);

    // Parallax pelo giroscópio no celular (sem pedir permissão; sem ele, segue o dedo).
    let base: number | null = null;
    const giro = (ev: DeviceOrientationEvent) => {
      if (ev.gamma == null || ev.beta == null) return;
      base ??= ev.beta;
      paralaxeAlvo.current = {
        x: Math.max(-1, Math.min(1, ev.gamma / 25)),
        y: Math.max(-1, Math.min(1, (ev.beta - base) / 25)),
      };
    };
    const temGiro = "DeviceOrientationEvent" in window;
    const precisaPermissao =
      temGiro &&
      typeof (
        window.DeviceOrientationEvent as unknown as {
          requestPermission?: unknown;
        }
      ).requestPermission === "function";
    if (!calmo && movel && temGiro && !precisaPermissao)
      window.addEventListener("deviceorientation", giro);

    iniciar();
    const lista = timers.current;
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("deviceorientation", giro);
      document.body.style.overflow = antes;
      lista.forEach((x) => window.clearTimeout(x));
      cena.current = null;
    };
  }, [calmo, movel, corBase]);

  /** Rompe a esfera i (o prêmio já veio do servidor). Raridade alta hesita antes. */
  const romper = useCallback(
    (i: number) => {
      const r = resultadoRef.current;
      const s = sim.current[i];
      if (estadosRef.current[i] !== "fechada" || !s) return;
      if (!r) {
        s.esperando = true; // estoura quando a resposta chegar
        return;
      }
      const premio = r.premios[i];
      if (!premio) return;
      const raro = ehRaro(premio.raridade);
      const cor = COR_RARIDADE[premio.raridade];
      const marcar = (e: Estado) => {
        estadosRef.current = estadosRef.current.map((x, j) =>
          j === i ? e : x,
        );
        setEstados(estadosRef.current);
      };
      const lendario = premio.raridade === "lendario";
      const tudo = emRevelarTudo.current;
      const revelar = () => {
        // Lendário já começou a subida durante a hesitação.
        if (!lendario) Sons.tocar(`loot_revelar_${premio.raridade}`, { volume: tudo ? 0.7 : 1 });
        marcar("revelada");
        reveladaEm.current[i] = performance.now();
        setAviso(
          `Esfera ${i + 1}: ${textoPremio(premio)} (${ROTULO_RARIDADE[premio.raridade]})`,
        );
      };
      if (calmo) {
        if (lendario) Sons.tocar("loot_revelar_lendario");
        return revelar();
      }

      const explodir = () => {
        marcar("estourando");
        const p = posRef.current[i];
        const c = cena.current;
        if (c && p) {
          c.fragmentos_(
            s.x,
            s.y,
            p.d / 2,
            cor,
            raro ? 26 : 16,
            raro ? 640 : 480,
          );
          c.faiscas_(s.x, s.y, cor, raro ? 26 : 14, raro ? 420 : 300);
          c.onda(s.x, s.y, cor, raro);
        }
        vibrar(raro ? [40, 30, 90] : 45);
        somCarga.current?.parar(0.08);
        somCarga.current = null;
        // Se a esfera rompeu no último toque, a rachadura toca antes e o romper vem ~120 ms depois.
        Sons.tocar("loot_romper", {
          volume: tudo && !lendario ? 0.6 : 1,
          atraso: rompeuNoToque.current === i ? 0.12 : 0,
        });
        if (rompeuNoToque.current === i) rompeuNoToque.current = -1;
        if (raro) {
          setRaios({ i, chave: Date.now() });
          palco.current?.animate?.(
            [0, -7, 7, -5, 5, -3, 3, 0].map((x, k) => ({
              transform: `translate3d(${x}px, ${k % 2 ? 2 : -2}px, 0)`,
            })),
            { duration: 480, easing: "ease-out" },
          );
        }
        depois(raro ? 260 : 200, revelar);
      };

      if (raro) {
        marcar("hesitando");
        // O lendário tem ~1 s de subida antes do impacto: começa aqui, na hesitação.
        if (lendario) Sons.tocar("loot_revelar_lendario", { variar: false });
        vibrar([15, 60, 15, 60, 25]);
        depois(950, explodir);
      } else explodir();
    },
    [calmo, depois],
  );
  useEffect(() => {
    romperRef.current = romper;
  }, [romper]);

  const rachar = (i: number, impacto?: { x: number; y: number }) => {
    const s = sim.current[i];
    if (estadosRef.current[i] !== "fechada" || !s || s.esperando) return;
    const n = toques[i] + 1;
    setToques((t) => t.map((x, j) => (j === i ? n : x)));
    if (!calmo) {
      setTrincas((tr) =>
        tr.map((lista, j) =>
          j === i ? [...lista, ...gerarTrincas(n, impacto)] : lista,
        ),
      );
      s.kick = 1;
      cena.current?.faiscas_(s.x, s.y, corBase, 8, 220);
      cena.current?.fragmentos_(
        s.x,
        s.y,
        (posRef.current[i]?.d ?? 80) / 2,
        corBase,
        3,
        260,
      );
      vibrar(14);
    }
    Sons.tocar(`loot_rachar_${Math.min(3, n)}`);
    if (n >= toquesNecessarios) {
      rompeuNoToque.current = i;
      romper(i);
    }
  };

  // ---- Ponteiro: parallax, aproximar, tocar, segurar ----
  const mover = (e: PE<HTMLDivElement>) => {
    ponteiro.current = { x: e.clientX, y: e.clientY, ativo: true };
    if (!movel || e.pointerType === "mouse") {
      paralaxeAlvo.current = {
        x: (e.clientX / window.innerWidth - 0.5) * 2,
        y: (e.clientY / window.innerHeight - 0.5) * 2,
      };
    }
  };
  const sair = () => {
    ponteiro.current.ativo = false;
  };
  /** Toque na tela durante a órbita: pula direto para as esferas paradas. */
  const pularOrbita = () => {
    if (!prontoRef.current && !calmo) pular.current = true;
  };

  const apertar = (i: number, e: PE<HTMLButtonElement>) => {
    if (!prontoRef.current) return pularOrbita();
    if (estadosRef.current[i] !== "fechada") return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    ponteiro.current = { x: e.clientX, y: e.clientY, ativo: true };
    const s = sim.current[i];
    s.segurando = true;
    s.inicioSegurar = relogio.current;
    if (!calmo)
      depois(T_SEGURAR * 1000, () => {
        if (s.segurando && estadosRef.current[i] === "fechada") {
          somCarga.current?.parar(0.1);
          somCarga.current = Sons.tocar("loot_carregar", { variar: false });
        }
      });
  };
  const soltar = (i: number, e: PE<HTMLButtonElement>) => {
    const s = sim.current[i];
    if (!s?.segurando) return;
    s.segurando = false;
    // Soltou antes de completar: a carga some.
    if (estadosRef.current[i] === "fechada") {
      somCarga.current?.parar(0.15);
      somCarga.current = null;
    }
    if (relogio.current - s.inicioSegurar < T_SEGURAR) {
      const r = e.currentTarget.getBoundingClientRect();
      rachar(i, {
        x: ((e.clientX - r.left) / r.width) * 100,
        y: ((e.clientY - r.top) / r.height) * 100,
      });
    }
    if (e.pointerType !== "mouse") ponteiro.current.ativo = false;
  };

  const revelarTudo = () => {
    const r = resultadoRef.current;
    if (!r || revelando.current) return;
    pular.current = true;
    revelando.current = true;
    emRevelarTudo.current = true;
    somOrbita.current?.parar(0.3);
    // Lendário por último, com volume cheio.
    const fila = estadosRef.current
      .slice(0, total)
      .map((e, i) => (e === "fechada" ? i : -1))
      .filter((i) => i >= 0)
      .sort(
        (a, b) =>
          Number(r.premios[a]?.raridade === "lendario") -
          Number(r.premios[b]?.raridade === "lendario"),
      );
    // Uma depois da outra (as raras demoram mais por causa da hesitação).
    let atraso = prontoRef.current ? 0 : 350;
    for (const i of fila) {
      depois(atraso, () => romper(i));
      atraso += calmo
        ? 80
        : ehRaro(r.premios[i]?.raridade ?? "comum")
          ? 1500
          : 520;
    }
    depois(atraso, () => {
      revelando.current = false;
      emRevelarTudo.current = false;
    });
  };

  const reveladas = estados
    .slice(0, total)
    .filter((e) => e === "revelada").length;
  const tudoAberto = Boolean(resultado) && reveladas === total;

  useEffect(() => {
    if (!tudoAberto) return;
    Sons.pararLoop("loot_chakra_flutuar_loop", 1.5);
    const t = window.setTimeout(() => setResumo(true), calmo ? 300 : 1100);
    return () => window.clearTimeout(t);
  }, [tudoAberto, calmo]);

  // Os cards se juntam na fileira do resumo, saindo de onde estavam as esferas (FLIP).
  useLayoutEffect(() => {
    if (!resumo || calmo || !fileira.current) return;
    const filhos = Array.from(fileira.current.children) as HTMLElement[];
    filhos.forEach((el, k) => {
      const p = posRef.current[k];
      if (!p || typeof el.animate !== "function") return;
      const r = el.getBoundingClientRect();
      const dx = p.x - (r.left + r.width / 2);
      const dy = p.y - (r.top + r.height / 2);
      el.animate(
        [
          {
            transform: `translate(${dx}px, ${dy}px) scale(1.15)`,
            opacity: 0.6,
          },
          { transform: "none", opacity: 1 },
        ],
        {
          duration: 650,
          delay: k * 60,
          easing: "cubic-bezier(.2,.9,.25,1.1)",
          fill: "backwards",
        },
      );
    });
  }, [resumo, calmo]);

  const sobram = resultado ? resultado.restantes : restantes;
  const alternarSom = () => {
    const novo = !som;
    setSom(novo);
    Sons.setMudo(!novo);
    if (novo) {
      Sons.tocar("ui_clique");
      if (prontoRef.current && !tudoAberto) Sons.loop("loot_chakra_flutuar_loop", { fadeIn: 1 });
    }
  };

  const carta = (p: PremioSorteado, i: number, naFileira: boolean) => {
    const moeda = p.tipo === "sryo" || p.tipo === "stoken" || p.tipo === "xp";
    const imgMoeda = MOEDA_IMG[p.tipo];
    const raro = ehRaro(p.raridade);
    const virada = viradas.has(i);
    return (
      <button
        type="button"
        className={`lbx-carta r-${p.raridade}${raro ? " forte" : ""}${virada ? " virada" : ""}${naFileira ? " na-fileira" : ""}`}
        style={{ "--rc": css(COR_RARIDADE[p.raridade]) } as CSSProperties}
        aria-label={`${textoPremio(p)}, ${ROTULO_RARIDADE[p.raridade]}. ${virada ? DESCRICAO[p.tipo] : "Toque para ver a descrição."}`}
        onClick={() =>
          !naFileira && performance.now() - (reveladaEm.current[i] ?? 0) < 450
            ? undefined
            : setViradas((v) => {
                const nv = new Set(v);
                if (nv.has(i)) nv.delete(i);
                else nv.add(i);
                return nv;
              })
        }
      >
        <span className="lbx-carta-gira">
          <span className="lbx-carta-face">
            <small className="lbx-carta-r">{ROTULO_RARIDADE[p.raridade]}</small>
            <span className="lbx-carta-ico" aria-hidden="true">
              {imgMoeda ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imgMoeda} alt="" className="lbx-carta-moeda" />
              ) : (
                ICONE[p.tipo]
              )}
            </span>
            <b className={`lbx-carta-n${raro ? " naruto" : ""}`}>
              {moeda ? (
                p.valor.toLocaleString("pt-BR")
              ) : raro ? (
                <NarutoText>{p.nome}</NarutoText>
              ) : (
                p.nome
              )}
            </b>
            <span className="lbx-carta-q">
              {p.tipo === "sryo"
                ? "S Ryō"
                : p.tipo === "stoken"
                  ? "S Token"
                  : p.tipo === "xp"
                    ? "XP"
                    : `× ${p.valor.toLocaleString("pt-BR")}`}
            </span>
            {naFileira ? <span className="lbx-carta-dica" aria-hidden="true">Toque p/ detalhes</span> : null}
          </span>
          <span className="lbx-carta-verso" aria-hidden="true">
            <small className="lbx-carta-r">{ROTULO_RARIDADE[p.raridade]}</small>
            <strong className="lbx-carta-verso-n">{textoPremio(p)}</strong>
            <span className="lbx-carta-verso-d">{DESCRICAO[p.tipo]}</span>
            <span className="lbx-carta-dica">Toque p/ voltar</span>
          </span>
        </span>
      </button>
    );
  };

  const conteudo = (
    <div
      ref={raiz}
      className={`lbx r-${cabecalho.raridade}${pausado ? " pausado" : ""}${calmo ? " calmo" : ""}${pronto ? " pronto" : ""}${resumo ? " com-resumo" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      tabIndex={-1}
      style={{ "--lbx-cor": css(corBase) } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === "Escape") onFechar();
      }}
      onPointerMove={mover}
      onPointerLeave={sair}
      onPointerDown={pularOrbita}
    >
      <div className="lbx-pedra" ref={pedra} aria-hidden="true" />
      <canvas className="lbx-canvas" ref={canvas} aria-hidden="true" />
      <div className="lbx-vinheta" aria-hidden="true" />
      {!calmo ? <div className="lbx-acende" aria-hidden="true" /> : null}

      <div ref={palco} className="lbx-palco">
        {!resumo ? (
          <header className="lbx-topo">
            <p className="lbx-sub">
              {ROTULO_RARIDADE[cabecalho.raridade]} · {total} {total === 1 ? "orb" : "orbs"} nesta lootbox
              {sobram > 0 ? ` · +${sobram} ${sobram === 1 ? "lootbox" : "lootboxes"} no inventário` : ""}
            </p>
            <h2 id={tituloId} className="lbx-titulo">
              <NarutoText>{cabecalho.nome}</NarutoText>
            </h2>
            <p className="lbx-dica" aria-live="polite">
              {erro
                ? ""
                : tudoAberto
                  ? "Todos os orbs abertos!"
                  : !pronto
                    ? "Toque para pular"
                    : calmo
                      ? "Toque num orb para revelar."
                      : `Toque ${toquesNecessarios}× ou segure cada orb`}
            </p>
          </header>
        ) : null}
        <button
          type="button"
          className="lbx-som"
          aria-pressed={som}
          aria-label={som ? "Desligar som" : "Ligar som"}
          onClick={alternarSom}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9H4z" />
            {som ? (
              <path
                d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
                className="onda"
              />
            ) : (
              <path d="M16 9l5 6M21 9l-5 6" className="onda" />
            )}
          </svg>
        </button>

        {erro ? (
          <div className="lbx-erro" role="alert">
            <p>{erro}</p>
            <button type="button" className="lbx-btn" onClick={onFechar}>
              Fechar
            </button>
          </div>
        ) : (
          <ul className="lbx-campo" aria-label="Esferas">
            {pos.map((p, i) => {
              const e = estados[i];
              const premio = resultado?.premios[i];
              const corEsf =
                e === "hesitando" && premio
                  ? css(COR_RARIDADE[premio.raridade])
                  : undefined;
              return (
                <li key={i}>
                  {e !== "revelada" ? (
                    <button
                      type="button"
                      ref={(el) => void (esfEl.current[i] = el)}
                      className={`lbx-esf${e === "estourando" ? " estoura" : ""}${e === "hesitando" ? " hesita" : ""}`}
                      style={{
                        width: p.d,
                        height: p.d,
                        ...(corEsf
                          ? ({ "--lbx-cor": corEsf } as CSSProperties)
                          : {}),
                      }}
                      aria-label={`Esfera ${i + 1}: toque ${Math.max(1, toquesNecessarios - toques[i])} vez(es) ou segure para quebrar`}
                      onPointerDown={(ev) => {
                        ev.stopPropagation();
                        apertar(i, ev);
                      }}
                      onPointerUp={(ev) => soltar(i, ev)}
                      onPointerCancel={() => {
                        const s = sim.current[i];
                        if (s) s.segurando = false;
                      }}
                      onClick={(ev) => {
                        // Teclado (Enter/Espaço) chega como clique sem ponteiro.
                        if (ev.detail === 0 && prontoRef.current) rachar(i);
                      }}
                      onContextMenu={(ev) => ev.preventDefault()}
                    >
                      <span
                        className="lbx-incl"
                        ref={(el) => void (inclEl.current[i] = el)}
                      >
                        <span
                          className="lbx-coroa"
                          ref={(el) => void (coroaEl.current[i] = el)}
                        >
                          <span className="lbx-coroa-fogo" />
                        </span>
                        <span className="lbx-nucleo">
                          <span className="lbx-redemoinho" />
                          <span
                            className="lbx-vaza"
                            style={{
                              opacity:
                                Math.min(1, toques[i] / toquesNecessarios) *
                                0.85,
                            }}
                          />
                          <svg
                            className="lbx-trincas"
                            viewBox="0 0 100 100"
                            aria-hidden="true"
                          >
                            {trincas[i].map((d, k) => (
                              <g key={k}>
                                <path d={d} className="lbx-tr-brilho" />
                                <path d={d} className="lbx-tr-linha" />
                              </g>
                            ))}
                          </svg>
                        </span>
                        <span className="lbx-aro" />
                        <svg
                          className="lbx-carga"
                          viewBox="0 0 40 40"
                          aria-hidden="true"
                        >
                          <circle
                            ref={(el) => void (anelEl.current[i] = el)}
                            cx="20"
                            cy="20"
                            r="18.5"
                            pathLength={100}
                          />
                        </svg>
                      </span>
                    </button>
                  ) : premio && !resumo ? (
                    <div
                      className="lbx-carta-pos"
                      style={{
                        left: p.x,
                        top: p.y,
                        width: Math.max(74, Math.min(124, p.d * 0.98)),
                      }}
                    >
                      {carta(premio, i, false)}
                    </div>
                  ) : null}
                  {raios?.i === i ? (
                    <span
                      key={raios.chave}
                      className="lbx-raios"
                      style={
                        {
                          left: p.x,
                          top: p.y,
                          "--rc": premio
                            ? css(COR_RARIDADE[premio.raridade])
                            : undefined,
                        } as CSSProperties
                      }
                      aria-hidden="true"
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {!erro && !resumo ? (
          <footer className="lbx-rodape">
            <button
              type="button"
              className="lbx-btn sec"
              onClick={revelarTudo}
              disabled={!resultado || tudoAberto}
            >
              {resultado ? "Revelar tudo" : "Abrindo…"}
            </button>
            <button
              type="button"
              className="lbx-btn fantasma"
              onClick={onFechar}
            >
              Fechar
            </button>
          </footer>
        ) : null}
      </div>

      <p className="sr" aria-live="assertive">
        {aviso}
      </p>

      {resumo && resultado ? (
        <div className="lbx-fim">
          <header className="lbx-fim-topo">
            <p className="lbx-fim-eyebrow">
              {cabecalho.nome} · {resultado.premios.length} {resultado.premios.length === 1 ? "orb aberto" : "orbs abertos"}
            </p>
            <h2 id={tituloId} className="lbx-fim-titulo">
              <NarutoText>Você ganhou</NarutoText>
            </h2>
            <span className="lbx-fim-linha" aria-hidden="true" />
          </header>

          <div
            className="lbx-fileira"
            ref={fileira}
            role="list"
            aria-label="Prêmios"
          >
            {resultado.premios.map((p, i) => (
              <div key={i} role="listitem" className="lbx-fileira-item">
                {carta(p, i, true)}
              </div>
            ))}
          </div>

          <section className="lbx-resumo" aria-label="Resumo e ações">
            <p className="lbx-resumo-nota">
              {resultado.premios.some((p) => p.tipo === "rp")
                ? "Prêmios de RP foram avisados à staff, que entrega no RP. O resto já está na sua conta."
                : "Tudo já está na sua conta."}{" "}
              Toque em qualquer card para ver a descrição.
            </p>
            <div className="lbx-rodape">
              {sobram > 0 && onAbrirOutra ? (
                <button
                  type="button"
                  className="lbx-btn destaque"
                  onClick={onAbrirOutra}
                  autoFocus
                >
                  Abrir próxima lootbox ({sobram})
                </button>
              ) : null}
              <button
                type="button"
                className={`lbx-btn${sobram > 0 && onAbrirOutra ? " sec" : ""}`}
                onClick={onFechar}
                autoFocus={!(sobram > 0 && onAbrirOutra)}
              >
                Fechar
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(conteudo, document.body) : conteudo;
}
