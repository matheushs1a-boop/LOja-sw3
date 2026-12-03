"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import {
  MOCK_AUDITORIA,
  MOCK_CUPONS,
  MOCK_EVENTOS,
  MOCK_EXTRATO,
  MOCK_INVENTARIO,
  MOCK_ITENS,
  MOCK_JOGADORES,
  MOCK_POSTS_MURAL,
  MOCK_USUARIO_ATUAL_ID,
  MOCK_VENDAS_HOJE,
} from "@/lib/mock";
import { INTERVALO_SYNC_MS, mesclarDados, PAUSA_MINIMA_SYNC_MS } from "@/lib/sincronizacao";
import { formatarAgora, formatarRyo, STATUS_NOTA_META } from "@/lib/format";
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
import type {
  CorTemaHex,
  EstadoToast,
  EventoAgenda,
  InitialAppData,
  ItemInventario,
  ItemLoja,
  JogadorPerfil,
  ModoTema,
  PostMuralItem,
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
}

export type SalvarItemInput = Omit<ItemLoja, "id" | "slug"> & {
  id?: number;
  slug?: string;
};

interface AppContextValue {
  // Modo de execução (Supabase real vs mock offline)
  modoSupabase: boolean;
  catalogoIndisponivel: boolean;
  autenticado: boolean;
  isAdmin: boolean;
  alternarCargoPreview: () => void;
  usuarioAtual: JogadorPerfil | null;
  saldo: number;
  saldoStoken: number;

  // Sistema de temas (#RRGGBB livre conforme 0006_tema_livre.sql)
  tema: PreferenciasTema;
  definirModoTema: (mode: ModoTema) => void;
  definirCorTema: (corHex: CorTemaHex, persistirAgora?: boolean) => void;
  definirKana: (ativo: boolean) => void;
  restaurarTemaPadrao: () => void;

  // Dados da loja / perfil / staff
  itens: ItemLoja[];
  inventario: ItemInventario[];
  extrato: TransacaoRyo[];
  posts: PostMuralItem[];
  jogadores: JogadorPerfil[];
  auditoria: RegistroAuditoria[];
  eventos: EventoAgenda[];
  vendasHoje: number;
  notasPendentesCount: number;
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
  ) => Promise<{ ok: boolean; mensagem?: string; modoPreview?: boolean; compra?: CompraConcluida }>;

  // Ações de Mural / Staff (RPC no Supabase ou prévia no mock)
  criarPostMural: (
    input: NovoPostInput,
  ) => Promise<{ ok: boolean; erro?: string }>;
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
  salvarItemMock: (input: SalvarItemInput) => void;

  // Controle de fundo inerte para BottomSheet / ModalCompra
  fundoInerte: boolean;
  registrarSheetAberta: () => () => void;

  // Toast global (com suporte a botão Desfazer e pausa no hover/foco)
  toast: EstadoToast;
  mostrarToast: (
    mensagem: string,
    opcoes?: { erro?: boolean; acao?: ToastAcao; duracaoMs?: number },
  ) => void;
  pausarToast: () => void;
  retomarToast: () => void;
  fecharToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const DURACAO_EVENTO_MS = ((2 * 24 + 14) * 3600 + 22 * 60) * 1000;

function slugify(nome: string): string {
  return (
    nome
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `item-${Date.now()}`
  );
}

export function AppProvider({
  initialData: dadosServidor,
  children,
}: {
  initialData?: InitialAppData | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [initialData, setInitialData] = useState(dadosServidor);

  // Navegação/revalidação do Next traz dados novos do servidor
  const versaoServidorRef = useRef(0);
  useEffect(() => {
    versaoServidorRef.current += 1;
    setInitialData(dadosServidor);
  }, [dadosServidor]);

  // Sincronização automática com o banco (edições no Supabase e do bot Iro):
  // aviso do Realtime (migration 0016) na hora + releitura periódica como garantia.
  const sincronizar = Boolean(dadosServidor?.modoSupabase);
  useEffect(() => {
    if (!sincronizar) return;
    let ativo = true;
    let ocupado = false;
    let pendente = false;
    let ultima = Date.now();
    let agendado: ReturnType<typeof setTimeout> | null = null;

    const buscar = async () => {
      if (!ativo || ocupado || document.visibilityState !== "visible") return;
      ocupado = true;
      pendente = false;
      ultima = Date.now();
      const versao = versaoServidorRef.current;
      try {
        const r = await fetch("/api/sincronizar", {
          cache: "no-store",
          signal: AbortSignal.timeout(INTERVALO_SYNC_MS),
        });
        if (!r.ok) return;
        const novo = (await r.json()) as InitialAppData;
        if (!ativo) return;
        // Chegou dado do servidor enquanto esta leitura estava no caminho: descarta e relê.
        if (versao !== versaoServidorRef.current) {
          pendente = true;
          return;
        }
        setInitialData((atual) => (atual ? mesclarDados(atual, novo) : atual));
      } catch {
        // Sem rede: mantém o que está na tela e tenta no próximo ciclo.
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
    const aoVoltar = () => {
      if (pendente || Date.now() - ultima > 2000) void buscar();
    };
    const timer = setInterval(() => void buscar(), INTERVALO_SYNC_MS);
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);

    let desligarCanal = () => {};
    try {
      const supabase = createBrowserSupabase();
      const canal = supabase
        .channel("loja-sw3")
        .on("broadcast", { event: "mudou" }, pedir)
        // Ao (re)conectar, relê: avisos podem ter sido perdidos.
        .subscribe((status) => {
          if (status === "SUBSCRIBED") pedir();
        });
      desligarCanal = () => void supabase.removeChannel(canal);
    } catch {
      // Realtime opcional: a releitura periódica continua.
    }

    return () => {
      ativo = false;
      clearInterval(timer);
      if (agendado) clearTimeout(agendado);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
      desligarCanal();
    };
  }, [sincronizar]);

  const modoSupabase = Boolean(initialData?.modoSupabase);
  const autenticado = modoSupabase
    ? Boolean(initialData?.autenticado)
    : true;

  const [previewAdmin, setPreviewAdmin] = useState(true);
  const [tema, setTema] = useState<PreferenciasTema>(
    initialData?.temaInicial ?? TEMA_PADRAO,
  );
  const [itens, setItens] = useState<ItemLoja[]>(
    initialData ? initialData.itens : MOCK_ITENS,
  );
  const [inventario, setInventario] = useState<ItemInventario[]>(
    initialData ? initialData.inventario : MOCK_INVENTARIO,
  );
  const [extrato, setExtrato] = useState<TransacaoRyo[]>(
    initialData ? initialData.extrato : MOCK_EXTRATO,
  );
  const [posts, setPosts] = useState<PostMuralItem[]>(
    initialData ? initialData.posts : MOCK_POSTS_MURAL,
  );
  const [jogadores, setJogadores] = useState<JogadorPerfil[]>(
    initialData ? initialData.jogadores : MOCK_JOGADORES,
  );
  const [usuarioServer, setUsuarioServer] = useState<JogadorPerfil | null>(
    initialData?.usuarioAtual ?? null,
  );
  const [auditoria, setAuditoria] = useState<RegistroAuditoria[]>(
    initialData ? initialData.auditoria : MOCK_AUDITORIA,
  );
  const eventos: EventoAgenda[] = initialData ? initialData.eventos : MOCK_EVENTOS;
  const vendasHoje = initialData ? initialData.vendasHoje : MOCK_VENDAS_HOJE;
  const [cupomAtivo, setCupomAtivo] = useState("");
  const [descontoCupom, setDescontoCupom] = useState(0);

  const [eventoFimPadrao] = useState(() => Date.now() + DURACAO_EVENTO_MS);
  const fimEvento = new Date(eventos.find((e) => e.ativo && e.fimIso)?.fimIso ?? "").getTime();
  const eventoFimMs = Number.isNaN(fimEvento) ? eventoFimPadrao : fimEvento;

  const [sheetsAbertas, setSheetsAbertas] = useState(0);
  const [temMissaoAtiva, setTemMissaoAtiva] = useState(false);
  const [relatosPendentesCount, setRelatosPendentesCount] = useState(1);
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
    setPosts(initialData.posts);
    setJogadores(initialData.jogadores);
    setUsuarioServer(initialData.usuarioAtual);
    setAuditoria(initialData.auditoria);
  }, [initialData]);

  const usuarioAtual = useMemo<JogadorPerfil | null>(() => {
    if (modoSupabase) return usuarioServer;
    return jogadores.find((j) => j.id === MOCK_USUARIO_ATUAL_ID) ?? jogadores[0] ?? null;
  }, [jogadores, modoSupabase, usuarioServer]);

  const isAdmin = useMemo(() => {
    if (modoSupabase) {
      return (
        usuarioAtual?.cargo === "admin" || usuarioAtual?.cargo === "dono"
      );
    }
    return previewAdmin;
  }, [modoSupabase, previewAdmin, usuarioAtual?.cargo]);

  const usuarioChave = usuarioAtual?.id ?? MOCK_USUARIO_ATUAL_ID;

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
      opcoes?: { erro?: boolean; acao?: ToastAcao; duracaoMs?: number },
    ) => {
      // §2.2 #4: 5s sem ação, 8s com "Desfazer"; pausa no hover e no foco.
      const duracao = opcoes?.duracaoMs ?? (opcoes?.acao ? 8000 : 5000);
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

  const persistirTemaServidor = useCallback((proximo: PreferenciasTema) => {
    if (temaSaveTimerRef.current) clearTimeout(temaSaveTimerRef.current);
    temaSaveTimerRef.current = setTimeout(() => {
      void salvarTemaAction({ modo: proximo.mode, cor: proximo.cor });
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
        return proximo;
      });
    },
    [usuarioChave],
  );

  const restaurarTemaPadrao = useCallback(() => {
    setTema(TEMA_PADRAO);
    aplicarTemaNoDocumento(TEMA_PADRAO);
    salvarTemaUsuario(usuarioChave, TEMA_PADRAO);
    persistirTemaServidor(TEMA_PADRAO);
    mostrarToast("Tema padrão (Claro + Laranja Trinity) restaurado");
  }, [mostrarToast, persistirTemaServidor, usuarioChave]);

  const registrarSheetAberta = useCallback(() => {
    setSheetsAbertas((c) => c + 1);
    return () => {
      setSheetsAbertas((c) => Math.max(0, c - 1));
    };
  }, []);

  const alternarCargoPreview = useCallback(() => {
    if (modoSupabase) return;
    setPreviewAdmin((prev) => {
      const next = !prev;
      mostrarToast(
        next
          ? "Agora você vê o site como staff"
          : "Agora você vê o site como jogador",
      );
      return next;
    });
  }, [modoSupabase, mostrarToast]);

  const aplicarCupom = useCallback(
    async (codigoBruto: string): Promise<{ ok: boolean; erro?: string }> => {
      const codigo = codigoBruto.trim().toUpperCase();
      if (!codigo) {
        return { ok: false, erro: "Digite um código de cupom." };
      }

      if (modoSupabase) {
        const res = await validarCupomAction(codigo);
        if (!res.ok) {
          return { ok: false, erro: res.mensagem };
        }
        setCupomAtivo(res.data.codigo);
        setDescontoCupom(res.data.desconto_pct);
        mostrarToast(
          `Cupom ${res.data.codigo} aplicado: ${res.data.desconto_pct}% de desconto`,
        );
        return { ok: true };
      }

      const percentual = MOCK_CUPONS[codigo];
      if (!percentual) {
        return {
          ok: false,
          erro: `O cupom "${codigo}" não existe ou já expirou.`,
        };
      }
      setCupomAtivo(codigo);
      setDescontoCupom(percentual);
      mostrarToast(`Cupom ${codigo} aplicado: ${percentual}% de desconto`);
      return { ok: true };
    },
    [modoSupabase, mostrarToast],
  );

  const executarCompra = useCallback(
    async (
      item: ItemLoja,
      quantidade = 1,
      chave?: string,
    ): Promise<{ ok: boolean; mensagem?: string; modoPreview?: boolean; compra?: CompraConcluida }> => {
      if (!modoSupabase) {
        return { ok: true, modoPreview: true };
      }

      const res = await comprarItemAction({
        item_id: item.id,
        quantidade,
        cupom: cupomAtivo || null,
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
      router.refresh();
      return { ok: true, modoPreview: false, compra: res.data };
    },
    [cupomAtivo, modoSupabase, router],
  );

  const criarPostMural = useCallback(
    async ({
      tipo,
      titulo,
      texto,
    }: NovoPostInput): Promise<{ ok: boolean; erro?: string }> => {
      if (modoSupabase) {
        const res = await publicarMuralAction({ tipo, titulo, texto });
        if (!res.ok) return { ok: false, erro: res.mensagem };
        mostrarToast("Anúncio publicado no mural");
        router.refresh();
        return { ok: true };
      }

      const novoPost: PostMuralItem = {
        id: `post-${Date.now()}`,
        tipo,
        titulo: titulo.trim(),
        texto: texto.trim(),
        autor: tipo === "aviso" ? "Você (staff)" : "@kaito",
        horario: "Agora",
      };
      setPosts((prev) => {
        const idxNaoFixado = prev.findIndex((p) => !p.fixado);
        const copia = [...prev];
        copia.splice(
          idxNaoFixado < 0 ? copia.length : idxNaoFixado,
          0,
          novoPost,
        );
        return copia;
      });
      mostrarToast("Anúncio publicado no mural");
      return { ok: true };
    },
    [modoSupabase, mostrarToast, router],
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

      if (modoSupabase) {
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
      }

      const saldoAnterior = alvo.ryo;
      const saldoNovo = saldoAnterior + sinal * quantidade;
      const agora = formatarAgora();
      const txId = `tx-${Date.now()}`;
      const logId = `log-${Date.now()}`;

      setJogadores((prev) =>
        prev.map((j) => (j.id === jogadorId ? { ...j, ryo: saldoNovo } : j)),
      );

      if (jogadorId === MOCK_USUARIO_ATUAL_ID) {
        setExtrato((prev) => [
          {
            id: txId,
            data: agora,
            descricao: motivoLimpo,
            valor: sinal * quantidade,
          },
          ...prev,
        ]);
      }

      setAuditoria((prev) => [
        {
          id: logId,
          horario: agora,
          staff: "Você",
          acao: `${sinal > 0 ? "Deu" : "Tirou"} ${formatarRyo(quantidade)} Ryō ${sinal > 0 ? "para" : "de"} ${alvo.usuario} (${motivoLimpo})`,
          valorAnterior: `両 ${formatarRyo(saldoAnterior)}`,
          valorNovo: `両 ${formatarRyo(saldoNovo)}`,
        },
        ...prev,
      ]);

      const desfazer = () => {
        setJogadores((prev) =>
          prev.map((j) =>
            j.id === jogadorId ? { ...j, ryo: saldoAnterior } : j,
          ),
        );
        if (jogadorId === MOCK_USUARIO_ATUAL_ID) {
          setExtrato((prev) => prev.filter((t) => t.id !== txId));
        }
        setAuditoria((prev) => [
          {
            id: `log-undo-${Date.now()}`,
            horario: formatarAgora(),
            staff: "Você",
            acao: `Desfez ajuste de ${formatarRyo(quantidade)} Ryō em ${alvo.usuario}`,
            valorAnterior: `両 ${formatarRyo(saldoNovo)}`,
            valorNovo: `両 ${formatarRyo(saldoAnterior)}`,
          },
          ...prev,
        ]);
        mostrarToast(`Ajuste em ${alvo.usuario} desfeito`);
      };

      mostrarToast(
        `${sinal > 0 ? "Você deu" : "Você tirou"} 両 ${formatarRyo(quantidade)} ${sinal > 0 ? "para" : "de"} ${alvo.usuario}`,
        {
          acao: { label: "Desfazer", onClick: desfazer },
          duracaoMs: 7000,
        },
      );
      return { ok: true };
    },
    [jogadores, modoSupabase, mostrarToast, router, usuarioServer?.id],
  );

  const adicionarNotaJogador = useCallback(
    async (
      jogadorId: string,
      texto: string,
    ): Promise<{ ok: boolean; erro?: string }> => {
      const alvo = jogadores.find((j) => j.id === jogadorId);
      if (!alvo) return { ok: false, erro: "Jogador não encontrado." };

      if (modoSupabase) {
        const res = await criarNotaAction({
          jogadorId,
          texto: texto.trim(),
          tipo: null,
        });
        if (!res.ok) return { ok: false, erro: res.mensagem };
        mostrarToast("Nota criada como pendente");
        router.refresh();
        return { ok: true };
      }

      const agora = formatarAgora();
      setJogadores((prev) =>
        prev.map((j) =>
          j.id === jogadorId
            ? {
                ...j,
                notas: [
                  {
                    id: `nota-${Date.now()}`,
                    texto: texto.trim(),
                    status: "pendente",
                    alteradoPor: "Você",
                    alteradoEm: agora,
                  },
                  ...j.notas,
                ],
              }
            : j,
        ),
      );
      setAuditoria((prev) => [
        {
          id: `log-${Date.now()}`,
          horario: agora,
          staff: "Você",
          acao: `Criou uma nota para ${alvo.usuario}`,
          valorAnterior: "—",
          valorNovo: "pendente",
        },
        ...prev,
      ]);
      mostrarToast("Nota criada como pendente");
      return { ok: true };
    },
    [jogadores, modoSupabase, mostrarToast, router],
  );

  const alterarStatusNota = useCallback(
    async (jogadorId: string, notaId: string, novoStatus: StatusNota) => {
      const alvo = jogadores.find((j) => j.id === jogadorId);
      const nota = alvo?.notas.find((n) => n.id === notaId);
      if (!alvo || !nota || nota.status === novoStatus) return;

      const statusAnterior = nota.status;
      const labelNovo = STATUS_NOTA_META[novoStatus].label.toLowerCase();

      if (modoSupabase && nota.notaDbId) {
        const res = await mudarStatusNotaAction({
          notaId: nota.notaDbId,
          status: novoStatus,
        });
        if (!res.ok) {
          mostrarToast(res.mensagem, { erro: true });
          return;
        }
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
      }

      const agora = formatarAgora();
      setJogadores((prev) =>
        prev.map((j) =>
          j.id === jogadorId
            ? {
                ...j,
                notas: j.notas.map((n) =>
                  n.id === notaId
                    ? {
                        ...n,
                        status: novoStatus,
                        alteradoPor: "Você",
                        alteradoEm: agora,
                      }
                    : n,
                ),
              }
            : j,
        ),
      );
      setAuditoria((prev) => [
        {
          id: `log-${Date.now()}`,
          horario: agora,
          staff: "Você",
          acao: `Alterou status da nota "${nota.texto}" de ${alvo.usuario}`,
          valorAnterior: statusAnterior,
          valorNovo: novoStatus,
        },
        ...prev,
      ]);
      mostrarToast(`Nota marcada como ${labelNovo}`);
    },
    [jogadores, modoSupabase, mostrarToast, router],
  );

  const salvarItemMock = useCallback(
    (input: SalvarItemInput) => {
      const agora = formatarAgora();
      if (input.id) {
        const anterior = itens.find((i) => i.id === input.id);
        setItens((prev) =>
          prev.map((i) =>
            i.id === input.id
              ? { ...i, ...input, id: i.id, slug: i.slug }
              : i,
          ),
        );
        setAuditoria((prev) => [
          {
            id: `log-${Date.now()}`,
            horario: agora,
            staff: "Você",
            acao: `Editou o item ${input.nome}`,
            valorAnterior: anterior
              ? `両 ${formatarRyo(anterior.preco)} · est. ${anterior.estoque ?? "∞"}`
              : "—",
            valorNovo: `両 ${formatarRyo(input.preco)} · est. ${input.estoque ?? "∞"}`,
          },
          ...prev,
        ]);
        mostrarToast(`Item "${input.nome}" atualizado (prévia)`);
      } else {
        const novoId = itens.reduce((max, i) => Math.max(max, i.id), 0) + 1;
        setItens((prev) => [
          { ...input, id: novoId, slug: input.slug ?? slugify(input.nome), ativo: true },
          ...prev,
        ]);
        setAuditoria((prev) => [
          {
            id: `log-${Date.now()}`,
            horario: agora,
            staff: "Você",
            acao: `Cadastrou o item ${input.nome}`,
            valorAnterior: "—",
            valorNovo: `両 ${formatarRyo(input.preco)} · est. ${input.estoque ?? "∞"}`,
          },
          ...prev,
        ]);
        mostrarToast(`Item "${input.nome}" adicionado (prévia)`);
      }
    },
    [itens, mostrarToast],
  );

  const notasPendentesCount = useMemo(
    () =>
      jogadores.reduce(
        (acc, j) => acc + j.notas.filter((n) => n.status === "pendente").length,
        0,
      ),
    [jogadores],
  );

  const catalogoIndisponivel = Boolean(initialData?.catalogoIndisponivel);
  const value = useMemo<AppContextValue>(
    () => ({
      modoSupabase,
      catalogoIndisponivel,
      autenticado,
      isAdmin,
      alternarCargoPreview,
      usuarioAtual,
      saldo: usuarioAtual?.ryo ?? 0,
      saldoStoken: usuarioAtual?.stoken ?? 0,
      tema,
      definirModoTema,
      definirCorTema,
      definirKana,
      restaurarTemaPadrao,
      itens,
      inventario,
      extrato,
      posts,
      jogadores,
      auditoria,
      eventos,
      vendasHoje,
      notasPendentesCount,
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
      salvarItemMock,
      fundoInerte: sheetsAbertas > 0,
      registrarSheetAberta,
      toast,
      mostrarToast,
      pausarToast,
      retomarToast,
      fecharToast,
    }),
    [
      modoSupabase,
      catalogoIndisponivel,
      autenticado,
      isAdmin,
      alternarCargoPreview,
      usuarioAtual,
      tema,
      definirModoTema,
      definirCorTema,
      definirKana,
      restaurarTemaPadrao,
      itens,
      inventario,
      extrato,
      posts,
      jogadores,
      auditoria,
      eventos,
      vendasHoje,
      notasPendentesCount,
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
      salvarItemMock,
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
