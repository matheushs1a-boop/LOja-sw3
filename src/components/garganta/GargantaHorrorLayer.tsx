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
const QTD_FRASES = 6;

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

  const lanternaOverlayRef = useRef<HTMLDivElement | null>(null);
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

  const ativo = dentroDaGarganta && !pathname?.startsWith("/admin");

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

  // Frases da parede: novas a cada visita; de vez em quando uma some e outra surge.
  useEffect(() => {
    if (!ativo) {
      setFrases([]);
      return;
    }
    // Sorteio só no navegador (localStorage), depois da montagem.
    const t0 = setTimeout(() => setFrases(sortearFrasesDaVisita(QTD_FRASES)), 0);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return () => clearTimeout(t0);
    let troca: ReturnType<typeof setTimeout> | null = null;
    let limpa: ReturnType<typeof setTimeout> | null = null;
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
      }, 14000 + Math.random() * 12000);
    };
    agendar();
    return () => {
      clearTimeout(t0);
      if (troca) clearTimeout(troca);
      if (limpa) clearTimeout(limpa);
    };
  }, [ativo]);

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

  // Fendas finas brancas aleatórias no fundo com tentáculos minúsculos se mexendo dentro
  useEffect(() => {
    if (!ativo) {
      setFendas([]);
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let spawnTimer: ReturnType<typeof setTimeout> | null = null;
    const removeTimers: ReturnType<typeof setTimeout>[] = [];
    let seq = 1;

    const agendar = () => {
      const wait = 5500 + Math.random() * 8500;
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
          setFendas((prev) => [...prev.slice(-2), nova]);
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
  }, [ativo]);

  // Sussurros fugazes próximos à lanterna ("mais perto", "você já pagou?", "fica")
  useEffect(() => {
    if (!ativo) {
      setSussurroCursor(null);
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;
    let seq = 1;

    const agendar = () => {
      const wait = 5200 + Math.random() * 7200;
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
  }, [ativo]);

  // LOOP ÚNICO requestAnimationFrame (lanterna + máscara secreta + olhos + cards sob luz + Dōjutsu + tentáculos)
  useEffect(() => {
    if (!ativo) {
      motorTentaculos.limparTudo();
      setOlhosTravados(false);
      setPresencaZonaIdx(null);
      return;
    }

    const cfgL = GARGANTA_ABISMO_CFG.lanterna;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isTouchDevice = "ontouchstart" in window || navigator.maxTouchPoints > 0;

    let alvoX = window.innerWidth * 0.5;
    let alvoY = window.innerHeight * 0.36;
    let curX = alvoX;
    let curY = alvoY;
    let mouseRealX = alvoX;
    let mouseRealY = alvoY;
    let interativoHover = false;
    curPosRef.current = { x: curX, y: curY };

    // Touch fade & wandering light
    let tocando = false;
    let ultimoToqueMs = 0;
    let forcaTouch = isTouchDevice ? 0.55 : 1;

    // Falha rápida da lanterna (80–200ms)
    let falhaAteMs = 0;
    let proximaFalhaMs =
      performance.now() +
      cfgL.falhaIntervaloMinMs +
      Math.random() * (cfgL.falhaIntervaloMaxMs - cfgL.falhaIntervaloMinMs);

    // Timers de ociosidade: olhos travam (3.2s) e Presença no fundo (20s+)
    let idleOlhosTimer: ReturnType<typeof setTimeout> | null = null;
    let idlePresencaTimer: ReturnType<typeof setTimeout> | null = null;

    // Dōjutsu Sem Dono: tempo sob a luz até piscar e fechar
    let dojutsuLuzMs = 0;
    let dojutsuFechadoAte = 0;
    let ultimoFrameMs = performance.now();
    let frameCount = 0;

    const armarOciosidade = () => {
      if (idleOlhosTimer) clearTimeout(idleOlhosTimer);
      if (idlePresencaTimer) clearTimeout(idlePresencaTimer);
      setOlhosTravados(false);
      setPresencaZonaIdx(null);

      idleOlhosTimer = setTimeout(() => {
        if (!document.hidden) setOlhosTravados(true);
      }, GARGANTA_ABISMO_CFG.olhos.idleFocoMs);

      // Presença que observa após 20s+ sem mexer o mouse (nunca no mesmo lugar 2x)
      idlePresencaTimer = setTimeout(() => {
        const p = prefsRef.current;
        if (document.hidden || reduced || !p.sustos || !p.sustoSilhueta) return;
        let idx = Math.floor(Math.random() * ZONAS_PRESENCA.length);
        if (idx === ultimaPresencaIdxRef.current) {
          idx = (idx + 1 + Math.floor(Math.random() * (ZONAS_PRESENCA.length - 1))) % ZONAS_PRESENCA.length;
        }
        ultimaPresencaIdxRef.current = idx;
        setPresencaZonaIdx(idx);
        gargantaAudio.criaturaRespirar(); // a Presença se aproxima do player parado
      }, GARGANTA_ABISMO_CFG.extras.presencaIdleMs);
    };

    const onPointerMove = (e: PointerEvent) => {
      const moveuPouco = Math.hypot(e.clientX - mouseRealX, e.clientY - mouseRealY) < 5;
      mouseRealX = e.clientX;
      mouseRealY = e.clientY;
      alvoX = e.clientX;
      alvoY = e.clientY;
      if (e.pointerType === "touch") {
        tocando = true;
        ultimoToqueMs = performance.now();
        forcaTouch = 1;
      }
      const target = e.target as HTMLElement | null;
      interativoHover = Boolean(
        target?.closest("a, button, input, select, textarea, .gg-card, [role='button']"),
      );
      if (!moveuPouco) {
        armarOciosidade();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      tocando = true;
      ultimoToqueMs = performance.now();
      forcaTouch = 1;
      alvoX = t.clientX;
      alvoY = t.clientY;
      mouseRealX = t.clientX;
      mouseRealY = t.clientY;
      armarOciosidade();
    };

    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      tocando = true;
      ultimoToqueMs = performance.now();
      alvoX = t.clientX;
      alvoY = t.clientY;
      mouseRealX = t.clientX;
      mouseRealY = t.clientY;
    };

    const onTouchEnd = () => {
      tocando = false;
      ultimoToqueMs = performance.now();
    };

    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || typeof el.getBoundingClientRect !== "function") return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      alvoX = r.left + r.width / 2;
      alvoY = r.top + r.height / 2;
      forcaTouch = 1;
    };

    const onWheel = () => {
      armarOciosidade();
    };

    armarOciosidade();
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerMove, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("focusin", onFocusIn, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });

    let rafId = 0;

    const frame = (agoraMs: number) => {
      if (document.hidden) {
        ultimoFrameMs = agoraMs;
        rafId = requestAnimationFrame(frame);
        return;
      }

      const dt = Math.min(60, Math.max(8, agoraMs - ultimoFrameMs));
      ultimoFrameMs = agoraMs;
      frameCount += 1;

      const tSeg = agoraMs / 1000;
      const prefs = prefsRef.current;

      // Mobile sem toque: apaga devagar e depois vaga suavemente sozinha
      if (isTouchDevice && !tocando) {
        const semToqueMs = agoraMs - ultimoToqueMs;
        if (semToqueMs < 2400) {
          forcaTouch = Math.max(0.18, 1 - semToqueMs / 2400);
        } else {
          forcaTouch = 0.56 + ruidoSuave1D(tSeg * 0.7) * 0.1;
          alvoX = window.innerWidth * (0.5 + 0.32 * Math.sin(tSeg * 0.37));
          alvoY = window.innerHeight * (0.45 + 0.26 * Math.cos(tSeg * 0.29));
        }
      }

      // Lerp ~0.15 para parecer lanterna na mão
      curX += (alvoX - curX) * cfgL.lerp;
      curY += (alvoY - curY) * cfgL.lerp;
      curPosRef.current.x = curX;
      curPosRef.current.y = curY;

      // Flicker orgânico com ruído + falhas de 80–200ms + apagão de 2s do easter egg "abismo"
      let fatorLuz = forcaTouch;
      const raioBaseDyn = prefs.raioLanterna;
      let raioAtual: number = raioBaseDyn;
      const emBlackoutAbismo = agoraMs < blackoutAteRef.current;

      if (emBlackoutAbismo) {
        fatorLuz = 0.02;
        raioAtual = 40;
      } else if (!reduced) {
        const n1 = ruidoSuave1D(tSeg * 6.5);
        const n2 = ruidoSuave1D(tSeg * 19.3 + 41.7) * 0.45;
        const flicker = (n1 + n2) * cfgL.flickerForca * Math.max(0.35, prefs.freqGlitch);
        raioAtual = Math.max(
          raioBaseDyn - 26,
          Math.min(raioBaseDyn + 24, raioBaseDyn + flicker * 80),
        );
        fatorLuz *= Math.max(0.65, 1 + flicker * 0.42);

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

      // 1) Atualiza camada de escuridão da lanterna
      const ov = lanternaOverlayRef.current;
      if (ov) {
        ov.style.opacity = "1";
        const centroOp = emBlackoutAbismo
          ? 0.99
          : Math.min(0.88, Math.max(0.08, 1 - 0.88 * fatorLuz));
        const foraOp = emBlackoutAbismo ? 0.99 : prefs.escuridao;
        const meioR = Math.round(raioAtual * 0.48);
        const fimR = Math.round(raioAtual);
        ov.style.background = `radial-gradient(circle ${fimR}px at ${curX.toFixed(1)}px ${curY.toFixed(1)}px, rgba(0,0,0,${centroOp.toFixed(2)}) 0%, rgba(0,0,0,${(centroOp + 0.22).toFixed(2)}) ${meioR}px, rgba(0,0,0,${foraOp.toFixed(2)}) 100%)`;
      }

      // 2) Atualiza máscara da camada secreta (só aparece onde a lanterna passa)
      const seg = segredosLayerRef.current;
      if (seg) {
        seg.style.opacity = String(Math.min(0.92, fatorLuz));
        const maskStr = `radial-gradient(circle ${Math.round(raioAtual * 0.96)}px at ${curX.toFixed(1)}px ${curY.toFixed(1)}px, rgba(0,0,0,1) 0%, rgba(0,0,0,0.55) 45%, transparent 100%)`;
        seg.style.maskImage = maskStr;
        seg.style.webkitMaskImage = maskStr;
      }

      // 2b) Libera clique no rosto escondido SOMENTE quando a lanterna ilumina ele
      const rostoBtn = rostoBtnRef.current;
      if (rostoBtn) {
        const rr = rostoBtn.getBoundingClientRect();
        const rcx = rr.left + rr.width / 2;
        const rcy = rr.top + rr.height / 2;
        const distR = Math.hypot(curX - rcx, curY - rcy);
        const iluminado = !emBlackoutAbismo && distR < raioAtual * 0.95;
        rostoBtn.style.pointerEvents = iluminado ? "auto" : "none";
        rostoBtn.style.opacity = iluminado ? "0.88" : "0";
      }

      // 3) Pontinho/brasa discreto do cursor
      const brasa = brasaRef.current;
      if (brasa) {
        brasa.style.transform = `translate3d(${mouseRealX.toFixed(1)}px, ${mouseRealY.toFixed(1)}px, 0)`;
        brasa.classList.toggle("is-hover", interativoHover);
        brasa.classList.toggle("is-falha", agoraMs < falhaAteMs || emBlackoutAbismo);
      }

      // 4) Rastreamento de todos os olhos laterais + olhos brancos da criatura do Hero
      for (let i = 0; i < olhosRefs.current.length; i++) {
        const el = olhosRefs.current[i];
        if (!el) continue;
        const pup = el.querySelector<SVGGElement>(".gg-pupila");
        if (!pup) continue;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const ang = Math.atan2(curY - cy, curX - cx);
        const dist = olhosTravadosRef.current
          ? 1
          : Math.min(1, Math.hypot(curX - cx, curY - cy) / 340);
        pup.setAttribute(
          "transform",
          `translate(${(Math.cos(ang) * 9.5 * dist).toFixed(1)}, ${(Math.sin(ang) * 5.2 * dist).toFixed(1)})`,
        );
      }

      const entOlhos = document.getElementById("ggEntOlhosReact");
      if (entOlhos) {
        // Com a fenda viva aberta (estágio 4+), os olhos são puxados para ela.
        const fenda = lerAlvoFenda();
        const f = fenda ? Math.min(1, Math.max(0, fenda.forca)) : 0;
        const olharX = fenda ? curX * (1 - f) + fenda.x * f : curX;
        const olharY = fenda ? curY * (1 - f) + fenda.y * f : curY;
        const nx = (olharX / Math.max(1, window.innerWidth) - 0.5) * 2;
        const ny = (olharY / Math.max(1, window.innerHeight) - 0.5) * 2;
        entOlhos.setAttribute("transform", `translate(${(nx * 5).toFixed(1)}, ${(ny * 3.5).toFixed(1)})`);
      }

      // 4b) Cards encolhendo sob a lanterna + Dōjutsu Sem Dono (a cada 2 frames, lê tudo antes de escrever para evitar layout thrashing)
      if (frameCount % 2 === 0 && !reduced) {
        const cards = document.querySelectorAll<HTMLElement>(".gg-loja .gg-card");
        const medicoes: {
          card: HTMLElement;
          cx: number;
          cy: number;
          w: number;
          h: number;
          sobLuz: boolean;
        }[] = [];
        cards.forEach((card) => {
          const r = card.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const sobLuz =
            !emBlackoutAbismo &&
            Math.hypot(curX - cx, curY - cy) < raioAtual + Math.min(r.width, r.height) * 0.35;
          medicoes.push({ card, cx, cy, w: r.width, h: r.height, sobLuz });
        });
        for (const { card, cx, cy, w, h, sobLuz } of medicoes) {
          card.classList.toggle("gg-sob-luz", sobLuz);

          // Tentáculos do card: direção do ponteiro e quão perto ele está (CSS faz o resto).
          const px = Math.max(-1, Math.min(1, (mouseRealX - cx) / (w / 2 + 90)));
          const py = Math.max(-1, Math.min(1, (mouseRealY - cy) / (h / 2 + 90)));
          const fora = Math.max(Math.abs(mouseRealX - cx) - w / 2, Math.abs(mouseRealY - cy) - h / 2);
          const perto = Math.max(0, Math.min(1, 1 - fora / 150));
          const antes = Number(card.dataset.ggPerto ?? "-1");
          if (Math.abs(antes - perto) > 0.02 || (perto > 0 && card.dataset.ggPx !== px.toFixed(2))) {
            card.dataset.ggPerto = perto.toFixed(2);
            card.dataset.ggPx = px.toFixed(2);
            card.style.setProperty("--gg-perto", perto.toFixed(2));
            card.style.setProperty("--gg-px", px.toFixed(2));
            card.style.setProperty("--gg-py", py.toFixed(2));
          }

          // Dōjutsu Sem Dono: olho do card segue cursor e fecha se ficar tempo demais sob luz
          if (card.dataset.ggDojutsu === "1") {
            const pup = card.querySelector<SVGGElement>(".gg-dojutsu-pupila");
            if (pup) {
              const ang = Math.atan2(curY - cy, curX - cx);
              const dist = Math.min(1, Math.hypot(curX - cx, curY - cy) / 260);
              pup.setAttribute(
                "transform",
                `translate(${(Math.cos(ang) * 6.5 * dist).toFixed(1)}, ${(Math.sin(ang) * 4.2 * dist).toFixed(1)})`,
              );
            }
            if (sobLuz && agoraMs > dojutsuFechadoAte) {
              dojutsuLuzMs += dt * 2;
              if (dojutsuLuzMs >= 2400) {
                dojutsuLuzMs = 0;
                dojutsuFechadoAte = agoraMs + 3400;
                card.classList.add("is-olho-fechado");
              }
            } else if (!sobLuz) {
              dojutsuLuzMs = Math.max(0, dojutsuLuzMs - dt);
            }
            if (dojutsuFechadoAte > 0 && agoraMs >= dojutsuFechadoAte) {
              dojutsuFechadoAte = 0;
              card.classList.remove("is-olho-fechado");
            }
          }
        }
      }

      // 5) Atualiza todos os canvases de tentáculos ativos no mesmo rAF!
      if (motorTentaculos.temAtivos()) {
        motorTentaculos.atualizar(agoraMs, mouseRealX, mouseRealY);
      }

      // 6) Quem pegou carona no loop único (ex.: fenda viva) desenha no mesmo frame.
      emitirTickGarganta(agoraMs);

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerMove);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("wheel", onWheel);
      if (idleOlhosTimer) clearTimeout(idleOlhosTimer);
      if (idlePresencaTimer) clearTimeout(idlePresencaTimer);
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

  const olhos = OLHOS_ESPALHADOS.filter((o) => o.nivelMin <= nivel);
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

      {/* Camada de escuridão fixa da "Lanterninha Fraca" cobrindo a tela inteira */}
      <div ref={lanternaOverlayRef} className="gg-lanterna-overlay" aria-hidden="true" />
      <div className="gg-vinheta-pesada" aria-hidden="true" />

      {/* Cursor customizado (brasa discreta) */}
      <div ref={brasaRef} className="gg-cursor-brasa" aria-hidden="true" />

    </>
  );
}
