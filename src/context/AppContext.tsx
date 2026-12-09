"use client";

import { Sons } from "@/lib/sons";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import {
  CHAVE_GARGANTA_DENTRO,
  estaGargantaAtiva,
  GARGANTA_CONFIG_PADRAO,
  rotuloAbaGarganta,
  sortearLocalGarganta,
} from "@/lib/garganta";
import { avisarEntidadeGarganta } from "@/lib/garganta-eventos";

let audioModuloPromise: Promise<typeof import("@/lib/garganta-audio")> | null = null;
function carregarGargantaAudio() {
  if (!audioModuloPromise) {
    // Se o pedaço de áudio não baixar (rede instável), tenta de novo na próxima vez.
    audioModuloPromise = import("@/lib/garganta-audio").catch((erro) => {
      audioModuloPromise = null;
      throw erro;
    });
  }
  return audioModuloPromise;
}
import {
  carregarGargantaAction,
  comprarItemGargantaAction,
  excluirItemGargantaAction,
  salvarConfigGargantaAction,
  salvarItemGargantaAction,
} from "@/app/admin/garganta/actions";
import { CACHE_PAGINA_MS, INTERVALO_SYNC_MS, mesclarDados, PAUSA_MINIMA_SYNC_MS } from "@/lib/sincronizacao";
import { formatarRyo, STATUS_NOTA_META } from "@/lib/format";
import {
  aplicarTemaNoDocumento,
  lerTemaSalvo,
  salvarTemaUsuario,
  TEMA_PADRAO,
} from "@/lib/tema";
import { normalizarCorHex } from "@/lib/tema/paleta";
import { comprarItem as comprarItemAction, validarCupom as validarCupomAction, type CompraConcluida } from "@/app/loja/actions";
import {
  ajustarRyo as ajustarRyoAction,
  criarNotaJogador as criarNotaAction,
  mudarStatusNota as mudarStatusNotaAction,
} from "@/app/admin/actions";
import { salvarTema as salvarTemaAction } from "@/app/ajustes/actions";
import { publicarMural as publicarMuralAction } from "@/app/mural/actions";
import type { ConfigAnuncioMural } from "@/lib/mural";
import type {
  CorTemaHex,
  EstadoToast,
  EventoAgenda,
  GargantaAbaAlvo,
  GargantaConfig,
  GargantaItem,
  GargantaMoeda,
  InitialAppData,
  ItemInventario,
  ItemLoja,
  JogadorPerfil,
  ModoTema,
  MoedaCompra,
  NivelAdaptacao,
  PreferenciasTema,
  RegistroAuditoria,
  StatusNota,
  TipoPostMural,
  ToastAcao,
  TransacaoRyo,
} from "@/types";

export interface NovoPostInput {
  tipo: TipoPostMural;
  titulo: string;
  texto: string;
  config?: ConfigAnuncioMural;
  /** Só para avisos: true = Avisos da Staff (o banco recusa se não for staff). */
  deStaff?: boolean;
}

export type SalvarItemInput = Omit<ItemLoja, "id" | "slug"> & {
  id?: number;
  slug?: string;
};

type CamposGarganta0048 = "precoSryo" | "precoStoken" | "categoria" | "limitePorPlayer" | "expiraEm" | "recompensa" | "arquivado";
/** Os campos da 0048 são opcionais: o painel /admin/garganta antigo não os envia. */
export type SalvarGargantaItemInput = Omit<GargantaItem, "id" | CamposGarganta0048> &
  Partial<Pick<GargantaItem, CamposGarganta0048>> & {
    id?: number | null;
  };

const CHAVE_MODO_STAFF = "sw3-modo-staff-v1";
const CHAVE_CUPOM_ATIVO = "sw3-cupom-ativo-v1";

export type TransicaoGargantaEstado = "idle" | "abrindo" | "fechando";

interface AppContextValue {
  catalogoIndisponivel: boolean;
  /** Supabase não configurado ou fora do ar: as telas mostram o aviso em vez de dados. */
  bancoIndisponivel: boolean;
  autenticado: boolean;
  /** Modo Staff ligado (DONO, ADM ou staff). Mostra as ferramentas de edição do site. */
  isAdmin: boolean;
  /** Modo Staff ligado por DONO/ADM: libera também Garganta, missões e o painel /admin. */
  isAdminPainel: boolean;
  /** Cargo DONO, ADM ou staff: pode ligar o Modo Staff. */
  podeUsarStaff: boolean;
  /** Cargo DONO ou ADM: entra no painel /admin. O cargo staff não entra. */
  podeAcessarPainel: boolean;
  /** Liga/desliga o Modo Staff (botão do topo). */
  alternarModoStaff: () => void;
  usuarioAtual: JogadorPerfil | null;
  saldo: number;
  saldoStoken: number;

  // Sistema de temas (#RRGGBB livre conforme 0006_tema_livre.sql)
  tema: PreferenciasTema;
  definirModoTema: (mode: ModoTema) => void;
  definirCorTema: (corHex: CorTemaHex, persistirAgora?: boolean) => void;
  definirKana: (ativo: boolean) => void;
  definirNivelTema: (nivel: NivelAdaptacao) => void;
  restaurarTemaPadrao: () => void;

  // Dados da loja / perfil / staff
  itens: ItemLoja[];
  inventario: ItemInventario[];
  extrato: TransacaoRyo[];
  jogadores: JogadorPerfil[];
  auditoria: RegistroAuditoria[];
  eventos: EventoAgenda[];
  vendasHoje: number;
  notasPendentesCount: number;
  /** Hidrata lista de jogadores e vendas quando a staff entra em /admin/*. */
  hidratarDadosStaff: (dados: { jogadores: JogadorPerfil[]; vendasHoje: number }) => void;
  temMissaoAtiva: boolean;
  setTemMissaoAtiva: (ativa: boolean) => void;
  relatosPendentesCount: number;
  setRelatosPendentesCount: (qtd: number) => void;
  eventoFimMs: number;

  // Cupom e compra
  cupomAtivo: string;
  descontoCupom: number;
  aplicarCupom: (codigo: string) => Promise<{ ok: boolean; erro?: string }>;
  executarCompra: (
    item: ItemLoja,
    quantidade?: number,
    chave?: string,
    moeda?: MoedaCompra,
    /** Só com moeda "misto": parte do total paga em S Token. */
    pagoStoken?: number,
  ) => Promise<{ ok: boolean; mensagem?: string; compra?: CompraConcluida }>;

  // Ações de Mural / Staff (sempre por RPC no Supabase)
  criarPostMural: (
    input: NovoPostInput,
  ) => Promise<{ ok: boolean; erro?: string; id?: string }>;
  ajustarRyoComDesfazer: (
    jogadorId: string,
    quantidade: number,
    sinal: 1 | -1,
    motivo: string,
  ) => Promise<{ ok: boolean; erro?: string }>;
  adicionarNotaJogador: (
    jogadorId: string,
    texto: string,
  ) => Promise<{ ok: boolean; erro?: string }>;
  alterarStatusNota: (
    jogadorId: string,
    notaId: string,
    status: StatusNota,
  ) => Promise<void>;

  // Garganta — Mercado Negro
  gargantaConfig: GargantaConfig;
  gargantaItens: GargantaItem[];
  gargantaTabelaAusente: boolean;
  dentroDaGarganta: boolean;
  gargantaPreviewStaff: boolean;
  transicaoGarganta: TransicaoGargantaEstado;
  notificarBloqueioGarganta: (destino?: string) => void;
  entrarNaGarganta: (opcoes?: { previewStaff?: boolean }) => void;
  sairDaGarganta: () => void;
  salvarConfigGarganta: (
    proxima: GargantaConfig,
    opcoes?: { novoSpawn?: boolean; mensagem?: string },
  ) => Promise<{ ok: boolean; erro?: string }>;
  spawnarGargantaAleatoria: (opcoes?: {
    abaForcada?: GargantaAbaAlvo | null;
    duracaoMinutos?: number | null;
  }) => Promise<{ ok: boolean; config?: GargantaConfig; erro?: string }>;
  selarGarganta: () => Promise<{ ok: boolean; erro?: string }>;
  salvarItemGarganta: (
    input: SalvarGargantaItemInput,
  ) => Promise<{ ok: boolean; erro?: string; item?: GargantaItem; aviso?: string }>;
  excluirItemGarganta: (id: number) => Promise<{ ok: boolean; erro?: string }>;
  comprarItemGarganta: (
    item: GargantaItem,
    quantidade?: number,
    moeda?: GargantaMoeda,
  ) => Promise<{ ok: boolean; mensagem?: string }>;

  // Controle de fundo inerte para BottomSheet / ModalCompra
  fundoInerte: boolean;
  registrarSheetAberta: () => () => void;

  // Toast global (com suporte a botão Desfazer e pausa no hover/foco)
  toast: EstadoToast;
  mostrarToast: (
    mensagem: string,
    opcoes?: { erro?: boolean; acao?: ToastAcao; duracaoMs?: number; som?: boolean },
  ) => void;
  pausarToast: () => void;
  retomarToast: () => void;
  fecharToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const ERRO_GARGANTA_AUSENTE =
  "A Garganta ainda não foi instalada no banco. Peça à staff para rodar a migration da Garganta.";

export function AppProvider({
  initialData: dadosServidor,
  children,
}: {
  initialData?: InitialAppData | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [initialData, setInitialData] = useState(dadosServidor);

  // Navegação/revalidação do Next traz dados novos do servidor
  const versaoServidorRef = useRef(0);
  useEffect(() => {
    versaoServidorRef.current += 1;
    setInitialData(dadosServidor);
  }, [dadosServidor]);

  const sheetsAbertasRef = useRef(0);
  const ultimoRefreshAbaRef = useRef(0);
  const ultimoPathnameRef = useRef(pathname);
  // Quando cada página do site foi vista pela última vez (para saber se veio do cache do navegador).
  const vistasRef = useRef<Map<string, number>>(new Map());
  // Vira true quando o jogador digita em algum campo da página. Enquanto houver rascunho,
  // voltar para a aba atualiza os dados sem recarregar (para não apagar o que foi digitado).
  const rascunhoRef = useRef(false);
  const pedirSyncRef = useRef<(() => void) | null>(null);

  // Sincronização automática com o banco (edições no Supabase e do bot Iro):
  // aviso do Realtime (migration 0016) na hora + releitura em segundo plano ao voltar de outra aba
  // (sem recarregar a página: a tela continua na hora e os dados novos entram por cima).
  const sincronizar = Boolean(dadosServidor);
  useEffect(() => {
    if (!sincronizar) return;
    let ativo = true;
    let ocupado = false;
    let pendente = false;
    let ultima = Date.now();
    let ultimaVolta = ultima;
    let agendado: ReturnType<typeof setTimeout> | null = null;
    // ETag da última leitura aplicada; só vale enquanto o Next não trouxer dados novos.
    let etag: string | null = null;
    let versaoEtag = -1;

    const buscar = async () => {
      if (!ativo || ocupado || document.visibilityState !== "visible") return;
      ocupado = true;
      pendente = false;
      ultima = Date.now();
      const versao = versaoServidorRef.current;
      try {
        const r = await fetch("/api/sincronizar", {
          cache: "no-store",
          headers: etag && versaoEtag === versao ? { "If-None-Match": etag } : undefined,
          signal: AbortSignal.timeout(INTERVALO_SYNC_MS),
        });
        // 304: nada mudou desde a última leitura; a tela já está certa.
        if (r.status === 304) return;
        if (!r.ok) throw new Error("Sincronização indisponível");
        const novo = (await r.json()) as InitialAppData;
        if (!ativo) return;
        // Chegou dado do servidor enquanto esta leitura estava no caminho: descarta e relê.
        if (versao !== versaoServidorRef.current) {
          pendente = true;
          return;
        }
        setInitialData((atual) => (atual ? mesclarDados(atual, novo) : atual));
        etag = r.headers.get("ETag");
        versaoEtag = versao;
      } catch {
        if (ativo && versao === versaoServidorRef.current) {
          // Mantém os dados existentes e sinaliza a falha até a próxima leitura.
          etag = null;
          setInitialData((atual) => atual && !atual.leituraFalhou ? { ...atual, leituraFalhou: true } : atual);
        }
      } finally {
        ocupado = false;
        if (pendente) pedir();
      }
    };
    // Junta avisos seguidos e espalha as leituras de quem está com o site aberto.
    const pedir = () => {
      pendente = true;
      if (!ativo || ocupado || agendado || document.visibilityState !== "visible") return;
      const espera =
        Math.max(0, PAUSA_MINIMA_SYNC_MS - (Date.now() - ultima)) + Math.random() * 300;
      agendado = setTimeout(() => {
        agendado = null;
        void buscar();
      }, espera);
    };
    pedirSyncRef.current = pedir;
    const aoVoltar = () => {
      if (document.visibilityState !== "visible") return;
      const agora = Date.now();
      // O navegador pode emitir visibilitychange e focus para a mesma volta.
      if (agora - ultimaVolta < 1500) return;
      ultimaVolta = agora;
      if (
        sheetsAbertasRef.current === 0 &&
        !rascunhoRef.current &&
        !ocupado &&
        !agendado &&
        !pendente &&
        agora - ultimoRefreshAbaRef.current > 2500
      ) {
        ultimoRefreshAbaRef.current = agora;
        ultima = agora;
        router.refresh();
      } else if (pendente || agora - ultima > 1500) {
        pedir();
      }
    };
    let realtimeConectado = false;
    const timer = setInterval(() => {
      if (!document.hidden && !realtimeConectado) void buscar();
    }, INTERVALO_SYNC_MS);
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);

    let desligarCanal = () => {};
    try {
      const supabase = createBrowserSupabase();
      if (!supabase) throw new Error("sem Supabase");
      let jaConectou = false;
      const canal = supabase
        .channel("loja-sw3")
        .on("broadcast", { event: "mudou" }, pedir)
        // Ao reconectar depois de queda, relê: avisos podem ter sido perdidos.
        // Na 1ª conexão logo após SSR o dado inicial já está fresco.
        .subscribe((status) => {
          realtimeConectado = status === "SUBSCRIBED";
          if (status === "SUBSCRIBED") {
            if (jaConectou) pedir();
            jaConectou = true;
          }
        });
      desligarCanal = () => void supabase.removeChannel(canal);
    } catch {
      // Realtime opcional: a releitura periódica continua.
    }

    return () => {
      ativo = false;
      pedirSyncRef.current = null;
      clearInterval(timer);
      if (agendado) clearTimeout(agendado);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
      desligarCanal();
    };
  }, [router, sincronizar]);

  useEffect(() => {
    const marcar = (e: Event) => {
      const alvo = e.target;
      if (
        alvo instanceof HTMLTextAreaElement ||
        alvo instanceof HTMLSelectElement ||
        (alvo instanceof HTMLInputElement && !["checkbox", "radio", "color", "range"].includes(alvo.type))
      ) {
        rascunhoRef.current = true;
      }
    };
    const limpar = () => {
      rascunhoRef.current = false;
    };
    document.addEventListener("input", marcar, true);
    document.addEventListener("submit", limpar, true);
    return () => {
      document.removeEventListener("input", marcar, true);
      document.removeEventListener("submit", limpar, true);
    };
  }, []);

  useEffect(() => {
    rascunhoRef.current = false;
  }, [pathname]);

  // Ao trocar de aba dentro do site (Loja, Eventos, Mural, Meu Ninja, Staff...):
  // - página nova ou vista há mais de 30 s: a navegação já trouxe ela fresca do servidor;
  // - página vista há pouco: aparece na hora pelo cache do navegador (staleTimes no
  //   next.config) e é relida em segundo plano, sem esperar.
  // Ao reaproveitar uma página, o refresh também atualiza os dados do topo.
  useEffect(() => {
    if (!sincronizar) return;
    const agora = Date.now();
    const vistaEm = vistasRef.current.get(pathname);
    vistasRef.current.set(pathname, agora);
    if (ultimoPathnameRef.current === pathname) return;
    ultimoPathnameRef.current = pathname;
    ultimoRefreshAbaRef.current = agora;
    if (vistaEm !== undefined && agora - vistaEm < CACHE_PAGINA_MS) {
      router.refresh();
    } else {
      pedirSyncRef.current?.();
    }
  }, [pathname, router, sincronizar]);

  const autenticado = Boolean(initialData?.autenticado);
  const [tema, setTema] = useState<PreferenciasTema>(
    initialData?.temaInicial ?? TEMA_PADRAO,
  );
  const [itens, setItens] = useState<ItemLoja[]>(
    initialData?.itens ?? [],
  );
  const [inventario, setInventario] = useState<ItemInventario[]>(
    initialData?.inventario ?? [],
  );
  const [extrato, setExtrato] = useState<TransacaoRyo[]>(
    initialData?.extrato ?? [],
  );
  const [jogadores, setJogadores] = useState<JogadorPerfil[]>(
    initialData?.jogadores ?? [],
  );
  const [usuarioServer, setUsuarioServer] = useState<JogadorPerfil | null>(
    initialData?.usuarioAtual ?? null,
  );
  const [auditoria, setAuditoria] = useState<RegistroAuditoria[]>(
    initialData?.auditoria ?? [],
  );
  const eventos: EventoAgenda[] = useMemo(() => initialData?.eventos ?? [], [initialData?.eventos]);
  const [vendasHoje, setVendasHoje] = useState<number>(initialData?.vendasHoje ?? 0);
  const [cupomAtivo, setCupomAtivo] = useState("");
  const [descontoCupom, setDescontoCupom] = useState(0);

  // Restaura cupom salvo na sessão SOMENTE após revalidar no servidor (impede reuso indevido após recarregar).
  useEffect(() => {
    if (!autenticado) return;
    let ativo = true;
    let salvo = "";
    try {
      salvo = (window.sessionStorage.getItem(CHAVE_CUPOM_ATIVO) ?? "").trim().toUpperCase();
    } catch {
      salvo = "";
    }
    if (!salvo) return;
    void validarCupomAction(salvo).then((res) => {
      if (!ativo) return;
      if (res.ok) {
        setCupomAtivo(res.data.codigo);
        setDescontoCupom(res.data.desconto_pct);
      } else {
        setCupomAtivo("");
        setDescontoCupom(0);
        try {
          window.sessionStorage.removeItem(CHAVE_CUPOM_ATIVO);
        } catch {
          // ignore
        }
      }
    }).catch(() => {
      // Falha de rede: mantém o cupom salvo para revalidar na próxima carga.
    });
    return () => {
      ativo = false;
    };
  }, [autenticado]);

  const fimEvento = new Date(eventos.find((e) => e.ativo && e.fimIso)?.fimIso ?? "").getTime();
  const eventoFimMs = Number.isNaN(fimEvento) ? 0 : fimEvento;

  const [sheetsAbertas, setSheetsAbertas] = useState(0);
  const [temMissaoAtiva, setTemMissaoAtiva] = useState(false);
  const [relatosPendentesCount, setRelatosPendentesCount] = useState(0);

  // Estado da Garganta (Mercado Negro)
  const [gargantaConfig, setGargantaConfig] = useState<GargantaConfig>(
    initialData?.garganta?.config ?? GARGANTA_CONFIG_PADRAO,
  );
  const [gargantaItens, setGargantaItens] = useState<GargantaItem[]>(
    initialData?.garganta?.itens ?? [],
  );
  const [gargantaTabelaAusente, setGargantaTabelaAusente] = useState<boolean>(
    Boolean(initialData?.garganta?.tabelaAusente),
  );
  const [dentroDaGarganta, setDentroDaGarganta] = useState<boolean>(false);
  const [gargantaPreviewStaff, setGargantaPreviewStaff] = useState<boolean>(false);
  const [transicaoGarganta, setTransicaoGarganta] =
    useState<TransicaoGargantaEstado>("idle");
  const transicaoTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const [toast, setToast] = useState<EstadoToast>({
    mensagem: "",
    erro: false,
    visivel: false,
  });

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastRestanteRef = useRef<number>(5000);
  const toastInicioRef = useRef<number>(0);
  const temaSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sincroniza quando o servidor revalida dados no modo Supabase
  useEffect(() => {
    if (!initialData) return;
    setItens(initialData.itens);
    setInventario(initialData.inventario);
    setExtrato(initialData.extrato);
    // Jogadores e auditoria são carregados sob demanda em /admin/*: não zera se já hidratados.
    if (!initialData.autenticado) {
      setJogadores([]);
      setAuditoria([]);
      setVendasHoje(0);
    } else {
      if (initialData.jogadores.length > 0) setJogadores(initialData.jogadores);
      if (initialData.auditoria.length > 0) setAuditoria(initialData.auditoria);
      if (initialData.vendasHoje > 0) setVendasHoje(initialData.vendasHoje);
    }
    setUsuarioServer(initialData.usuarioAtual);
    if (initialData.garganta && !initialData.garganta.tabelaAusente) {
      setGargantaConfig(initialData.garganta.config);
      setGargantaItens(initialData.garganta.itens);
      setGargantaTabelaAusente(false);
    } else if (initialData.garganta?.tabelaAusente) {
      setGargantaTabelaAusente(true);
    }
  }, [initialData]);

  const hidratarDadosStaff = useCallback(
    (dados: { jogadores: JogadorPerfil[]; vendasHoje: number }) => {
      setJogadores(dados.jogadores);
      setVendasHoje(dados.vendasHoje);
    },
    [],
  );

  // Reabre a Garganta se o jogador recarregou a página lá dentro (só estado da aba)
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(CHAVE_GARGANTA_DENTRO) === "1") {
        setDentroDaGarganta(true);
      }
    } catch {
      // ignore
    }
  }, []);

  // Sincronização em tempo real via Supabase Realtime quando tabelas existem
  useEffect(() => {
    if (gargantaTabelaAusente) return;
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    let ativo = true;
    const recarregar = () => {
      void carregarGargantaAction().then((res) => {
        if (!ativo || !res.ok) return;
        if (res.data.tabelaAusente) {
          setGargantaTabelaAusente(true);
          return;
        }
        setGargantaConfig(res.data.config);
        setGargantaItens(res.data.itens);
      });
    };

    let recarregarTimer: ReturnType<typeof setTimeout> | null = null;
    const agendarRecarregar = () => {
      if (!ativo || document.visibilityState !== "visible") return;
      if (recarregarTimer) return;
      recarregarTimer = setTimeout(() => {
        recarregarTimer = null;
        recarregar();
      }, 350);
    };

    const channel = supabase
      .channel("sw3-garganta-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "garganta_config" },
        agendarRecarregar,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "garganta_itens" },
        agendarRecarregar,
      )
      .subscribe();

    return () => {
      ativo = false;
      if (recarregarTimer) clearTimeout(recarregarTimer);
      void supabase.removeChannel(channel);
    };
  }, [gargantaTabelaAusente]);

  // Aplica ou pausa a estética P&B assustadora no <html> (pausa automaticamente em /admin)
  useEffect(() => {
    if (typeof document === "undefined") return;
    const emAdmin = pathname?.startsWith("/admin");
    const exibirTerror = dentroDaGarganta && !emAdmin;
    const root = document.documentElement;
    let cancelado = false;
    if (exibirTerror) {
      root.setAttribute("data-garganta", "ativo");
      root.setAttribute("data-garganta-intensidade", gargantaConfig.intensidade);
      void carregarGargantaAudio()
        .then(({ gargantaAudio }) => {
          if (!cancelado) gargantaAudio.iniciarAmbiente(gargantaConfig.intensidade);
        })
        .catch(() => {}); // som é opcional: sem áudio a Garganta segue funcionando
    } else {
      root.removeAttribute("data-garganta");
      root.removeAttribute("data-garganta-intensidade");
      if (audioModuloPromise) {
        void audioModuloPromise.then(({ gargantaAudio }) => gargantaAudio.pararAmbiente()).catch(() => {});
      }
    }
    return () => {
      cancelado = true;
      root.removeAttribute("data-garganta");
      root.removeAttribute("data-garganta-intensidade");
      if (audioModuloPromise) {
        void audioModuloPromise.then(({ gargantaAudio }) => gargantaAudio.pararAmbiente()).catch(() => {});
      }
    };
  }, [dentroDaGarganta, gargantaConfig.intensidade, pathname]);

  // Limpa timers de transição ao desmontar
  useEffect(() => {
    return () => {
      for (const t of transicaoTimersRef.current) clearTimeout(t);
    };
  }, []);

  const usuarioAtual = useMemo<JogadorPerfil | null>(() => {
    return usuarioServer;
  }, [usuarioServer]);

  // Cargos DONO/ADM/MOD do Discord (o servidor grava em profiles.cargo na sincronização).
  // MOD (cargo staff) usa o Modo Staff para criar, editar e apagar no site,
  // mas a área STAFF (/admin) é só de DONO e ADM.
  const podeAcessarPainel = usuarioAtual?.cargo === "admin" || usuarioAtual?.cargo === "dono";
  const podeUsarStaff = podeAcessarPainel || usuarioAtual?.cargo === "staff";

  // Quem é staff já entra com o Modo Staff LIGADO (pedido do dono, 08/12/2026) e pode
  // desligar no botão do topo; a escolha vale para esta aba (sessionStorage).
  // Dentro de /admin ele fica sempre ligado. Quem não é staff nunca o vê: `podeUsarStaff`
  // vem do cargo lido no servidor, e cada ação da staff confere o cargo de novo no banco.
  const [modoStaffLigado, setModoStaffLigado] = useState(true);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(CHAVE_MODO_STAFF) === "0") setModoStaffLigado(false);
    } catch {
      // ignore
    }
  }, []);
  const naAreaStaff = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAdmin = podeUsarStaff && (modoStaffLigado || (naAreaStaff && podeAcessarPainel));
  const isAdminPainel = isAdmin && podeAcessarPainel;

  const usuarioChave = usuarioAtual?.id ?? "visitante";

  // Aplica e sincroniza paleta CSS ao montar
  useEffect(() => {
    const salvo = initialData?.temaInicial ?? lerTemaSalvo(usuarioChave);
    setTema(salvo);
    aplicarTemaNoDocumento(salvo);
  }, [initialData?.temaInicial, usuarioChave]);

  // Atualiza paleta quando o modo = "sistema" e o SO troca entre claro/escuro
  useEffect(() => {
    if (tema.mode !== "sistema" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const aoMudar = () => aplicarTemaNoDocumento(tema);
    mq.addEventListener("change", aoMudar);
    return () => mq.removeEventListener("change", aoMudar);
  }, [tema]);

  const fecharToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
    setToast((prev) => ({ ...prev, visivel: false }));
  }, []);

  const pausarToast = useCallback(() => {
    if (!toastTimerRef.current) return;
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
    toastRestanteRef.current = Math.max(
      800,
      toastRestanteRef.current - (Date.now() - toastInicioRef.current),
    );
  }, []);

  const retomarToast = useCallback(() => {
    if (toastTimerRef.current) return;
    toastInicioRef.current = Date.now();
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast((prev) => ({ ...prev, visivel: false }));
    }, toastRestanteRef.current);
  }, []);

  const mostrarToast = useCallback(
    (
      mensagem: string,
      opcoes?: { erro?: boolean; acao?: ToastAcao; duracaoMs?: number; som?: boolean },
    ) => {
      // §2.2 #4: 5s sem ação, 8s com "Desfazer"; pausa no hover e no foco.
      const duracao = opcoes?.duracaoMs ?? (opcoes?.acao ? 8000 : 5000);
      // Som de apoio: cala se a própria ação já tocou o som dela (compra, cupom, selo...).
      if (opcoes?.som !== false) Sons.tocar(opcoes?.erro ? "ui_erro" : "ui_toast_sino", { secundario: true });
      setToast({
        mensagem,
        erro: Boolean(opcoes?.erro),
        visivel: true,
        acao: opcoes?.acao,
      });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
      toastRestanteRef.current = duracao;
      toastInicioRef.current = Date.now();
      toastTimerRef.current = setTimeout(() => {
        toastTimerRef.current = null;
        setToast((prev) => ({ ...prev, visivel: false }));
      }, duracao);
    },
    [],
  );

  // Se a Garganta for selada ou expirar enquanto um jogador estiver lá dentro, expulsa
  useEffect(() => {
    if (!dentroDaGarganta || gargantaPreviewStaff) return;
    const checar = () => {
      if (!estaGargantaAtiva(gargantaConfig)) {
        setDentroDaGarganta(false);
        try {
          window.sessionStorage.removeItem(CHAVE_GARGANTA_DENTRO);
        } catch {
          // ignore
        }
        mostrarToast("A Garganta se selou atrás de você...");
      }
    };
    checar();
    const id = setInterval(checar, 4000);
    return () => clearInterval(id);
  }, [dentroDaGarganta, gargantaConfig, gargantaPreviewStaff, mostrarToast]);

  const alternarModoStaff = useCallback(() => {
    if (!podeUsarStaff) return;
    const ligar = !isAdmin;
    setModoStaffLigado(ligar);
    try {
      window.sessionStorage.setItem(CHAVE_MODO_STAFF, ligar ? "1" : "0");
    } catch {
      // ignore
    }
    mostrarToast(
      ligar
        ? "Modo Staff ativado — ferramentas administrativas liberadas"
        : "Modo Jogador ativado — ferramentas de Staff ocultas",
    );
    if (!ligar && naAreaStaff) router.push("/loja");
  }, [podeUsarStaff, isAdmin, naAreaStaff, mostrarToast, router]);

  const persistirTemaServidor = useCallback((proximo: PreferenciasTema) => {
    if (temaSaveTimerRef.current) clearTimeout(temaSaveTimerRef.current);
    temaSaveTimerRef.current = setTimeout(() => {
      void salvarTemaAction({
        modo: proximo.mode,
        cor: proximo.cor,
        nivel: proximo.nivel,
        kana: proximo.kana,
      });
    }, 350);
  }, []);

  const definirModoTema = useCallback(
    (mode: ModoTema) => {
      setTema((prev) => {
        const proximo: PreferenciasTema = { ...prev, mode };
        aplicarTemaNoDocumento(proximo);
        salvarTemaUsuario(usuarioChave, proximo);
        persistirTemaServidor(proximo);
        return proximo;
      });
    },
    [persistirTemaServidor, usuarioChave],
  );

  const definirCorTema = useCallback(
    (corEntrada: CorTemaHex, persistirAgora = true) => {
      const cor = normalizarCorHex(corEntrada);
      setTema((prev) => {
        const proximo: PreferenciasTema = { ...prev, cor };
        aplicarTemaNoDocumento(proximo);
        if (persistirAgora) {
          salvarTemaUsuario(usuarioChave, proximo);
          persistirTemaServidor(proximo);
        }
        return proximo;
      });
    },
    [persistirTemaServidor, usuarioChave],
  );

  const definirKana = useCallback(
    (kana: boolean) => {
      setTema((prev) => {
        const proximo: PreferenciasTema = { ...prev, kana };
        aplicarTemaNoDocumento(proximo);
        salvarTemaUsuario(usuarioChave, proximo);
        persistirTemaServidor(proximo);
        return proximo;
      });
    },
    [persistirTemaServidor, usuarioChave],
  );

  const definirNivelTema = useCallback(
    (nivel: NivelAdaptacao) => {
      setTema((prev) => {
        const proximo: PreferenciasTema = { ...prev, nivel };
        aplicarTemaNoDocumento(proximo);
        salvarTemaUsuario(usuarioChave, proximo);
        persistirTemaServidor(proximo);
        return proximo;
      });
    },
    [persistirTemaServidor, usuarioChave],
  );

  const restaurarTemaPadrao = useCallback(() => {
    setTema(TEMA_PADRAO);
    aplicarTemaNoDocumento(TEMA_PADRAO);
    salvarTemaUsuario(usuarioChave, TEMA_PADRAO);
    persistirTemaServidor(TEMA_PADRAO);
    mostrarToast("Tema padrão Ninja Trinity (claro, laranja e harmônico) restaurado");
  }, [mostrarToast, persistirTemaServidor, usuarioChave]);

  const registrarSheetAberta = useCallback(() => {
    sheetsAbertasRef.current += 1;
    setSheetsAbertas((c) => c + 1);
    return () => {
      sheetsAbertasRef.current = Math.max(0, sheetsAbertasRef.current - 1);
      setSheetsAbertas((c) => Math.max(0, c - 1));
    };
  }, []);

  const aplicarCupom = useCallback(
    async (codigoBruto: string): Promise<{ ok: boolean; erro?: string }> => {
      const codigo = codigoBruto.trim().toUpperCase();
      if (!codigo) {
        return { ok: false, erro: "Digite um código de cupom." };
      }

      const res = await validarCupomAction(codigo);
      if (!res.ok) {
        return { ok: false, erro: res.mensagem };
      }
      setCupomAtivo(res.data.codigo);
      setDescontoCupom(res.data.desconto_pct);
      try {
        window.sessionStorage.setItem(CHAVE_CUPOM_ATIVO, res.data.codigo);
      } catch {
        // ignore
      }
      mostrarToast(
        `Cupom ${res.data.codigo} aplicado: ${res.data.desconto_pct}% de desconto`,
      );
      return { ok: true };
    },
    [mostrarToast],
  );

  const executarCompra = useCallback(
    async (
      item: ItemLoja,
      quantidade = 1,
      chave?: string,
      moeda?: MoedaCompra,
      pagoStoken?: number,
    ): Promise<{ ok: boolean; mensagem?: string; modoPreview?: boolean; compra?: CompraConcluida }> => {

      const res = await comprarItemAction({
        item_id: item.id,
        quantidade,
        cupom: cupomAtivo || null,
        moeda,
        ...(moeda === "misto" ? { pago_stoken: pagoStoken ?? 0 } : {}),
        ...(chave ? { chave } : {}),
      });

      if (!res.ok) {
        return { ok: false, mensagem: res.mensagem };
      }

      setUsuarioServer((prev) =>
        prev ? { ...prev, ryo: res.data.saldo, stoken: res.data.saldo_stoken } : prev,
      );
      setItens((prev) =>
        prev.map((it) =>
          !res.data.idempotente && it.id === item.id && it.estoque !== null
            ? { ...it, estoque: Math.max(0, it.estoque - quantidade) }
            : it,
        ),
      );
      // Limpa o cupom ativo imediatamente após o uso para impedir reutilização dupla.
      // Se o cupom tiver mais usos por pessoa, a revalidação na recarga libera novamente se o jogador aplicar.
      if (cupomAtivo && !res.data.idempotente) {
        setCupomAtivo("");
        setDescontoCupom(0);
        try {
          window.sessionStorage.removeItem(CHAVE_CUPOM_ATIVO);
        } catch {
          // ignore
        }
      }
      router.refresh();
      return { ok: true, modoPreview: false, compra: res.data };
    },
    [cupomAtivo, router],
  );

  const criarPostMural = useCallback(
    async (input: NovoPostInput): Promise<{ ok: boolean; erro?: string; id?: string }> => {
      const res = await publicarMuralAction(input);
      if (!res.ok) return { ok: false, erro: res.mensagem };
      mostrarToast("Anúncio publicado no mural");
      router.refresh();
      return { ok: true, id: String(res.data.id) };
    },
    [mostrarToast, router],
  );

  const ajustarRyoComDesfazer = useCallback(
    async (
      jogadorId: string,
      quantidade: number,
      sinal: 1 | -1,
      motivo: string,
    ): Promise<{ ok: boolean; erro?: string }> => {
      const alvo = jogadores.find((j) => j.id === jogadorId);
      if (!alvo) return { ok: false, erro: "Jogador não encontrado." };

      const motivoLimpo = motivo.trim();

      const delta = sinal * quantidade;
      const res = await ajustarRyoAction({
        jogadorId,
        valor: delta,
        motivo: motivoLimpo,
      });
      if (!res.ok) return { ok: false, erro: res.mensagem };

      const novoSaldo = res.data.saldo;
      setJogadores((prev) =>
        prev.map((j) => (j.id === jogadorId ? { ...j, ryo: novoSaldo } : j)),
      );
      if (usuarioServer?.id === jogadorId) {
        setUsuarioServer((prev) => (prev ? { ...prev, ryo: novoSaldo } : prev));
      }
      router.refresh();

      mostrarToast(
        `${sinal > 0 ? "Você deu" : "Você tirou"} 両 ${formatarRyo(quantidade)} ${sinal > 0 ? "para" : "de"} ${alvo.usuario}`,
        {
          duracaoMs: 7000,
          acao: {
            label: "Desfazer",
            onClick: () => {
              void ajustarRyoAction({
                jogadorId,
                valor: -delta,
                motivo: `Desfeito: ${motivoLimpo}`.slice(0, 200),
              }).then((undoRes) => {
                if (undoRes.ok) {
                  mostrarToast(`Ajuste em ${alvo.usuario} desfeito`);
                  router.refresh();
                } else {
                  mostrarToast(undoRes.mensagem, { erro: true });
                }
              });
            },
          },
        },
      );
      return { ok: true };
    },
    [jogadores, mostrarToast, router, usuarioServer?.id],
  );

  const adicionarNotaJogador = useCallback(
    async (
      jogadorId: string,
      texto: string,
    ): Promise<{ ok: boolean; erro?: string }> => {
      const alvo = jogadores.find((j) => j.id === jogadorId);
      if (!alvo) return { ok: false, erro: "Jogador não encontrado." };

      const res = await criarNotaAction({
        jogadorId,
        texto: texto.trim(),
        tipo: null,
      });
      if (!res.ok) return { ok: false, erro: res.mensagem };
      mostrarToast("Nota criada como pendente");
      router.refresh();
      return { ok: true };
    },
    [jogadores, mostrarToast, router],
  );

  const alterarStatusNota = useCallback(
    async (jogadorId: string, notaId: string, novoStatus: StatusNota) => {
      const alvo = jogadores.find((j) => j.id === jogadorId);
      const nota = alvo?.notas.find((n) => n.id === notaId);
      if (!alvo || !nota || nota.status === novoStatus) return;

      const statusAnterior = nota.status;
      const labelNovo = STATUS_NOTA_META[novoStatus].label.toLowerCase();

      if (!nota.notaDbId) return;
      const res = await mudarStatusNotaAction({
        notaId: nota.notaDbId,
        status: novoStatus,
      });
      if (!res.ok) {
        mostrarToast(res.mensagem, { erro: true });
        return;
      }
      if (novoStatus === "feito") Sons.tocar("missao_selo"); // entrega validada pela staff
      router.refresh();
      mostrarToast(`Nota marcada como ${labelNovo}`, {
        acao: {
          label: "Desfazer",
          onClick: () => {
            void mudarStatusNotaAction({
              notaId: nota.notaDbId!,
              status: statusAnterior,
            }).then(() => router.refresh());
          },
        },
      });
      return;
    },
    [jogadores, mostrarToast, router],
  );

  /* ===================== Ações da Garganta (Mercado Negro) ===================== */

  const limparTimersTransicao = useCallback(() => {
    for (const t of transicaoTimersRef.current) clearTimeout(t);
    transicaoTimersRef.current = [];
  }, []);

  const entrarNaGarganta = useCallback(
    (opcoes?: { previewStaff?: boolean }) => {
      limparTimersTransicao();
      const preview = Boolean(opcoes?.previewStaff);
      setGargantaPreviewStaff(preview);
      setTransicaoGarganta("abrindo");
      void carregarGargantaAudio().then(({ gargantaAudio }) => gargantaAudio.tocarAbertura()).catch(() => {}); // som é opcional

      const t1 = setTimeout(() => {
        setDentroDaGarganta(true);
        try {
          window.sessionStorage.setItem(CHAVE_GARGANTA_DENTRO, "1");
        } catch {
          // ignore
        }
        router.push("/loja");
      }, 420);

      const t2 = setTimeout(() => {
        setTransicaoGarganta("idle");
      }, 1050);

      transicaoTimersRef.current = [t1, t2];
    },
    [limparTimersTransicao, router],
  );

  const sairDaGarganta = useCallback(() => {
    limparTimersTransicao();
    setTransicaoGarganta("fechando");
    void carregarGargantaAudio().then(({ gargantaAudio }) => gargantaAudio.tocarSaida()).catch(() => {}); // som é opcional

    const t1 = setTimeout(() => {
      setDentroDaGarganta(false);
      setGargantaPreviewStaff(false);
      try {
        window.sessionStorage.removeItem(CHAVE_GARGANTA_DENTRO);
      } catch {
        // ignore
      }
    }, 410);

    const t2 = setTimeout(() => {
      setTransicaoGarganta("idle");
    }, 680);

    transicaoTimersRef.current = [t1, t2];
  }, [limparTimersTransicao]);

  const notificarBloqueioGarganta = useCallback(
    (destino?: string) => {
      void carregarGargantaAudio().then(({ gargantaAudio }) => gargantaAudio.tocarBloqueio()).catch(() => {}); // som é opcional
      avisarEntidadeGarganta({
        expressao: "encolhido",
        fala: destino
          ? `para onde pensa que vai? eu tranquei "${destino}".`
          : "você não pode fugir por aí. feche os olhos para sair.",
        duracaoMs: 3600,
      });
      if (typeof document !== "undefined") {
        document.documentElement.classList.add("gg-sacudir");
        setTimeout(() => document.documentElement.classList.remove("gg-sacudir"), 320);
      }
      mostrarToast(
        destino
          ? `BLOQUEADO PELA GARGANTA — "${destino}" está trancado. Feche os olhos para sair.`
          : "BLOQUEADO PELA GARGANTA — Você não pode sair por aqui. Feche os olhos para sair.",
        { erro: true, duracaoMs: 3600 },
      );
    },
    [mostrarToast],
  );

  const salvarConfigGarganta = useCallback(
    async (
      proxima: GargantaConfig,
      opcoes?: { novoSpawn?: boolean; mensagem?: string },
    ): Promise<{ ok: boolean; erro?: string }> => {
      if (gargantaTabelaAusente) return { ok: false, erro: ERRO_GARGANTA_AUSENTE };
      const res = await salvarConfigGargantaAction({
        ativa: proxima.ativa,
        abaAlvo: proxima.abaAlvo,
        posX: proxima.posX,
        posY: proxima.posY,
        discrecao: proxima.discrecao,
        intensidade: proxima.intensidade,
        titulo: proxima.titulo,
        subtitulo: proxima.subtitulo,
        expiraEm: proxima.expiraEm,
        novoSpawn: Boolean(opcoes?.novoSpawn),
      });
      if (res.ok) {
        setGargantaConfig(res.data);
        if (opcoes?.mensagem) mostrarToast(opcoes.mensagem);
        return { ok: true };
      }
      if (!res.tabelaAusente) {
        return { ok: false, erro: res.mensagem };
      }
      setGargantaTabelaAusente(true);
      return { ok: false, erro: ERRO_GARGANTA_AUSENTE };
    },
    [gargantaTabelaAusente, mostrarToast],
  );

  const spawnarGargantaAleatoria = useCallback(
    async (opcoes?: {
      abaForcada?: GargantaAbaAlvo | null;
      duracaoMinutos?: number | null;
    }): Promise<{ ok: boolean; config?: GargantaConfig; erro?: string }> => {
      const sorteio = sortearLocalGarganta(opcoes?.abaForcada ?? null);
      const expiraEm =
        opcoes?.duracaoMinutos && opcoes.duracaoMinutos > 0
          ? new Date(Date.now() + opcoes.duracaoMinutos * 60_000).toISOString()
          : null;

      const proxima: GargantaConfig = {
        ...gargantaConfig,
        ativa: true,
        abaAlvo: sorteio.abaAlvo,
        posX: sorteio.posX,
        posY: sorteio.posY,
        spawnId: sorteio.spawnId,
        expiraEm,
      };

      const res = await salvarConfigGarganta(proxima, {
        novoSpawn: true,
        mensagem: `Garganta aberta na aba ${rotuloAbaGarganta(sorteio.abaAlvo)}!`,
      });
      if (!res.ok) return { ok: false, erro: res.erro };
      return { ok: true, config: proxima };
    },
    [gargantaConfig, salvarConfigGarganta],
  );

  const selarGarganta = useCallback(async (): Promise<{ ok: boolean; erro?: string }> => {
    const proxima: GargantaConfig = {
      ...gargantaConfig,
      ativa: false,
      expiraEm: null,
    };
    return salvarConfigGarganta(proxima, {
      mensagem: "Garganta selada. A rachadura desapareceu.",
    });
  }, [gargantaConfig, salvarConfigGarganta]);

  const salvarItemGarganta = useCallback(
    async (input: SalvarGargantaItemInput): Promise<{ ok: boolean; erro?: string; item?: GargantaItem; aviso?: string }> => {
      if (gargantaTabelaAusente) return { ok: false, erro: ERRO_GARGANTA_AUSENTE };
      const res = await salvarItemGargantaAction({
        id: input.id ?? null,
        nome: input.nome,
        descricao: input.descricao,
        moeda: input.moeda,
        preco: input.preco,
        estoque: input.estoque,
        raridade: input.raridade,
        efeitoTexto: input.efeitoTexto,
        imagemUrl: input.imagemUrl,
        ativo: input.ativo,
        ordem: input.ordem,
        ...(input.precoSryo !== undefined ? { precoSryo: input.precoSryo } : {}),
        ...(input.precoStoken !== undefined ? { precoStoken: input.precoStoken } : {}),
        ...(input.categoria !== undefined ? { categoria: input.categoria } : {}),
        ...(input.limitePorPlayer !== undefined ? { limitePorPlayer: input.limitePorPlayer } : {}),
        ...(input.expiraEm !== undefined ? { expiraEm: input.expiraEm } : {}),
        ...(input.recompensa !== undefined ? { recompensa: input.recompensa } : {}),
        ...(input.arquivado !== undefined ? { arquivado: input.arquivado } : {}),
      });
      if (res.ok) {
        setGargantaItens((prev) => {
          const existe = prev.some((i) => i.id === res.data.id);
          const lista = existe
            ? prev.map((i) => (i.id === res.data.id ? res.data : i))
            : [...prev, res.data];
          return [...lista].sort((a, b) => a.ordem - b.ordem || a.id - b.id);
        });
        mostrarToast(res.aviso ? `"${res.data.nome}" salvo. ${res.aviso}` : `Item "${res.data.nome}" salvo na Garganta`);
        return { ok: true, item: res.data, aviso: res.aviso };
      }
      if (!res.tabelaAusente) {
        return { ok: false, erro: res.mensagem };
      }
      setGargantaTabelaAusente(true);
      return { ok: false, erro: ERRO_GARGANTA_AUSENTE };
    },
    [gargantaTabelaAusente, mostrarToast],
  );

  const excluirItemGarganta = useCallback(
    async (id: number): Promise<{ ok: boolean; erro?: string }> => {
      if (gargantaTabelaAusente) return { ok: false, erro: ERRO_GARGANTA_AUSENTE };
      const res = await excluirItemGargantaAction(id);
      if (res.ok) {
        // Arquivado: some da vitrine, fica guardado (a staff ainda pode restaurar).
        setGargantaItens((prev) => prev.map((i) => (i.id === id ? { ...i, arquivado: true, ativo: false, recompensa: false } : i)));
        mostrarToast("Item arquivado no abismo");
        return { ok: true };
      }
      if (!res.tabelaAusente) {
        return { ok: false, erro: res.mensagem };
      }
      setGargantaTabelaAusente(true);
      return { ok: false, erro: ERRO_GARGANTA_AUSENTE };
    },
    [gargantaTabelaAusente, mostrarToast],
  );

  const comprarItemGarganta = useCallback(
    async (
      item: GargantaItem,
      quantidade = 1,
      moeda?: GargantaMoeda,
    ): Promise<{ ok: boolean; mensagem?: string }> => {
      if (gargantaTabelaAusente) return { ok: false, mensagem: ERRO_GARGANTA_AUSENTE };
      const res = await comprarItemGargantaAction({ itemId: item.id, quantidade, ...(moeda ? { moeda } : {}) });
      if (res.ok) {
        setUsuarioServer((prev) =>
          prev
            ? { ...prev, ryo: res.data.saldoSryo, stoken: res.data.saldoStoken }
            : prev,
        );
        setGargantaItens((prev) =>
          prev.map((it) =>
            it.id === item.id && res.data.estoqueRestante !== null
              ? { ...it, estoque: res.data.estoqueRestante }
              : it,
          ),
        );
        router.refresh();
        return { ok: true, mensagem: "Pacto selado na Garganta. A staff foi avisada." };
      }
      if (!res.tabelaAusente) {
        return { ok: false, mensagem: res.mensagem };
      }
      setGargantaTabelaAusente(true);
      return { ok: false, mensagem: ERRO_GARGANTA_AUSENTE };
    },
    [gargantaTabelaAusente, router],
  );

  const notasPendentesCount = useMemo(() => {
    if (jogadores.length > 0) {
      return jogadores.reduce(
        (acc, j) => acc + j.notas.filter((n) => n.status === "pendente").length,
        0,
      );
    }
    return initialData?.notasPendentesCount ?? 0;
  }, [initialData?.notasPendentesCount, jogadores]);

  const catalogoIndisponivel = Boolean(initialData?.catalogoIndisponivel ?? true);
  const bancoIndisponivel = !initialData || Boolean(initialData.leituraFalhou);
  const value = useMemo<AppContextValue>(
    () => ({
      catalogoIndisponivel,
      bancoIndisponivel,
      autenticado,
      isAdmin,
      isAdminPainel,
      podeUsarStaff,
      podeAcessarPainel,
      alternarModoStaff,
      usuarioAtual,
      saldo: usuarioAtual?.ryo ?? 0,
      saldoStoken: usuarioAtual?.stoken ?? 0,
      tema,
      definirModoTema,
      definirCorTema,
      definirKana,
      definirNivelTema,
      restaurarTemaPadrao,
      itens,
      inventario,
      extrato,
      jogadores,
      auditoria,
      eventos,
      vendasHoje,
      notasPendentesCount,
      hidratarDadosStaff,
      temMissaoAtiva,
      setTemMissaoAtiva,
      relatosPendentesCount,
      setRelatosPendentesCount,
      eventoFimMs,
      cupomAtivo,
      descontoCupom,
      aplicarCupom,
      executarCompra,
      criarPostMural,
      ajustarRyoComDesfazer,
      adicionarNotaJogador,
      alterarStatusNota,
      gargantaConfig,
      gargantaItens,
      gargantaTabelaAusente,
      dentroDaGarganta,
      gargantaPreviewStaff,
      transicaoGarganta,
      notificarBloqueioGarganta,
      entrarNaGarganta,
      sairDaGarganta,
      salvarConfigGarganta,
      spawnarGargantaAleatoria,
      selarGarganta,
      salvarItemGarganta,
      excluirItemGarganta,
      comprarItemGarganta,
      fundoInerte: sheetsAbertas > 0,
      registrarSheetAberta,
      toast,
      mostrarToast,
      pausarToast,
      retomarToast,
      fecharToast,
    }),
    [
      catalogoIndisponivel,
      bancoIndisponivel,
      autenticado,
      isAdmin,
      isAdminPainel,
      podeUsarStaff,
      podeAcessarPainel,
      alternarModoStaff,
      usuarioAtual,
      tema,
      definirModoTema,
      definirCorTema,
      definirKana,
      definirNivelTema,
      restaurarTemaPadrao,
      itens,
      inventario,
      extrato,
      jogadores,
      auditoria,
      eventos,
      vendasHoje,
      notasPendentesCount,
      hidratarDadosStaff,
      temMissaoAtiva,
      relatosPendentesCount,
      eventoFimMs,
      cupomAtivo,
      descontoCupom,
      aplicarCupom,
      executarCompra,
      criarPostMural,
      ajustarRyoComDesfazer,
      adicionarNotaJogador,
      alterarStatusNota,
      gargantaConfig,
      gargantaItens,
      gargantaTabelaAusente,
      dentroDaGarganta,
      gargantaPreviewStaff,
      transicaoGarganta,
      notificarBloqueioGarganta,
      entrarNaGarganta,
      sairDaGarganta,
      salvarConfigGarganta,
      spawnarGargantaAleatoria,
      selarGarganta,
      salvarItemGarganta,
      excluirItemGarganta,
      comprarItemGarganta,
      sheetsAbertas,
      registrarSheetAberta,
      toast,
      mostrarToast,
      pausarToast,
      retomarToast,
      fecharToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp deve ser usado dentro de AppProvider");
  }
  return ctx;
}
