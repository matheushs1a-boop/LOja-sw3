"use client";

import "./garganta-global.css";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { Countdown } from "@/components/Countdown";
import { CRIATURAS_GARGANTA } from "@/components/garganta/CriaturasGarganta";
import { SombraEntidade, avisarEntidadeGarganta } from "@/components/garganta/SombraEntidade";
import { FendaViva } from "@/components/garganta/FendaViva";
import { TextoCorrompido } from "@/components/garganta/TextoCorrompido";
import { ConteudoCardGarganta } from "@/components/garganta/ConteudoCardGarganta";
import "../../../public/garganta-entradas.css";
import "./mercado-negro.css";

const PainelAbismoStaff = dynamic(
  () => import("@/components/garganta/PainelAbismoStaff").then((m) => m.PainelAbismoStaff),
  { ssr: false },
);
const EditorItemGarganta = dynamic(
  () => import("@/components/garganta/EditorItemGarganta").then((m) => m.EditorItemGarganta),
  { ssr: false },
);
import { formatarRyo } from "@/lib/format";
import { RARIDADE_GARGANTA_LABEL, itemGargantaVisivel, moedasDoItem, precoNaMoeda } from "@/lib/garganta";
import {
  ABISMO_PREFS_EVENT,
  GARGANTA_ABISMO_CFG,
  carregarPrefsAbismo,
  salvarPrefsAbismo,
  type AbismoPrefs,
} from "@/lib/garganta-abismo-config";
import { gargantaAudio } from "@/lib/garganta-audio";
import { Sons } from "@/lib/sons";
import {
  dispararTentaculosCompraFullscreen,
  motorTentaculos,
} from "@/lib/garganta-tentaculos";
import type { GargantaItem, GargantaMoeda } from "@/types";
import { montarEntradasGarganta } from "../../../public/garganta-entradas";

const TITULO_MERCADORIAS = "MERCADORIAS PROIBIDAS DO SW3";

const ITEM_SECRETO_ABISMO: GargantaItem = {
  id: -666,
  nome: "Fragmento do Vazio Puro",
  descricao:
    "Só aparece para quem pronunciou o nome do abismo. Uma lasca de silêncio que nunca deveria estar à venda.",
  moeda: "sryo",
  preco: 666,
  estoque: 1,
  raridade: "epico",
  efeitoTexto: "frenetico",
  imagemUrl: null,
  ativo: true,
  ordem: -1,
  precoSryo: 666,
  precoStoken: null,
  categoria: "",
  limitePorPlayer: null,
  expiraEm: null,
  recompensa: false,
  arquivado: false,
};

function normalizarNome(txt: string): string {
  return txt
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Vitrine da Loja Negra (Mercado Negro da Garganta).
 * Substitui automaticamente a loja normal quando o jogador atravessa a rachadura negra.
 */
const ROTULO_MODO_ABISMO: Record<string, string> = {
  calmo: "CALMO",
  padrao: "PADRÃO",
  pesadelo: "PESADELO",
  custom: "PERSONALIZADO",
};

export function LojaNegraView() {
  const {
    gargantaConfig,
    gargantaItens,
    gargantaPreviewStaff,
    sairDaGarganta,
    comprarItemGarganta,
    salvarItemGarganta,
    excluirItemGarganta,
    saldo,
    saldoStoken,
    autenticado,
    isAdminPainel: isAdmin,
    usuarioAtual,
    mostrarToast,
    registrarSheetAberta,
  } = useApp();

  const [selecionado, setSelecionado] = useState<GargantaItem | null>(null);
  const [quantidade, setQuantidade] = useState(1);
  const [comprando, setComprando] = useState(false);
  // Trava síncrona: dois toques no mesmo frame passariam pelo estado.
  const comprandoRef = useRef(false);
  const [recibo, setRecibo] = useState<{
    itemNome: string;
    quantidade: number;
    total: number;
    moeda: "sryo" | "stoken";
    mensagem: string;
  } | null>(null);
  const [criaturaBannerIdx, setCriaturaBannerIdx] = useState(5);
  const [moedaCompra, setMoedaCompra] = useState<GargantaMoeda>("sryo");

  // Modo staff: criar/editar/duplicar/ocultar/arquivar itens aqui mesmo.
  const [editor, setEditor] = useState<{ item: GargantaItem | null } | null>(null);
  const [confirmandoArquivar, setConfirmandoArquivar] = useState<number | null>(null);
  const [ocupadoStaff, setOcupadoStaff] = useState<number | null>(null);

  // Depois de uma compra, os tentáculos do card apertam e se recolhem quando o modal fecha.
  const apertarAoFecharRef = useRef<number | null>(null);
  const [apertandoId, setApertandoId] = useState<number | null>(null);
  const [mentiraPreco, setMentiraPreco] = useState<{ id: number; texto: string } | null>(null);

  // Preferências do Abismo (salvas por usuário) + painel só staff
  const [prefs, setPrefs] = useState<AbismoPrefs>(() => carregarPrefsAbismo(usuarioAtual?.usuario));
  const [painelStaffAberto, setPainelStaffAberto] = useState(false);

  // Interações extras
  const [saldoGlitch, setSaldoGlitch] = useState<{ ryo: string; olho: boolean } | null>(null);
  const [batimentoRapido, setBatimentoRapido] = useState(false);
  const [mordidasFaminto, setMordidasFaminto] = useState(0);
  const [itemSecretoLiberado, setItemSecretoLiberado] = useState(false);

  // Título "MERCADORIAS PROIBIDAS DO SW3" com letras que caem/escorrem e se reescreve
  const [letrasCaindo, setLetrasCaindo] = useState<Set<number>>(new Set());
  const [tituloReescrevendo, setTituloReescrevendo] = useState<number | null>(null);

  // Botão de sair que foge 1 única vez no primeiro hover
  const [sairFugiuJa, setSairFugiuJa] = useState(false);
  const [sairOffset, setSairOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Pagamento ritual (hold-to-confirm ~1.5s)
  const [holdPct, setHoldPct] = useState(0);
  const [holdEscorrendo, setHoldEscorrendo] = useState(false);
  const holdRafRef = useRef<number>(0);
  const holdStartRef = useRef<number>(0);
  const holdAtivoRef = useRef<boolean>(false);

  // Montagem + timers soltos (escorrer do hold, botão que foge, tentáculos do toque):
  // tudo é limpo ao desmontar para não mexer em estado de componente morto.
  const montadoRef = useRef(false);
  const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const agendar = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
  }, []);
  useEffect(() => {
    montadoRef.current = true;
    const timers = timersRef.current;
    return () => {
      montadoRef.current = false;
      holdAtivoRef.current = false;
      if (holdRafRef.current) {
        cancelAnimationFrame(holdRafRef.current);
        holdRafRef.current = 0;
      }
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    };
  }, []);

  // Carrega preferências por usuário
  useEffect(() => {
    const carregadas = carregarPrefsAbismo(usuarioAtual?.usuario);
    setPrefs(carregadas);
    gargantaAudio.definirVolumeMaster(carregadas.volumeSom);
  }, [usuarioAtual?.usuario]);

  const atualizarPrefs = useCallback(
    (next: AbismoPrefs) => {
      setPrefs(next);
      salvarPrefsAbismo(usuarioAtual?.usuario, next);
      gargantaAudio.definirVolumeMaster(next.volumeSom);
    },
    [usuarioAtual?.usuario],
  );

  useEffect(() => {
    const onPrefs = (e: Event) => {
      const detail = (e as CustomEvent<AbismoPrefs>).detail;
      if (detail) setPrefs(detail);
    };
    window.addEventListener(ABISMO_PREFS_EVENT, onPrefs);
    return () => window.removeEventListener(ABISMO_PREFS_EVENT, onPrefs);
  }, []);

  // Escuta easter egg "abismo" no teclado
  useEffect(() => {
    const onSegredo = () => {
      if (prefs.itemSecretoAtivo) {
        setItemSecretoLiberado(true);
      }
    };
    window.addEventListener("sw3-abismo-segredo-desbloqueado", onSegredo);
    return () => window.removeEventListener("sw3-abismo-segredo-desbloqueado", onSegredo);
  }, [prefs.itemSecretoAtivo]);

  // Alterna sutilmente a criatura nas sombras do fundo do banner
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) {
        setCriaturaBannerIdx((i) => (i + 1) % CRIATURAS_GARGANTA.length);
      }
    }, 8500);
    return () => clearInterval(id);
  }, []);

  // Saldo instável (treme e mostra valor errado + símbolo Ryō vira olho por 1 instante)
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || prefs.freqGlitch <= 0.05) return;

    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;
    const glitches = ["-666", "0", "???", "666.666", "999.999"];
    const agendar = () => {
      const fator = 1 / Math.max(0.35, prefs.freqGlitch);
      const wait = (4800 + Math.random() * 6800) * fator;
      t1 = setTimeout(() => {
        if (!document.hidden) {
          setSaldoGlitch({
            ryo: glitches[Math.floor(Math.random() * glitches.length)],
            olho: true,
          });
          t2 = setTimeout(() => setSaldoGlitch(null), 165);
        }
        agendar();
      }, wait);
    };
    agendar();
    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [prefs.freqGlitch]);

  // Título "MERCADORIAS PROIBIDAS DO SW3" perde letras que caem/escorrem e depois se reescreve
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || prefs.freqGlitch <= 0.05) return;

    let tCiclo: ReturnType<typeof setTimeout> | null = null;
    let tReesc: ReturnType<typeof setTimeout> | null = null;
    let tStep: ReturnType<typeof setTimeout> | null = null;

    const agendar = () => {
      const fator = 1 / Math.max(0.35, prefs.freqGlitch);
      const wait = (7000 + Math.random() * 7500) * fator;
      tCiclo = setTimeout(() => {
        if (!document.hidden) {
          const indices = Array.from(TITULO_MERCADORIAS)
            .map((ch, idx) => (ch === " " ? -1 : idx))
            .filter((idx) => idx >= 0);
          const qtd = 4 + Math.floor(Math.random() * 4);
          const escolhidos = new Set<number>();
          for (let i = 0; i < qtd; i++) {
            escolhidos.add(indices[Math.floor(Math.random() * indices.length)]);
          }
          setLetrasCaindo(escolhidos);

          tReesc = setTimeout(() => {
            setLetrasCaindo(new Set());
            let cursor = 0;
            const passo = () => {
              cursor += 1;
              setTituloReescrevendo(cursor);
              if (cursor < TITULO_MERCADORIAS.length) {
                tStep = setTimeout(passo, 34);
              } else {
                setTituloReescrevendo(null);
              }
            };
            passo();
          }, 1150);
        }
        agendar();
      }, wait);
    };

    agendar();
    return () => {
      if (tCiclo) clearTimeout(tCiclo);
      if (tReesc) clearTimeout(tReesc);
      if (tStep) clearTimeout(tStep);
    };
  }, [prefs.freqGlitch]);

  // Rolagem pesada (leve inércia no wheel, respeita reduced-motion e modal aberto)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    let vel = 0;
    let raf = 0;

    const loop = () => {
      if (Math.abs(vel) < 0.35 || document.hidden) {
        vel = 0;
        raf = 0;
        return;
      }
      window.scrollBy(0, vel);
      vel *= 0.86;
      raf = requestAnimationFrame(loop);
    };

    const onWheel = (e: WheelEvent) => {
      if (selecionado || painelStaffAberto || editor || e.ctrlKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(".gg-modal, .gg-staff-painel, .gg-editor")) return;
      vel = Math.max(-28, Math.min(28, vel + e.deltaY * 0.14));
      if (!raf) raf = requestAnimationFrame(loop);
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [editor, painelStaffAberto, selecionado]);

  // Player vê só o que está à venda; a staff vê também os ocultos e vencidos (marcados).
  const itensAtivos = useMemo(() => {
    const base = isAdmin
      ? gargantaItens.filter((it) => !it.arquivado)
      : gargantaItens.filter((it) => itemGargantaVisivel(it));
    if (itemSecretoLiberado && prefs.itemSecretoAtivo) {
      return [ITEM_SECRETO_ABISMO, ...base];
    }
    return base;
  }, [gargantaItens, isAdmin, itemSecretoLiberado, prefs.itemSecretoAtivo]);
  const arquivados = useMemo(
    () => (isAdmin ? gargantaItens.filter((it) => it.arquivado) : []),
    [gargantaItens, isAdmin],
  );
  const categoriasExistentes = useMemo(
    () => [...new Set(gargantaItens.map((it) => it.categoria).filter(Boolean))].sort(),
    [gargantaItens],
  );

  // Identifica o item faminto ("Pão" ou fallback para o item ativo mais barato)
  const idItemFaminto = useMemo(() => {
    const pao = itensAtivos.find((it) => normalizarNome(it.nome) === "pao");
    if (pao) return pao.id;
    const ordenados = [...itensAtivos]
      .filter((it) => it.id > 0)
      .sort((a, b) => a.preco - b.preco);
    return ordenados[0]?.id ?? null;
  }, [itensAtivos]);

  // Preços "mentem" por um instante (??? ou 666) e voltam ao valor real
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || itensAtivos.length === 0 || prefs.freqGlitch <= 0.05) return;

    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;
    const mentiras = ["???", "666", "000", "???"];
    const agendar = () => {
      const fator = 1 / Math.max(0.35, prefs.freqGlitch);
      const wait =
        (GARGANTA_ABISMO_CFG.glitch.precoMentiraMinMs +
          Math.random() *
            (GARGANTA_ABISMO_CFG.glitch.precoMentiraMaxMs -
              GARGANTA_ABISMO_CFG.glitch.precoMentiraMinMs)) *
        fator;
      t1 = setTimeout(() => {
        if (!document.hidden && itensAtivos.length > 0) {
          const alvo = itensAtivos[Math.floor(Math.random() * itensAtivos.length)];
          const texto = mentiras[Math.floor(Math.random() * mentiras.length)];
          setMentiraPreco({ id: alvo.id, texto });
          t2 = setTimeout(
            () => setMentiraPreco(null),
            GARGANTA_ABISMO_CFG.glitch.precoMentiraDuracaoMs,
          );
        }
        agendar();
      }, wait);
    };
    agendar();
    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [itensAtivos, prefs.freqGlitch]);

  const vitrine = useRef<HTMLElement>(null);
  const revelados = useRef(new Set<string>());
  useEffect(() => montarEntradasGarganta(vitrine.current, revelados.current), [itensAtivos]);

  // Tentáculos param de balançar fora da tela.
  useEffect(() => {
    const raiz = vitrine.current;
    if (!raiz || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entradas) => {
        for (const en of entradas) en.target.classList.toggle("gg-tent-fora", !en.isIntersecting);
      },
      { rootMargin: "120px" },
    );
    raiz.querySelectorAll(".gg-card").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [itensAtivos]);

  // Compra feita: ao fechar o modal, o card é apertado pelos próprios tentáculos.
  useEffect(() => {
    if (selecionado || apertarAoFecharRef.current === null) return;
    const id = apertarAoFecharRef.current;
    apertarAoFecharRef.current = null;
    setApertandoId(id);
    gargantaAudio.tocarCapturaAbismo(); // tentáculos apertando o card
    agendar(() => setApertandoId((x) => (x === id ? null : x)), 1600);
  }, [agendar, selecionado]);

  const expiraMs = useMemo(() => {
    if (!gargantaConfig.expiraEm) return null;
    const ms = new Date(gargantaConfig.expiraEm).getTime();
    return Number.isNaN(ms) ? null : ms;
  }, [gargantaConfig.expiraEm]);

  const cancelarHold = useCallback((escorrer: boolean) => {
    holdAtivoRef.current = false;
    if (holdRafRef.current) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = 0;
    }
    if (escorrer) {
      setHoldEscorrendo(true);
      agendar(() => {
        setHoldEscorrendo(false);
        setHoldPct(0);
      }, 480);
    } else {
      setHoldEscorrendo(false);
      setHoldPct(0);
    }
  }, [agendar]);

  // Modal aberto ou compra em andamento: avisa o app para não recarregar a página
  // quando o jogador volta para a aba no meio do pacto.
  const modalOuCompraAtivo = Boolean(selecionado) || comprando;
  useEffect(() => {
    if (!modalOuCompraAtivo) return;
    return registrarSheetAberta();
  }, [modalOuCompraAtivo, registrarSheetAberta]);

  // Com o fundo inerte, o foco do card clicado se perde: leva o foco para o modal
  // e devolve ao elemento de origem ao fechar.
  const modalRef = useRef<HTMLDivElement>(null);
  const modalAberto = Boolean(selecionado);
  useEffect(() => {
    if (!modalAberto) return;
    const origem = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modalRef.current?.querySelector<HTMLElement>(".gg-modal-x")?.focus({ preventScroll: true });
    return () => {
      // Espera o shell sair do `inert` (próximo render do app) antes de devolver o foco.
      if (!montadoRef.current) return;
      agendar(() => {
        if (origem?.isConnected) origem.focus({ preventScroll: true });
      }, 60);
    };
  }, [agendar, modalAberto]);

  // ESC fecha o modal
  useEffect(() => {
    if (!selecionado) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !comprando) {
        cancelarHold(false);
        setSelecionado(null);
        setRecibo(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancelarHold, comprando, selecionado]);

  const abrirItem = (item: GargantaItem) => {
    cancelarHold(false);
    setSelecionado(item);
    setQuantidade(1);
    setRecibo(null);
    setMoedaCompra(moedasDoItem(item)[0] ?? item.moeda);
  };

  // Ferramentas da staff no card
  const duplicarItem = (item: GargantaItem) =>
    setEditor({ item: { ...item, id: -1, nome: `${item.nome} (cópia)`.slice(0, 80), ativo: false, arquivado: false } });
  const alternarOculto = async (item: GargantaItem) => {
    setOcupadoStaff(item.id);
    let res: Awaited<ReturnType<typeof salvarItemGarganta>>;
    try {
      res = await salvarItemGarganta({ ...item, id: item.id, ativo: !item.ativo });
    } catch {
      mostrarToast("Falha de conexão. Confira a internet e tente de novo.", { erro: true });
      return;
    } finally {
      setOcupadoStaff(null);
    }
    if (!res.ok) mostrarToast(res.erro ?? "Não foi possível mudar.", { erro: true });
  };
  const arquivarItem = async (item: GargantaItem) => {
    setOcupadoStaff(item.id);
    let res: Awaited<ReturnType<typeof salvarItemGarganta>>;
    try {
      res = await excluirItemGarganta(item.id);
    } catch {
      mostrarToast("Falha de conexão. Confira a internet e tente de novo.", { erro: true });
      return;
    } finally {
      setOcupadoStaff(null);
    }
    setConfirmandoArquivar(null);
    if (!res.ok) mostrarToast(res.erro ?? "Não foi possível arquivar.", { erro: true });
  };
  const restaurarItem = async (item: GargantaItem) => {
    setOcupadoStaff(item.id);
    let res: Awaited<ReturnType<typeof salvarItemGarganta>>;
    try {
      res = await salvarItemGarganta({ ...item, id: item.id, arquivado: false, ativo: false });
    } catch {
      mostrarToast("Falha de conexão. Confira a internet e tente de novo.", { erro: true });
      return;
    } finally {
      setOcupadoStaff(null);
    }
    if (!res.ok) mostrarToast(res.erro ?? "Não foi possível restaurar.", { erro: true });
    else mostrarToast(`"${item.nome}" voltou, oculto. Mostre quando quiser.`);
  };

  const precoSelecionado = selecionado ? (precoNaMoeda(selecionado, moedaCompra) ?? selecionado.preco) : 0;
  const moedaSelecionada: GargantaMoeda = selecionado
    ? moedasDoItem(selecionado).includes(moedaCompra)
      ? moedaCompra
      : selecionado.moeda
    : "sryo";

  const confirmarCompra = useCallback(async () => {
    if (!selecionado || comprando || comprandoRef.current) return;
    comprandoRef.current = true;
    setComprando(true);
    gargantaAudio.definirComprando(true);
    try {
      // Efeito dramático: tela escurece e tentáculos saem de TODAS as bordas (~1s)
      if (prefs.sustos && prefs.sustoCompraTentaculos) {
        gargantaAudio.tocarCapturaAbismo();
        await dispararTentaculosCompraFullscreen();
      }

      if (selecionado.id === ITEM_SECRETO_ABISMO.id) {
        gargantaAudio.tocarPacto();
        avisarEntidadeGarganta({
          expressao: "sorriso",
          fala: "o abismo aceitou sua oferta... leve o fragmento antes que acorde.",
          duracaoMs: 5200,
        });
        setRecibo({
          itemNome: selecionado.nome,
          quantidade,
          total: selecionado.preco * quantidade,
          moeda: selecionado.moeda,
          mensagem: "o abismo aceitou sua oferta.",
        });
        mostrarToast("O abismo aceitou sua oferta...");
        return;
      }

      const res = await comprarItemGarganta(selecionado, quantidade, moedaSelecionada);
      if (!res.ok) {
        Sons.tocar(/saldo/i.test(res.mensagem ?? "") ? "loja_saldo_insuficiente" : "ui_erro");
        mostrarToast(res.mensagem ?? "A fenda recusou seu pagamento.", { erro: true });
        return;
      }
      gargantaAudio.tocarPacto();
      avisarEntidadeGarganta({
        expressao: "sorriso",
        fala: `negócio fechado... "${selecionado.nome}" agora é seu. para sempre.`,
        duracaoMs: 5000,
      });
      apertarAoFecharRef.current = selecionado.id;
      setRecibo({
        itemNome: selecionado.nome,
        quantidade,
        total: precoSelecionado * quantidade,
        moeda: moedaSelecionada,
        mensagem: "o abismo aceitou sua oferta.",
      });
      mostrarToast("O abismo aceitou sua oferta...");
    } catch {
      mostrarToast(
        "Não foi possível confirmar a compra. Confira seu saldo antes de tentar de novo.",
        { erro: true },
      );
    } finally {
      comprandoRef.current = false;
      gargantaAudio.definirComprando(false);
      setComprando(false);
      cancelarHold(false);
    }
  }, [
    cancelarHold,
    comprarItemGarganta,
    comprando,
    moedaSelecionada,
    mostrarToast,
    precoSelecionado,
    prefs.sustoCompraTentaculos,
    prefs.sustos,
    quantidade,
    selecionado,
  ]);

  const iniciarHoldConfirm = (podeComprar: boolean) => {
    if (!podeComprar || comprando || holdAtivoRef.current) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      void confirmarCompra();
      return;
    }
    setHoldEscorrendo(false);
    holdAtivoRef.current = true;
    holdStartRef.current = performance.now();
    const dur = GARGANTA_ABISMO_CFG.extras.holdConfirmMs;

    const tick = (agora: number) => {
      if (!holdAtivoRef.current || !montadoRef.current) return;
      const pct = Math.min(100, ((agora - holdStartRef.current) / dur) * 100);
      setHoldPct(pct);
      if (pct >= 100) {
        holdAtivoRef.current = false;
        holdRafRef.current = 0;
        if (montadoRef.current) void confirmarCompra();
      } else {
        holdRafRef.current = requestAnimationFrame(tick);
      }
    };
    holdRafRef.current = requestAnimationFrame(tick);
  };

  const soltarHoldConfirm = () => {
    if (!holdAtivoRef.current) return;
    cancelarHold(true);
  };

  // Botão "Fechar os olhos e sair" foge 1 única vez no primeiro hover
  const onHoverSair = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (sairFugiuJa || !prefs.sustos || !prefs.sustoBotaoFoge) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    const dy = e.clientY < r.top + r.height / 2 ? 8 : -8;
    setSairFugiuJa(true);
    setSairOffset({ x: 0, y: dy });
    avisarEntidadeGarganta({
      expressao: "sorriso",
      fala: "já quer ir embora? ...só mais um segundo.",
      duracaoMs: 2800,
    });
    agendar(() => setSairOffset({ x: 0, y: 0 }), 1400);
  };

  const podeComprarModal =
    Boolean(selecionado) &&
    !comprando &&
    (selecionado?.id === ITEM_SECRETO_ABISMO.id || autenticado) &&
    !(selecionado && selecionado.estoque !== null && selecionado.estoque <= 0) &&
    Boolean(
      selecionado &&
        (moedaSelecionada === "stoken" ? saldoStoken : saldo) >= precoSelecionado * quantidade,
    );

  return (
    <section
      ref={vitrine}
      className={`gg-loja gg-batimento-ativo${batimentoRapido ? " is-batimento-rapido" : ""}`}
      aria-labelledby="gg-titulo"
    >
      {/* Banner principal rasgado da Garganta */}
      <header className="gg-hero">
        <div className="gg-hero-bg" aria-hidden="true">
          {/* Criatura única sutil que varia lentamente nas sombras do banner */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={criaturaBannerIdx}
            src={CRIATURAS_GARGANTA[criaturaBannerIdx]}
            alt=""
            className="gg-hero-criatura-sutil"
          />
          <div className="gg-hero-fade" />
          {/* Gotas/fios de tinta preta viva escorrendo do topo do hero */}
          <svg className="gg-hero-gotas" viewBox="0 0 1200 90" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 0 H1200 V8 C1140 12 1134 54 1128 54 C1122 54 1118 12 1040 10 C960 8 955 72 949 72 C943 72 938 12 840 10 C740 10 734 48 729 48 C724 48 718 10 610 8 C510 8 504 82 498 82 C492 82 486 12 370 10 C270 10 264 62 258 62 C252 62 248 12 140 10 C82 10 76 42 71 42 C66 42 60 10 0 8 Z" fill="#000000" />
            <circle className="gg-gota-queda g1" cx="258" cy="64" r="3.2" fill="#050505" stroke="rgba(242,238,228,0.65)" strokeWidth="1" />
            <circle className="gg-gota-queda g2" cx="498" cy="80" r="3.6" fill="#050505" stroke="rgba(242,238,228,0.65)" strokeWidth="1" />
            <circle className="gg-gota-queda g3" cx="949" cy="70" r="3" fill="#050505" stroke="rgba(242,238,228,0.65)" strokeWidth="1" />
          </svg>
        </div>

        <div className="gg-hero-in">
          <div className="gg-hero-top">
            <span className="gg-selo-abismo">
              <span className="gg-ponto-vivo" aria-hidden="true" />
              <span className="gg-selo-txt">SW3 · MERCADO NEGRO · SAÍDAS TRANCADAS</span>
              {gargantaPreviewStaff ? <span className="gg-selo-previa">(PRÉVIA STAFF)</span> : null}
            </span>

            <div className="gg-hero-acoes">
              {isAdmin ? (
                <button
                  type="button"
                  className="gg-btn-abismo gg-btn-staff-abismo"
                  onClick={() => setPainelStaffAberto(true)}
                  title="Painel Staff: Intensidade do Abismo"
                >
                  ⚙ ABISMO ({ROTULO_MODO_ABISMO[prefs.modo] ?? prefs.modo.toUpperCase()})
                </button>
              ) : null}
              <button
                type="button"
                className="gg-btn-sair"
                style={{
                  transform: `translate(${sairOffset.x}px, ${sairOffset.y}px)`,
                  transition: "transform 0.22s cubic-bezier(.2,.9,.3,1)",
                }}
                onMouseEnter={onHoverSair}
                onClick={sairDaGarganta}
              >
                ✕ Fechar os olhos · Sair
              </button>
            </div>
          </div>

          {/* Entidade de sombra com fendas luminosas */}
          <SombraEntidade />

          <h1 id="gg-titulo" className="gg-titulo">
            <TextoCorrompido
              texto={gargantaConfig.titulo || "A GARGANTA"}
              modo={gargantaConfig.intensidade === "abismo" ? "frenetico" : "borrado"}
              velocidadeMs={135}
            />
          </h1>

          {gargantaConfig.subtitulo ? (
            <p className="gg-subtitulo">{gargantaConfig.subtitulo}</p>
          ) : null}

          <div className="gg-hero-meta">
            <span
              className={saldoGlitch ? "gg-saldo-instavel" : undefined}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}
            >
              SEU SALDO:
              {saldoGlitch?.olho ? (
                <svg
                  className="sryo-ic gg-saldo-olho"
                  viewBox="0 0 24 24"
                  width={18}
                  height={18}
                  aria-hidden="true"
                >
                  <path d="M2 12 Q12 4 22 12 Q12 20 2 12 Z" fill="#ede9e0" />
                  <circle cx="12" cy="12" r="3.6" fill="#050505" />
                </svg>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/arte/s-ryo.webp" alt="" aria-hidden="true" className="sryo-ic" width={18} height={18} />
              )}
              <b>{saldoGlitch ? saldoGlitch.ryo : formatarRyo(saldo)}</b> <small>S Ryō</small> ·
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/arte/s-token.webp" alt="" aria-hidden="true" className="sryo-ic" width={18} height={18} />
              <b>{formatarRyo(saldoStoken)}</b> <small>S Token</small>
            </span>
            {expiraMs ? (
              <span className="gg-timer">
                A FENDA FECHA EM <b><Countdown alvoMs={expiraMs} /></b>
              </span>
            ) : (
              <span className="gg-timer">A FENDA PERMANECE ABERTA... POR ENQUANTO</span>
            )}
          </div>
        </div>

        {/* Fenda viva: racha e abre com o tempo de aba visível (canvas procedural). */}
        <FendaViva />
      </header>

      {/* Grade de itens proibidos do Mercado Negro — título com letras que caem/escorrem */}
      <div className="gg-sec-h">
        <h2 className="gg-titulo-escorre" aria-label={TITULO_MERCADORIAS}>
          {Array.from(TITULO_MERCADORIAS).map((ch, idx) => {
            const caindo = letrasCaindo.has(idx);
            const ocultoReesc = tituloReescrevendo !== null && idx >= tituloReescrevendo;
            return (
              <span
                key={idx}
                aria-hidden="true"
                className={`gg-letra-sec${caindo ? " is-caindo" : ""}${ocultoReesc ? " is-oculto" : ""}`}
              >
                {ch === " " ? "\u00A0" : ch}
              </span>
            );
          })}
        </h2>
        <span className="gg-linha-rasgada" aria-hidden="true" />
        {isAdmin ? (
          <button type="button" className="gg-btn-criar" onClick={() => setEditor({ item: null })}>
            + Criar item
          </button>
        ) : null}
      </div>

      {itensAtivos.length === 0 ? (
        <div className="gg-vazio">
          <p className="gg-vazio-t">
            <TextoCorrompido texto="NADA RESTA NO ABISMO" modo="frenetico" />
          </p>
          <p>As prateleiras negras estão vazias. Apenas olhos te devolvem o olhar.</p>
          {isAdmin ? (
            <button type="button" className="gg-btn-criar" onClick={() => setEditor({ item: null })}>
              + Criar o primeiro item
            </button>
          ) : null}
        </div>
      ) : (
        <div className="gg-grid-poca">
          <div className="gg-poca-base" aria-hidden="true" />
          <div className="gg-grid">
            {itensAtivos.map((item, idx) => {
              const ilimitado = item.estoque === null;
              const esgotado = !ilimitado && (item.estoque ?? 0) <= 0;
              const mentira = mentiraPreco?.id === item.id ? mentiraPreco.texto : null;
              const ehDojutsu = normalizarNome(item.nome).includes("dojutsu");
              const ehFaminto = item.id === idItemFaminto;
              const ehSecreto = item.id === ITEM_SECRETO_ABISMO.id;
              const foraDaVitrine = !ehSecreto && !itemGargantaVisivel(item);

              const card = (
                <button
                  key={item.id}
                  type="button"
                  data-gg-entrada={item.id}
                  data-gg-raridade={item.raridade}
                  data-gg-sinal={item.efeitoTexto}
                  data-gg-dojutsu={ehDojutsu ? "1" : undefined}
                  style={{ ["--gg-stagger-delay" as string]: `${idx * 80}ms` }}
                  className={`gg-card gg-card-vivo gg-card-sobe-poca gg-rar-${item.raridade} gg-ef-${item.efeitoTexto}${esgotado ? " is-out" : ""}${ehSecreto ? " gg-card-secreto" : ""}${apertandoId === item.id ? " gg-tent-aperta" : ""}`}
                  onMouseEnter={(e) => {
                    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    motorTentaculos.ativar(e.currentTarget, item.raridade, reduced);
                    gargantaAudio.tocarHoverItem(item.efeitoTexto === "frenetico");
                    gargantaAudio.tocarTentaculoUmido();
                    if (item.raridade === "epico") setBatimentoRapido(true);
                    if (ehFaminto) setMordidasFaminto((m) => Math.min(5, m + 1));
                    avisarEntidadeGarganta({
                      expressao: item.efeitoTexto === "frenetico" ? "arregalado" : "cerrado",
                      fala:
                        item.efeitoTexto === "frenetico"
                          ? "cuidado com o que não consegue ler... ele ainda respira."
                          : `interessado em "${item.nome}"...? o preço não é só moeda.`,
                      duracaoMs: 3200,
                    });
                  }}
                  onMouseLeave={(e) => {
                    motorTentaculos.desativar(e.currentTarget);
                    if (item.raridade === "epico") setBatimentoRapido(false);
                  }}
                  onTouchStart={(e) => {
                    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    motorTentaculos.ativar(e.currentTarget, item.raridade, reduced);
                    gargantaAudio.tocarTentaculoUmido();
                    if (ehFaminto) setMordidasFaminto((m) => Math.min(5, m + 1));
                  }}
                  onTouchEnd={(e) => {
                    const el = e.currentTarget;
                    agendar(() => motorTentaculos.desativar(el), 700);
                  }}
                  onClick={() => {
                    gargantaAudio.tocarHoverItem(true);
                    avisarEntidadeGarganta({
                      expressao: "inclinado",
                      fala: "vai selar o pacto... ou vai recuar?",
                      duracaoMs: 4000,
                    });
                    abrirItem(item);
                  }}
                >
                  <ConteudoCardGarganta
                    item={item}
                    mentira={mentira}
                    ehDojutsu={ehDojutsu}
                    ehSecreto={ehSecreto}
                    mordidas={ehFaminto && mordidasFaminto > 0 ? <MordidasFaminto n={mordidasFaminto} /> : null}
                  />
                </button>
              );

              if (!isAdmin || ehSecreto) return card;
              const ocupado = ocupadoStaff === item.id;
              return (
                <div key={item.id} className={`gg-card-casca${foraDaVitrine ? " is-oculto" : ""}`}>
                  {foraDaVitrine ? (
                    <span className="gg-staff-marca">
                      {!item.ativo ? "OCULTO" : "VENCIDO"} · SÓ STAFF
                    </span>
                  ) : null}
                  {card}
                  <div className="gg-staff-ferr" role="group" aria-label={`Ferramentas da staff: ${item.nome}`}>
                    <button type="button" disabled={ocupado} onClick={() => setEditor({ item })}>
                      Editar
                    </button>
                    <button type="button" disabled={ocupado} onClick={() => duplicarItem(item)}>
                      Duplicar
                    </button>
                    <button type="button" disabled={ocupado} onClick={() => void alternarOculto(item)}>
                      {item.ativo ? "Ocultar" : "Mostrar"}
                    </button>
                    {confirmandoArquivar === item.id ? (
                      <>
                        <p className="gg-staff-confirma">Excluir? Ele é arquivado: quem comprou não perde nada.</p>
                        <button type="button" className="perigo" disabled={ocupado} onClick={() => void arquivarItem(item)}>
                          Sim, excluir
                        </button>
                        <button type="button" disabled={ocupado} onClick={() => setConfirmandoArquivar(null)}>
                          Não
                        </button>
                      </>
                    ) : (
                      <button type="button" className="perigo" disabled={ocupado} onClick={() => setConfirmandoArquivar(item.id)}>
                        Excluir
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal sombrio de compra / pagamento ritual (hold-to-confirm 1.5s).
          Vai para o <body> via portal: o app marca o shell como `inert` enquanto o modal
          está aberto (registrarSheetAberta), e o .gg-loja animado com transform prendia o
          "position: fixed" dentro da seção. zIndex 4 = mesmo nível do shell na Garganta,
          para o toast e as camadas de horror continuarem por cima como antes. */}
      {selecionado ? createPortal(
        <div
          className="gg-modal-back"
          ref={modalRef}
          style={{ zIndex: 4 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="gg-modal-titulo"
          onClick={(e) => {
            if (e.target === e.currentTarget && !comprando) {
              cancelarHold(false);
              setSelecionado(null);
              setRecibo(null);
            }
          }}
        >
          <div className="gg-modal">
            <button
              type="button"
              className="gg-modal-x"
              onClick={() => {
                if (comprando) return;
                cancelarHold(false);
                setSelecionado(null);
                setRecibo(null);
              }}
              aria-label="Fechar"
            >
              ✕
            </button>

            {recibo ? (
              <div className="gg-recibo">
                {/* Olho que pisca uma vez confirmando o pacto */}
                <svg className="gg-recibo-olho" viewBox="0 0 120 60" fill="none" aria-hidden="true">
                  <path d="M8 30 Q60 4 112 30 Q60 56 8 30 Z" fill="#ede9e0" stroke="#050505" strokeWidth="2.5" />
                  <circle cx="60" cy="30" r="11" fill="#050505" />
                  <circle cx="56" cy="26" r="3" fill="#ffffff" />
                </svg>
                <p className="gg-recibo-tag">PACTO REGISTRADO</p>
                <h3 id="gg-modal-titulo" className="gg-modal-h3">
                  <TextoCorrompido texto={recibo.itemNome} modo={selecionado.efeitoTexto} />
                </h3>
                <p className="gg-recibo-txt">o abismo aceitou sua oferta</p>
                <div className="gg-recibo-dados">
                  <span>Quantidade: <b>{recibo.quantidade}x</b></span>
                  <span>
                    Pago:{" "}
                    <b style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={recibo.moeda === "stoken" ? "/arte/s-token.webp" : "/arte/s-ryo.webp"}
                        alt=""
                        aria-hidden="true"
                        className="sryo-ic"
                        width={16}
                        height={16}
                      />
                      {formatarRyo(recibo.total)}{" "}
                      {recibo.moeda === "stoken" ? "S Token" : "S Ryō"}
                    </b>
                  </span>
                </div>
                <p className="gg-recibo-aviso">
                  Uma nota secreta foi deixada para a staff entregar este item na sua próxima cena.
                </p>
                <button
                  type="button"
                  className="gg-btn-pacto"
                  onClick={() => {
                    setSelecionado(null);
                    setRecibo(null);
                  }}
                >
                  Voltar às sombras
                </button>
              </div>
            ) : (
              <>
                <p className="gg-modal-rar">
                  {RARIDADE_GARGANTA_LABEL[selecionado.raridade]} · MERCADO NEGRO SW3
                </p>
                <h3 id="gg-modal-titulo" className="gg-modal-h3">
                  <TextoCorrompido
                    texto={selecionado.nome}
                    modo={selecionado.efeitoTexto}
                  />
                </h3>

                {selecionado.imagemUrl ? (
                  <div className="gg-modal-img-wrap">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={selecionado.imagemUrl} alt={selecionado.nome} />
                  </div>
                ) : null}

                <p className="gg-modal-desc">
                  <TextoCorrompido
                    texto={selecionado.descricao || "Os registros deste objeto foram rasgados."}
                    modo={selecionado.efeitoTexto === "frenetico" ? "borrado" : selecionado.efeitoTexto}
                  />
                </p>

                {moedasDoItem(selecionado).length > 1 ? (
                  <fieldset className="gg-modal-moedas">
                    <legend>Pagar com</legend>
                    {moedasDoItem(selecionado).map((m) => (
                      <label key={m}>
                        <input
                          type="radio"
                          name="gg-moeda"
                          value={m}
                          checked={moedaSelecionada === m}
                          disabled={comprando}
                          onChange={() => setMoedaCompra(m)}
                        />
                        {formatarRyo(precoNaMoeda(selecionado, m) ?? 0)} {m === "stoken" ? "S Token" : "S Ryō"}
                      </label>
                    ))}
                  </fieldset>
                ) : null}
                {selecionado.limitePorPlayer ? (
                  <p className="gg-modal-limite">O abismo entrega no máximo {selecionado.limitePorPlayer} deste por alma.</p>
                ) : null}

                <div className="gg-modal-calc">
                  <div className="gg-modal-qtd">
                    <label htmlFor="gg-qtd">Quantidade</label>
                    <div className="gg-qtd-ctrl">
                      <button
                        type="button"
                        onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                        disabled={quantidade <= 1 || comprando}
                      >
                        −
                      </button>
                      <input
                        id="gg-qtd"
                        type="number"
                        min={1}
                        max={
                          selecionado.estoque === null
                            ? 10
                            : Math.max(1, Math.min(10, selecionado.estoque))
                        }
                        value={quantidade}
                        onChange={(e) => {
                          const max =
                            selecionado.estoque === null
                              ? 10
                              : Math.max(1, Math.min(10, selecionado.estoque));
                          const n = Math.max(1, Math.min(max, Number(e.target.value) || 1));
                          setQuantidade(n);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const max =
                            selecionado.estoque === null
                              ? 10
                              : Math.max(1, Math.min(10, selecionado.estoque));
                          setQuantidade((q) => Math.min(max, q + 1));
                        }}
                        disabled={
                          comprando ||
                          (selecionado.estoque !== null && quantidade >= selecionado.estoque) ||
                          quantidade >= 10
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="gg-modal-total">
                    <span>Custo do pacto</span>
                    <strong style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={moedaSelecionada === "stoken" ? "/arte/s-token.webp" : "/arte/s-ryo.webp"}
                        alt=""
                        aria-hidden="true"
                        className="sryo-ic"
                        width={18}
                        height={18}
                      />
                      {formatarRyo(precoSelecionado * quantidade)}{" "}
                      {moedaSelecionada === "stoken" ? "S Token" : "S Ryō"}
                    </strong>
                  </div>
                </div>

                {!autenticado && selecionado.id !== ITEM_SECRETO_ABISMO.id ? (
                  <p className="gg-modal-erro">
                    Entre com o Discord para realizar trocas na Garganta.
                  </p>
                ) : selecionado.estoque !== null && selecionado.estoque <= 0 ? (
                  <p className="gg-modal-erro">
                    Este objeto já foi devorado. Não há mais estoque.
                  </p>
                ) : (moedaSelecionada === "stoken" ? saldoStoken : saldo) < precoSelecionado * quantidade ? (
                  <p className="gg-modal-erro">
                    Saldo insuficiente ({formatarRyo(moedaSelecionada === "stoken" ? saldoStoken : saldo)}{" "}
                    {moedaSelecionada === "stoken" ? "S Token" : "S Ryō"} disponíveis).
                  </p>
                ) : null}

                <div className="gg-modal-acoes">
                  <button
                    type="button"
                    className="gg-btn-cancel"
                    disabled={comprando}
                    onClick={() => {
                      cancelarHold(false);
                      setSelecionado(null);
                    }}
                  >
                    Recuar
                  </button>

                  {/* Botão Pagamento Ritual: segurar por ~1.5s com anel de tinta preta */}
                  <button
                    type="button"
                    className={`gg-btn-pacto gg-btn-ritual${holdPct > 0 ? " is-segurando" : ""}${holdEscorrendo ? " is-escorrendo" : ""}`}
                    disabled={!podeComprarModal}
                    onPointerDown={() => iniciarHoldConfirm(podeComprarModal)}
                    onPointerUp={soltarHoldConfirm}
                    onPointerLeave={soltarHoldConfirm}
                    onPointerCancel={soltarHoldConfirm}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        // Sempre bloqueia o clique nativo do teclado (inclusive repetições
                        // de tecla), para Enter segurado não pular o ritual.
                        e.preventDefault();
                        if (!e.repeat) iniciarHoldConfirm(podeComprarModal);
                      }
                    }}
                    onClick={(e) => {
                      // Clique "sintético" (leitor de tela, acesso por voz/switch) não tem como
                      // segurar: detail === 0 confirma direto. Mouse/toque seguem no segurar.
                      if (e.detail !== 0) return;
                      if (!podeComprarModal || comprando || holdAtivoRef.current) return;
                      void confirmarCompra();
                    }}
                    onKeyUp={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        soltarHoldConfirm();
                      }
                    }}
                  >
                    <span
                      className="gg-ritual-tinta"
                      style={{ width: `${holdPct.toFixed(1)}%` }}
                      aria-hidden="true"
                    />
                    <svg className="gg-ritual-anel" viewBox="0 0 28 28" aria-hidden="true">
                      <circle cx="14" cy="14" r="11" fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="2.8" />
                      <circle
                        cx="14"
                        cy="14"
                        r="11"
                        fill="none"
                        stroke="#050505"
                        strokeWidth="3.2"
                        strokeDasharray={69.12}
                        strokeDashoffset={69.12 * (1 - holdPct / 100)}
                        transform="rotate(-90 14 14)"
                      />
                    </svg>
                    <span className="gg-ritual-lbl">
                      {comprando
                        ? "Selando no abismo..."
                        : holdPct > 0
                          ? `Ofertando... ${Math.round(holdPct)}%`
                          : "Segure 1.5s · Selar Pacto"}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body,
      ) : null}

      {arquivados.length > 0 ? (
        <details className="gg-arquivados">
          <summary>Arquivados ({arquivados.length}) · só staff</summary>
          <ul>
            {arquivados.map((it) => (
              <li key={it.id}>
                <span>{it.nome}</span>
                <span className="gg-staff-ferr">
                  <button type="button" disabled={ocupadoStaff === it.id} onClick={() => void restaurarItem(it)}>
                    Restaurar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {isAdmin && editor ? (
        <EditorItemGarganta inicial={editor.item} categorias={categoriasExistentes} onFechar={() => setEditor(null)} />
      ) : null}

      {/* Painel Staff "Intensidade do Abismo" */}
      {isAdmin ? (
        <PainelAbismoStaff
          aberto={painelStaffAberto}
          onFechar={() => setPainelStaffAberto(false)}
          prefs={prefs}
          onAtualizar={atualizarPrefs}
        />
      ) : null}
    </section>
  );
}

/** Item faminto ("Pão" ou o mais barato): mordidas que se acumulam a cada aproximação. */
function MordidasFaminto({ n }: { n: number }) {
  const borda = { fill: "#030303", stroke: "rgba(242,238,228,0.45)", strokeWidth: 1.2 };
  return (
    <svg className="gg-mordidas-svg" viewBox="0 0 220 300" preserveAspectRatio="none" aria-hidden="true">
      {n >= 1 ? <path d="M180 0 C176 18 192 24 202 36 C210 46 216 42 220 52 L220 0 Z" {...borda} /> : null}
      {n >= 2 ? <path d="M0 110 C18 114 28 128 22 146 C18 158 26 168 16 178 C8 186 2 184 0 192 Z" {...borda} /> : null}
      {n >= 3 ? <path d="M140 300 C148 282 164 274 176 282 C188 268 206 272 220 260 L220 300 Z" {...borda} /> : null}
      {n >= 4 ? <path d="M0 0 L52 0 C44 16 32 14 26 28 C18 38 10 34 0 46 Z" {...borda} /> : null}
      {n >= 5 ? <path d="M220 130 C196 138 184 156 196 172 C182 188 196 206 220 212 Z" {...borda} stroke="rgba(242,238,228,0.5)" strokeWidth={1.3} /> : null}
    </svg>
  );
}
