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
import { formatarAgora, formatarRyo, STATUS_NOTA_META } from "@/lib/format";
import {
  aplicarTemaNoDocumento,
  lerTemaSalvo,
  salvarTemaUsuario,
  TEMA_PADRAO,
} from "@/lib/tema";
import type {
  CorDestaque,
  EstadoToast,
  EventoAgenda,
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

export type SalvarItemInput = Omit<ItemLoja, "id"> & { id?: number };

interface AppContextValue {
  // Visualização / usuário mock
  isAdmin: boolean;
  alternarCargoPreview: () => void;
  usuarioAtual: JogadorPerfil;
  saldo: number;

  // Sistema de temas (salvo por usuário em localStorage; pronto para Supabase profiles)
  tema: PreferenciasTema;
  definirModoTema: (mode: ModoTema) => void;
  definirCorDestaque: (accent: CorDestaque) => void;
  restaurarTemaPadrao: () => void;

  // Dados mock da UI
  itens: ItemLoja[];
  inventario: ItemInventario[];
  extrato: TransacaoRyo[];
  posts: PostMuralItem[];
  jogadores: JogadorPerfil[];
  auditoria: RegistroAuditoria[];
  eventos: EventoAgenda[];
  vendasHoje: number;
  notasPendentesCount: number;
  eventoFimMs: number;

  // Cupom (somente estado visual)
  cupomAtivo: string;
  descontoCupom: number;
  aplicarCupom: (codigo: string) => { ok: boolean; erro?: string };

  // Ações de prévia na interface (sem Supabase e sem lógica de compra)
  criarPostMural: (input: NovoPostInput) => void;
  ajustarRyoComDesfazer: (
    jogadorId: string,
    quantidade: number,
    sinal: 1 | -1,
  ) => void;
  adicionarNotaJogador: (jogadorId: string, texto: string) => void;
  alterarStatusNota: (
    jogadorId: string,
    notaId: string,
    status: StatusNota,
  ) => void;
  salvarItemMock: (input: SalvarItemInput) => void;

  // Controle de fundo inerte para BottomSheet / ModalCompra
  fundoInerte: boolean;
  registrarSheetAberta: () => () => void;

  // Toast global (com suporte a botão Desfazer)
  toast: EstadoToast;
  mostrarToast: (
    mensagem: string,
    opcoes?: { erro?: boolean; acao?: ToastAcao; duracaoMs?: number },
  ) => void;
  fecharToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const DURACAO_EVENTO_MS = ((2 * 24 + 14) * 3600 + 22 * 60) * 1000;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isAdmin, setIsAdmin] = useState(true);
  const [tema, setTema] = useState<PreferenciasTema>(TEMA_PADRAO);
  const [itens, setItens] = useState<ItemLoja[]>(MOCK_ITENS);
  const [inventario] = useState<ItemInventario[]>(MOCK_INVENTARIO);
  const [extrato, setExtrato] = useState<TransacaoRyo[]>(MOCK_EXTRATO);
  const [posts, setPosts] = useState<PostMuralItem[]>(MOCK_POSTS_MURAL);
  const [jogadores, setJogadores] = useState<JogadorPerfil[]>(MOCK_JOGADORES);
  const [auditoria, setAuditoria] =
    useState<RegistroAuditoria[]>(MOCK_AUDITORIA);
  const [eventos] = useState<EventoAgenda[]>(MOCK_EVENTOS);
  const [vendasHoje] = useState<number>(MOCK_VENDAS_HOJE);
  const [cupomAtivo, setCupomAtivo] = useState("");
  const [descontoCupom, setDescontoCupom] = useState(0);
  const [eventoFimMs] = useState<number>(() => Date.now() + DURACAO_EVENTO_MS);
  const [sheetsAbertas, setSheetsAbertas] = useState(0);
  const [toast, setToast] = useState<EstadoToast>({
    mensagem: "",
    erro: false,
    visivel: false,
  });

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const usuarioAtual = useMemo(
    () =>
      jogadores.find((j) => j.id === MOCK_USUARIO_ATUAL_ID) ?? jogadores[0],
    [jogadores],
  );

  // Sincroniza estado React com o tema já aplicado pelo script pré-pintura no <head>
  useEffect(() => {
    const salvo = lerTemaSalvo(usuarioAtual.id);
    setTema(salvo);
    aplicarTemaNoDocumento(salvo);
  }, [usuarioAtual.id]);

  // Atualiza <meta name="theme-color"> quando modo = "sistema" e o SO troca de tema
  useEffect(() => {
    if (tema.mode !== "sistema" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const aoMudar = () => aplicarTemaNoDocumento(tema);
    mq.addEventListener("change", aoMudar);
    return () => mq.removeEventListener("change", aoMudar);
  }, [tema]);

  const fecharToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast((prev) => ({ ...prev, visivel: false }));
  }, []);

  const mostrarToast = useCallback(
    (
      mensagem: string,
      opcoes?: { erro?: boolean; acao?: ToastAcao; duracaoMs?: number },
    ) => {
      const duracao = opcoes?.duracaoMs ?? (opcoes?.acao ? 6500 : 3200);
      setToast({
        mensagem,
        erro: Boolean(opcoes?.erro),
        visivel: true,
        acao: opcoes?.acao,
      });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setToast((prev) => ({ ...prev, visivel: false }));
      }, duracao);
    },
    [],
  );

  const definirModoTema = useCallback(
    (mode: ModoTema) => {
      setTema((prev) => {
        const proximo: PreferenciasTema = { ...prev, mode };
        aplicarTemaNoDocumento(proximo);
        salvarTemaUsuario(usuarioAtual.id, proximo);
        return proximo;
      });
    },
    [usuarioAtual.id],
  );

  const definirCorDestaque = useCallback(
    (accent: CorDestaque) => {
      setTema((prev) => {
        const proximo: PreferenciasTema = { ...prev, accent };
        aplicarTemaNoDocumento(proximo);
        salvarTemaUsuario(usuarioAtual.id, proximo);
        return proximo;
      });
    },
    [usuarioAtual.id],
  );

  const restaurarTemaPadrao = useCallback(() => {
    setTema(TEMA_PADRAO);
    aplicarTemaNoDocumento(TEMA_PADRAO);
    salvarTemaUsuario(usuarioAtual.id, TEMA_PADRAO);
    mostrarToast("Tema padrão (Preto + Vermelho) restaurado");
  }, [mostrarToast, usuarioAtual.id]);

  const registrarSheetAberta = useCallback(() => {
    setSheetsAbertas((c) => c + 1);
    return () => {
      setSheetsAbertas((c) => Math.max(0, c - 1));
    };
  }, []);

  const alternarCargoPreview = useCallback(() => {
    setIsAdmin((prev) => {
      const next = !prev;
      mostrarToast(
        next
          ? "Agora você vê o site como staff"
          : "Agora você vê o site como jogador",
      );
      return next;
    });
  }, [mostrarToast]);

  const aplicarCupom = useCallback(
    (codigoBruto: string): { ok: boolean; erro?: string } => {
      const codigo = codigoBruto.trim().toUpperCase();
      if (!codigo) {
        return { ok: false, erro: "Digite um código de cupom." };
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
    [mostrarToast],
  );

  const criarPostMural = useCallback(
    ({ tipo, titulo, texto }: NovoPostInput) => {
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
    },
    [mostrarToast],
  );

  const ajustarRyoComDesfazer = useCallback(
    (jogadorId: string, quantidade: number, sinal: 1 | -1) => {
      const alvo = jogadores.find((j) => j.id === jogadorId);
      if (!alvo) return;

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
            descricao:
              sinal > 0 ? "Recebido da staff" : "Removido pela staff",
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
          acao: `${sinal > 0 ? "Deu" : "Tirou"} ${formatarRyo(quantidade)} Ryō ${sinal > 0 ? "para" : "de"} ${alvo.usuario}`,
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
    },
    [jogadores, mostrarToast],
  );

  const adicionarNotaJogador = useCallback(
    (jogadorId: string, texto: string) => {
      const alvo = jogadores.find((j) => j.id === jogadorId);
      if (!alvo) return;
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
    },
    [jogadores, mostrarToast],
  );

  const alterarStatusNota = useCallback(
    (jogadorId: string, notaId: string, novoStatus: StatusNota) => {
      const alvo = jogadores.find((j) => j.id === jogadorId);
      const nota = alvo?.notas.find((n) => n.id === notaId);
      if (!alvo || !nota || nota.status === novoStatus) return;

      const statusAnterior = nota.status;
      const agora = formatarAgora();
      const labelNovo = STATUS_NOTA_META[novoStatus].label.toLowerCase();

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
    [jogadores, mostrarToast],
  );

  const salvarItemMock = useCallback(
    (input: SalvarItemInput) => {
      const agora = formatarAgora();
      if (input.id) {
        const anterior = itens.find((i) => i.id === input.id);
        setItens((prev) =>
          prev.map((i) =>
            i.id === input.id ? { ...i, ...input, id: i.id } : i,
          ),
        );
        setAuditoria((prev) => [
          {
            id: `log-${Date.now()}`,
            horario: agora,
            staff: "Você",
            acao: `Editou o item ${input.nome}`,
            valorAnterior: anterior
              ? `両 ${formatarRyo(anterior.preco)} · est. ${anterior.estoque}`
              : "—",
            valorNovo: `両 ${formatarRyo(input.preco)} · est. ${input.estoque}`,
          },
          ...prev,
        ]);
        mostrarToast(`Item "${input.nome}" atualizado (prévia)`);
      } else {
        const novoId = itens.reduce((max, i) => Math.max(max, i.id), 0) + 1;
        setItens((prev) => [{ ...input, id: novoId, ativo: true }, ...prev]);
        setAuditoria((prev) => [
          {
            id: `log-${Date.now()}`,
            horario: agora,
            staff: "Você",
            acao: `Cadastrou o item ${input.nome}`,
            valorAnterior: "—",
            valorNovo: `両 ${formatarRyo(input.preco)} · est. ${input.estoque}`,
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

  const value = useMemo<AppContextValue>(
    () => ({
      isAdmin,
      alternarCargoPreview,
      usuarioAtual,
      saldo: usuarioAtual.ryo,
      tema,
      definirModoTema,
      definirCorDestaque,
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
      eventoFimMs,
      cupomAtivo,
      descontoCupom,
      aplicarCupom,
      criarPostMural,
      ajustarRyoComDesfazer,
      adicionarNotaJogador,
      alterarStatusNota,
      salvarItemMock,
      fundoInerte: sheetsAbertas > 0,
      registrarSheetAberta,
      toast,
      mostrarToast,
      fecharToast,
    }),
    [
      isAdmin,
      alternarCargoPreview,
      usuarioAtual,
      tema,
      definirModoTema,
      definirCorDestaque,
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
      eventoFimMs,
      cupomAtivo,
      descontoCupom,
      aplicarCupom,
      criarPostMural,
      ajustarRyoComDesfazer,
      adicionarNotaJogador,
      alterarStatusNota,
      salvarItemMock,
      sheetsAbertas,
      registrarSheetAberta,
      toast,
      mostrarToast,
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
