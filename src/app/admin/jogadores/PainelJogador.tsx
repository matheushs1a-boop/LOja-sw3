"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import {
  ajustarItemJogador,
  ajustarRyo,
  alterarNotaStaff,
  cancelarMissaoJogador,
  carregarDetalheJogador,
  definirCargoStaff,
  definirTimerMissaoJogador,
  ocultarTransacaoStaff,
  salvarAnotacaoJogador,
  salvarFichaCombateJogador,
} from "@/app/admin/actions";
import { useChaveOperacao } from "@/lib/use-chave-operacao";
import { formatarDataBrasilia, formatarRyo, STATUS_NOTA_META } from "@/lib/format";
import type {
  CargoUsuario,
  DetalheJogadorStaff,
  ItemLoja,
  JogadorPerfil,
  MissaoTipo,
  NotaJogador,
  StatusNota,
  TimerMissaoJogador,
  TransacaoRyo,
} from "@/types";
import { AjusteXpStaff } from "./AjusteXpStaff";
import "./painel-jogador.css";
import { campoBrasiliaParaIso, isoParaCampoBrasilia } from "@/lib/campo-data";

const MSG_FALHA_REDE = "Falha de conexão com o servidor. Confira a internet e tente de novo.";

const TIPO_MISSAO_LABEL: Record<MissaoTipo, string> = {
  diaria: "Diária",
  intermediaria: "Tridiária",
  avancada: "Semanal",
};

const TODOS_STATUS: [StatusNota, string][] = [
  ["pendente", STATUS_NOTA_META.pendente.label],
  ["feito", STATUS_NOTA_META.feito.label],
  ["gerado", STATUS_NOTA_META.gerado.label],
];

type AbaId = "overview" | "notes" | "inventory" | "combat" | "history";
type FiltroNota = "todas" | StatusNota;
type FiltroHistorico = "todas" | "entradas" | "saidas";
type Modo = null | "dar" | "retirar" | "nota" | "dar-item" | "retirar-item";

interface Pendente {
  tipo: "moeda" | "item";
  moeda?: "sryo" | "s_token";
  sinal: 1 | -1;
  quantidade: number;
  motivo: string;
  itemId?: number;
}

type IconeNome =
  | "grid"
  | "note"
  | "box"
  | "sword"
  | "clock"
  | "wallet"
  | "plus"
  | "minus"
  | "cross"
  | "shield"
  | "edit"
  | "trash"
  | "external"
  | "arrowDown"
  | "arrowUp"
  | "timer";

function Icone({ nome, tamanho }: { nome: IconeNome; tamanho?: "sm" | "xs" }) {
  const cls = tamanho === "sm" ? "pj-ic pj-ic-sm" : tamanho === "xs" ? "pj-ic pj-ic-xs" : "pj-ic";
  return (
    <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
      {nome === "grid" ? (
        <>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </>
      ) : nome === "note" ? (
        <>
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 8h6M9 12h6M9 16h4" />
        </>
      ) : nome === "box" ? (
        <path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5l9 4" />
      ) : nome === "sword" ? (
        <path d="m14 4 6-1-1 6L9 19l-4-4zM4 12l8 8M3 21l4-4" />
      ) : nome === "clock" ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      ) : nome === "wallet" ? (
        <>
          <rect x="3" y="5" width="18" height="15" rx="3" />
          <path d="M3 8V6a2 2 0 0 1 2-2l12-2v3M21 11h-5a2 2 0 0 0 0 4h5" />
        </>
      ) : nome === "plus" ? (
        <path d="M12 5v14M5 12h14" />
      ) : nome === "minus" ? (
        <path d="M5 12h14" />
      ) : nome === "cross" ? (
        <path d="m6 6 12 12M18 6 6 18" />
      ) : nome === "shield" ? (
        <>
          <path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6z" />
          <path d="m9 12 2 2 4-4" />
        </>
      ) : nome === "edit" ? (
        <path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4" />
      ) : nome === "trash" ? (
        <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" />
      ) : nome === "external" ? (
        <path d="M14 4h6v6M10 14 20 4M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      ) : nome === "arrowDown" ? (
        <path d="M12 5v14m0 0-5-5m5 5 5-5" />
      ) : nome === "arrowUp" ? (
        <path d="M12 19V5m0 0-5 5m5-5 5 5" />
      ) : (
        <>
          <path d="M10 2h4M12 14l3-3" />
          <circle cx="12" cy="14" r="8" />
        </>
      )}
    </svg>
  );
}

function isoParaCampoLocal(iso: string | null, padraoMs: number): string {
  return isoParaCampoBrasilia(iso) || isoParaCampoBrasilia(padraoMs);
}

function formatarRestante(iso: string): string {
  const ms = Math.max(0, Date.parse(iso) - Date.now());
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (d > 0) return `${d}d ${String(h).padStart(2, "0")}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}min`;
  return `${Math.max(1, m)}min`;
}

function classeBadgeStatus(status: StatusNota): string {
  if (status === "feito") return "pj-badge is-done";
  if (status === "gerado") return "pj-badge is-generated";
  return "pj-badge";
}

function legendaNota(nota: NotaJogador): string {
  const meta = STATUS_NOTA_META[nota.status];
  const acao = nota.status === "pendente" ? "Criada" : `Marcada como ${meta.label.toLowerCase()}`;
  return `${acao} por ${nota.alteradoPor}, ${nota.alteradoEm}`;
}

const ABAS: { id: AbaId; rotulo: string; icone: IconeNome }[] = [
  { id: "overview", rotulo: "Visão geral", icone: "grid" },
  { id: "notes", rotulo: "Notas", icone: "note" },
  { id: "inventory", rotulo: "Inventário", icone: "box" },
  { id: "combat", rotulo: "Ficha", icone: "sword" },
  { id: "history", rotulo: "Histórico", icone: "clock" },
];

export function PainelJogador({
  jogador,
  onFechar,
  abaInicial = "overview",
}: {
  jogador: JogadorPerfil | null;
  onFechar: () => void;
  abaInicial?: AbaId;
}) {
  const {
    itens,
    usuarioAtual,
    aplicarResumoJogador,
    ajustarRyoComDesfazer,
    adicionarNotaJogador,
    recarregarDadosStaff,
    alterarStatusNota,
    mostrarToast,
  } = useApp();
  const chaveOp = useChaveOperacao();
  const ehDono = usuarioAtual?.cargo === "dono";

  const [abaAtiva, setAbaAtiva] = useState<AbaId>(abaInicial);
  const removendoLinhaRef = useRef<string | null>(null);
  const [removendoLinha, setRemovendoLinha] = useState<string | null>(null);
  const [filtroNota, setFiltroNota] = useState<FiltroNota>("todas");
  const [filtroHist, setFiltroHist] = useState<FiltroHistorico>("todas");

  const [detalhe, setDetalhe] = useState<DetalheJogadorStaff | null>(null);
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>(null);
  const [moeda, setMoeda] = useState<"sryo" | "s_token">("sryo");
  const [qtd, setQtd] = useState("");
  const [motivo, setMotivo] = useState("");
  const [itemId, setItemId] = useState("");
  const [texto, setTexto] = useState("");
  const [editandoNotaId, setEditandoNotaId] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState<Pendente | null>(null);
  const [enviando, setEnviando] = useState(false);

  const [hpBase, setHpBase] = useState("100");
  const [chBase, setChBase] = useState("100");
  const [esBase, setEsBase] = useState("0");
  const [obsInterna, setObsInterna] = useState("");
  const [salvandoExtra, setSalvandoExtra] = useState(false);
  const [cargoNovo, setCargoNovo] = useState<CargoUsuario>(jogador?.cargo ?? "jogador");
  const [timerEditando, setTimerEditando] = useState<{ missaoId: number; local: string } | null>(null);
  const [salvandoTimer, setSalvandoTimer] = useState(false);

  const subDialogRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<AbaId, HTMLButtonElement | null>>({
    overview: null,
    notes: null,
    inventory: null,
    combat: null,
    history: null,
  });

  const mapaItens = useMemo(() => {
    const mapa = new Map<number, ItemLoja>();
    for (const it of itens) mapa.set(it.id, it);
    return mapa;
  }, [itens]);

  // Guarda contra resposta atrasada: abrir A e logo depois B não pode mostrar os dados de A no painel de B.
  const jogadorAtualRef = useRef<string | null>(jogador?.id ?? null);

  const recarregar = useCallback(async () => {
    if (!jogador) return;
    const idPedido = jogador.id;
    let r: Awaited<ReturnType<typeof carregarDetalheJogador>>;
    try {
      r = await carregarDetalheJogador(idPedido);
    } catch {
      if (jogadorAtualRef.current === idPedido) setErroDetalhe(MSG_FALHA_REDE);
      return;
    }
    if (jogadorAtualRef.current !== idPedido) return;
    if (r.ok) {
      setDetalhe(r.data);
      setHpBase(String(r.data.fichaBase?.hpMax ?? 100));
      setChBase(String(r.data.fichaBase?.chakraMax ?? 100));
      setEsBase(String(r.data.fichaBase?.escudoMax ?? 0));
      setObsInterna(r.data.anotacaoInterna ?? "");
      setErroDetalhe(null);
    } else setErroDetalhe(r.mensagem);
  }, [jogador]);

  useEffect(() => {
    setAbaAtiva(abaInicial);
    setFiltroNota("todas");
    setFiltroHist("todas");
    setModo(null);
    setPendente(null);
    setErro(null);
    setDetalhe(null);
    setErroDetalhe(null);
    jogadorAtualRef.current = jogador?.id ?? null;
    setEditandoNotaId(null);
    setTimerEditando(null);
    setCargoNovo(jogador?.cargo ?? "jogador");
    void recarregar();
  }, [jogador?.id, abaInicial]); // eslint-disable-line react-hooks/exhaustive-deps

  const subModalAberto = Boolean(modo || pendente);

  useEffect(() => {
    if (!subModalAberto) return;
    const timer = setTimeout(() => {
      const alvo = subDialogRef.current?.querySelector<HTMLElement>("[data-sub-focus], input, select, textarea, button");
      alvo?.focus();
    }, 20);
    return () => clearTimeout(timer);
  }, [subModalAberto, modo, pendente]);

  if (!jogador) return null;

  const notasPendentes = jogador.notas.filter((n) => n.status === "pendente");
  const pend = notasPendentes.length;
  const notasFiltradas =
    filtroNota === "todas" ? jogador.notas : jogador.notas.filter((n) => n.status === filtroNota);

  const extratoCompleto = detalhe?.extrato ?? [];
  const extratoFiltrado =
    filtroHist === "todas"
      ? extratoCompleto
      : filtroHist === "entradas"
        ? extratoCompleto.filter((t) => t.valor >= 0)
        : extratoCompleto.filter((t) => t.valor < 0);

  const fecharSubModal = () => {
    setModo(null);
    setPendente(null);
    setEditandoNotaId(null);
    setErro(null);
  };

  const lidarFecharModal = () => {
    if (subModalAberto) {
      fecharSubModal();
      return;
    }
    onFechar();
  };

  const aoTeclarAba = (e: KeyboardEvent<HTMLButtonElement>, indice: number) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const proximoIndice =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? ABAS.length - 1
          : (indice + (e.key === "ArrowRight" ? 1 : -1) + ABAS.length) % ABAS.length;
    const prox = ABAS[proximoIndice];
    setAbaAtiva(prox.id);
    tabRefs.current[prox.id]?.focus();
  };

  const abrirModo = (m: Modo, itemPreSelecionado?: number) => {
    setModo(m);
    setPendente(null);
    setErro(null);
    setEditandoNotaId(null);
    setQtd("");
    setMoeda("sryo");
    setMotivo(
      m === "dar"
        ? "Recompensa da staff"
        : m === "retirar"
          ? "Ajuste removido pela staff"
          : m === "dar-item"
            ? "Entregue pela staff"
            : m === "retirar-item"
              ? "Removido pela staff"
              : "",
    );
    if (itemPreSelecionado !== undefined) {
      setItemId(String(itemPreSelecionado));
    } else if (m === "retirar-item") {
      setItemId(detalhe?.inventario[0] ? String(detalhe.inventario[0].itemId) : itens[0] ? String(itens[0].id) : "");
    } else {
      setItemId(itens[0] ? String(itens[0].id) : "");
    }
    setTexto("");
  };

  const revisar = (e: FormEvent) => {
    e.preventDefault();
    const n = parseInt(qtd, 10);
    if (!Number.isFinite(n) || n <= 0) return setErro("Digite uma quantidade maior que zero.");
    if (motivo.trim().length < 3) return setErro("Escreva o motivo (mínimo 3 caracteres). Ele vai para a auditoria.");
    if (modo === "retirar") {
      const saldoAtual = moeda === "s_token" ? jogador.stoken : jogador.ryo;
      const nomeMoeda = moeda === "s_token" ? "S Token" : "S Ryō";
      if (n > saldoAtual) return setErro(`${jogador.nome} tem só ${formatarRyo(saldoAtual)} ${nomeMoeda}.`);
    }
    if (modo === "dar-item" || modo === "retirar-item") {
      if (!itemId) return setErro("Escolha um item.");
      if (n > 999) return setErro("Ajuste no máximo 999 de uma vez.");
      if (modo === "retirar-item") {
        const atual = detalhe?.inventario.find((i) => i.itemId === Number(itemId))?.quantidade ?? 0;
        if (n > atual) return setErro(`${jogador.nome} possui apenas ${atual}× desse item.`);
      }
    }
    setErro(null);
    setPendente({
      tipo: modo === "dar-item" || modo === "retirar-item" ? "item" : "moeda",
      moeda,
      sinal: modo === "retirar" || modo === "retirar-item" ? -1 : 1,
      quantidade: n,
      motivo: motivo.trim(),
      itemId: modo === "dar-item" || modo === "retirar-item" ? Number(itemId) : undefined,
    });
  };

  const confirmar = async () => {
    if (!pendente || enviando) return;
    const chave = chaveOp.para(jogador?.id, pendente);
    setEnviando(true);
    try {
      if (pendente.tipo === "moeda") {
        if (pendente.moeda === "s_token") {
          const r = await ajustarRyo({
            jogadorId: jogador.id,
            valor: pendente.sinal * pendente.quantidade,
            motivo: pendente.motivo,
            moeda: "s_token",
            chave,
          });
          if (!r.ok) return setErro(r.mensagem);
          mostrarToast(
            `${pendente.sinal > 0 ? "+" : "−"}${formatarRyo(pendente.quantidade)} S Token para ${jogador.usuario}`,
          );
          aplicarResumoJogador(jogador.id, { stoken: r.data.saldo });
          void recarregar();
        } else {
          const r = await ajustarRyoComDesfazer(jogador.id, pendente.quantidade, pendente.sinal, pendente.motivo, chave);
          if (!r.ok) return setErro(r.erro ?? "Não foi possível ajustar o saldo.");
          void recarregar();
        }
      } else {
        const item = itens.find((i) => i.id === pendente.itemId);
        const r = await ajustarItemJogador({
          jogadorId: jogador.id,
          itemId: pendente.itemId,
          quantidade: pendente.sinal * pendente.quantidade,
          motivo: pendente.motivo,
          chave,
        });
        if (!r.ok) return setErro(r.mensagem);
        mostrarToast(
          pendente.sinal > 0
            ? `Você deu ${pendente.quantidade}× ${item?.nome ?? "item"} para ${jogador.usuario}`
            : `Você retirou ${pendente.quantidade}× ${item?.nome ?? "item"} de ${jogador.usuario}`,
        );
        void recarregar();
      }
      chaveOp.concluir();
      setModo(null);
      setPendente(null);
    } catch {
      setErro(MSG_FALHA_REDE);
    } finally {
      setEnviando(false);
    }
  };

  const salvarNota = async (e: FormEvent) => {
    e.preventDefault();
    if (texto.trim().length < 3) return setErro("Escreva uma nota com pelo menos 3 caracteres.");
    setEnviando(true);
    try {
      if (editandoNotaId !== null) {
        const r = await alterarNotaStaff({ id: editandoNotaId, texto: texto.trim() });
        if (!r.ok) return setErro(r.mensagem);
        mostrarToast("Nota atualizada.");
        await recarregarDadosStaff();
        setModo(null);
        setEditandoNotaId(null);
        return;
      }
      const r = await adicionarNotaJogador(jogador.id, texto);
      if (!r.ok) return setErro(r.erro ?? "Não foi possível criar a nota.");
      setModo(null);
    } catch {
      setErro(MSG_FALHA_REDE);
    } finally {
      setEnviando(false);
    }
  };

  const apagarNota = async (notaDbId: number) => {
    if (!window.confirm("Apagar esta nota do jogador?")) return;
    setEnviando(true);
    try {
      const r = await alterarNotaStaff({ id: notaDbId, texto: null });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast("Nota apagada.");
      await recarregarDadosStaff();
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setEnviando(false);
    }
  };

  const salvarCargo = async () => {
    if (cargoNovo === jogador.cargo) return;
    if (!window.confirm(`Alterar o cargo de ${jogador.nome} para “${cargoNovo}”?`)) return;
    setSalvandoExtra(true);
    try {
      const r = await definirCargoStaff({ jogadorId: jogador.id, cargo: cargoNovo });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(`Cargo de ${jogador.nome} atualizado para ${cargoNovo}.`);
      await recarregarDadosStaff();
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setSalvandoExtra(false);
    }
  };

  const aplicarTimerMissao = async (missao: TimerMissaoJogador, disponivelEmIso: string | null) => {
    setSalvandoTimer(true);
    try {
      const r = await definirTimerMissaoJogador({
        jogadorId: jogador.id,
        missaoId: missao.missaoId,
        disponivelEmIso,
      });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(
        disponivelEmIso
          ? `Timer individual de “${missao.titulo}” definido para ${jogador.nome}.`
          : `Timer de “${missao.titulo}” zerado para ${jogador.nome}.`,
      );
      setTimerEditando(null);
      await recarregar();
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setSalvandoTimer(false);
    }
  };

  const cancelarEmAndamento = async (comRecarga: boolean) => {
    if (
      comRecarga &&
      !window.confirm(
        `Cancelar a missão em andamento de ${jogador.nome} COM recarga? O jogador perde a missão e precisa esperar o tempo de recarga para pegá-la de novo.`,
      )
    )
      return;
    setSalvandoTimer(true);
    try {
      const r = await cancelarMissaoJogador({ jogadorId: jogador.id, comRecarga });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(
        comRecarga
          ? `Missão em andamento de ${jogador.nome} cancelada com recarga.`
          : `Missão em andamento de ${jogador.nome} liberada sem recarga.`,
      );
      await recarregar();
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setSalvandoTimer(false);
    }
  };

  const salvarFichaCombate = async (e: FormEvent) => {
    e.preventDefault();
    if (!detalhe) return mostrarToast("Aguarde os dados do jogador carregarem antes de salvar.", { erro: true });
    const hpN = Math.max(1, parseInt(hpBase, 10) || 100);
    const chN = Math.max(0, parseInt(chBase, 10) || 0);
    const esN = Math.max(0, parseInt(esBase, 10) || 0);
    setSalvandoExtra(true);
    try {
      const r = await salvarFichaCombateJogador({
        jogadorId: jogador.id,
        hpMax: hpN,
        chakraMax: chN,
        escudoMax: esN,
      });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      setHpBase(String(hpN));
      setChBase(String(chN));
      setEsBase(String(esN));
      mostrarToast("Ficha base de combate salva.");
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setSalvandoExtra(false);
    }
  };

  const salvarObsInterna = async () => {
    if (!detalhe) return mostrarToast("Aguarde os dados do jogador carregarem antes de salvar.", { erro: true });
    setSalvandoExtra(true);
    try {
      const r = await salvarAnotacaoJogador({ jogadorId: jogador.id, texto: obsInterna });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast("Anotação interna salva.");
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setSalvandoExtra(false);
    }
  };

  const removerLinhaExtrato = async (t: TransacaoRyo) => {
    if (removendoLinhaRef.current !== null) return;
    if (!window.confirm("Remover esta linha do extrato? O saldo e a compra serão preservados.")) return;
    let r: Awaited<ReturnType<typeof ocultarTransacaoStaff>>;
    removendoLinhaRef.current = t.id;
    setRemovendoLinha(t.id);
    try {
      r = await ocultarTransacaoStaff(t.id);
    } catch {
      return mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      removendoLinhaRef.current = null;
      setRemovendoLinha(null);
    }
    if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
    setDetalhe((prev) => prev && { ...prev, extrato: prev.extrato.filter((linha) => linha.id !== t.id) });
    mostrarToast("Linha removida do extrato.");
  };

  const itemPend = pendente?.itemId ? itens.find((i) => i.id === pendente.itemId) : null;
  const qtdAtualItem = pendente?.itemId
    ? (detalhe?.inventario.find((i) => i.itemId === pendente.itemId)?.quantidade ?? 0)
    : 0;
  const saldoBaseMoeda = pendente?.moeda === "s_token" ? jogador.stoken : jogador.ryo;
  const rotuloMoedaPend = pendente?.moeda === "s_token" ? "S Token" : "S Ryō";

  const renderLinhaInventario = (item: { itemId: number; nome: string; quantidade: number }, comAcao: boolean) => {
    const infoCatalogo = mapaItens.get(item.itemId);
    return (
      <div key={item.itemId} className="pj-row">
        <span className="pj-row-icon" aria-hidden="true">
          {infoCatalogo?.imagemUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={infoCatalogo.imagemUrl} alt="" loading="lazy" />
          ) : (
            <Icone nome="box" tamanho="sm" />
          )}
        </span>
        <div className="pj-row-main">
          <strong className="pj-row-title">{item.nome}</strong>
          {infoCatalogo?.categoria ? <div className="pj-meta">{infoCatalogo.categoria}</div> : null}
        </div>
        <span className="pj-qty">{formatarRyo(item.quantidade)} ×</span>
        {comAcao ? (
          <button
            type="button"
            className="pj-btn pj-btn-danger pj-btn-sm"
            onClick={() => abrirModo("retirar-item", item.itemId)}
          >
            Retirar
          </button>
        ) : null}
      </div>
    );
  };

  const renderLinhaExtrato = (t: TransacaoRyo, comRemover: boolean) => {
    const positivo = t.valor >= 0;
    const unidade = t.moeda === "token" ? "S Token" : "S Ryō";
    return (
      <div key={t.id} className="pj-row">
        <span className={`pj-row-icon ${positivo ? "is-pos" : "is-neg"}`} aria-hidden="true">
          <Icone nome={positivo ? "arrowUp" : "arrowDown"} tamanho="sm" />
        </span>
        <div className="pj-row-main">
          <strong className="pj-row-title">{t.descricao}</strong>
          <div className="pj-meta">{t.data}</div>
        </div>
        <span className={`pj-amount ${positivo ? "is-pos" : "is-neg"}`}>
          {positivo ? "+" : "−"}
          {formatarRyo(Math.abs(t.valor))} {unidade}
        </span>
        {comRemover ? (
          <button
            type="button"
            className="pj-btn pj-btn-danger pj-btn-sm"
            onClick={() => void removerLinhaExtrato(t)}
            disabled={removendoLinha === t.id}
            title="Remover esta linha do extrato"
          >
            <Icone nome="trash" tamanho="xs" />
            <span>Remover</span>
          </button>
        ) : null}
      </div>
    );
  };

  const renderCartaoNota = (n: NotaJogador, comControles: boolean) => (
    <div key={n.id} className={`pj-note is-${n.status}`}>
      <p className="pj-note-text">{n.texto}</p>
      <div className="pj-meta">{legendaNota(n)}</div>
      <div className="pj-note-bottom">
        <span className={classeBadgeStatus(n.status)}>{STATUS_NOTA_META[n.status].label}</span>
        {comControles ? (
          <div className="pj-note-tools">
            <select
              className="pj-status-select"
              aria-label="Alterar status da nota"
              value={n.status}
              disabled={enviando}
              onChange={(e) =>
                void alterarStatusNota(jogador.id, n.id, e.target.value as StatusNota).catch(() =>
                  mostrarToast(MSG_FALHA_REDE, { erro: true }),
                )
              }
            >
              {TODOS_STATUS.map(([chave, label]) => (
                <option key={chave} value={chave}>
                  {label}
                </option>
              ))}
            </select>
            {n.notaDbId !== undefined ? (
              <>
                <button
                  type="button"
                  className="pj-btn pj-btn-sm"
                  disabled={enviando}
                  onClick={() => {
                    setModo("nota");
                    setEditandoNotaId(n.notaDbId ?? null);
                    setTexto(n.texto);
                    setErro(null);
                  }}
                >
                  <Icone nome="edit" tamanho="xs" />
                  Editar
                </button>
                <button
                  type="button"
                  className="pj-btn pj-btn-danger pj-btn-sm"
                  disabled={enviando}
                  onClick={() => void apagarNota(n.notaDbId!)}
                >
                  <Icone nome="trash" tamanho="xs" />
                  Apagar
                </button>
              </>
            ) : null}
          </div>
        ) : (
          <button type="button" className="pj-text-btn" onClick={() => setAbaAtiva("notes")}>
            Gerenciar
          </button>
        )}
      </div>
    </div>
  );

  const tituloSubModal = pendente
    ? "Confirmar alteração"
    : modo === "dar"
      ? "Dar saldo"
      : modo === "retirar"
        ? "Retirar saldo"
        : modo === "dar-item"
          ? "Dar item"
          : modo === "retirar-item"
            ? "Retirar item"
            : editandoNotaId !== null
              ? "Editar nota"
              : "Criar nota";

  const descSubModal = pendente
    ? "Revise os dados antes de confirmar. A alteração será registrada na auditoria."
    : modo === "dar" || modo === "retirar"
      ? "Informe a moeda, a quantidade e o motivo da movimentação."
      : modo === "dar-item"
        ? "Selecione o item do catálogo e informe a quantidade para entregar."
        : modo === "retirar-item"
          ? "Selecione o item do inventário e informe a quantidade para retirar."
          : "Registre uma pendência, entrega ou observação para a staff.";

  return (
    <BottomSheet aberto={Boolean(jogador)} tituloId="pj-titulo" onFechar={lidarFecharModal} variante="modal">
      {/* Cabeçalho do jogador */}
      <header className="pj-top">
        <div className="pj-eyebrow">Administração / Jogadores</div>

        <div className="pj-profile">
          <div className="pj-avatar" aria-hidden="true">
            {jogador.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={jogador.avatarUrl} alt="" />
            ) : (
              jogador.nome.slice(0, 1)
            )}
          </div>

          <div className="pj-profile-info">
            <h2 id="pj-titulo" className="pj-profile-name">
              {jogador.nome}
            </h2>
            <div className="pj-profile-meta">
              <span>{jogador.usuario}</span>
              <span className="pj-dot" aria-hidden="true">
                ·
              </span>
              <span className="pj-rank">{jogador.rank}</span>
              {jogador.vila ? (
                <>
                  <span className="pj-dot" aria-hidden="true">
                    ·
                  </span>
                  <span>{jogador.vila}</span>
                </>
              ) : null}
              {jogador.cargo !== "jogador" ? (
                <span className="pj-role-badge">{jogador.cargo === "dono" ? "Dono" : jogador.cargo === "admin" ? "Admin" : "Staff"}</span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="pj-btn pj-btn-ghost pj-close"
            onClick={onFechar}
            aria-label="Fechar painel"
          >
            <Icone nome="cross" />
          </button>
        </div>

        <div className="pj-header-bottom">
          <p className="pj-hint">Gerencie os recursos, pendências e registros administrativos deste jogador.</p>
          <div className="pj-header-actions">
            <Link
              href={`/ninja/${encodeURIComponent(jogador.id)}?editar=1`}
              className="pj-btn"
              onClick={onFechar}
            >
              <Icone nome="external" tamanho="sm" />
              Editar ficha completa
            </Link>
            <button
              type="button"
              className="pj-btn pj-btn-primary"
              aria-pressed={modo === "nota"}
              onClick={() => abrirModo("nota")}
            >
              <Icone nome="plus" tamanho="sm" />
              Criar nota
            </button>
          </div>
        </div>
      </header>

      {/* Navegação por abas */}
      <nav className="pj-tabs" role="tablist" aria-label="Seções do jogador">
        {ABAS.map((aba, idx) => {
          const selecionada = abaAtiva === aba.id;
          return (
            <button
              key={aba.id}
              ref={(el) => {
                tabRefs.current[aba.id] = el;
              }}
              type="button"
              role="tab"
              id={`pj-tab-${aba.id}`}
              aria-selected={selecionada}
              aria-controls={`pj-panel-${aba.id}`}
              tabIndex={selecionada ? 0 : -1}
              className="pj-tab"
              onClick={() => setAbaAtiva(aba.id)}
              onKeyDown={(e) => aoTeclarAba(e, idx)}
            >
              <Icone nome={aba.icone} tamanho="sm" />
              <span>{aba.rotulo}</span>
              {aba.id === "notes" && pend > 0 ? <span className="pj-tab-count">{pend}</span> : null}
            </button>
          );
        })}
      </nav>

      {/* Conteúdo das abas */}
      <div className="pj-body">
        {erroDetalhe ? (
          <p className="pj-alert-err" role="alert">
            {erroDetalhe}
          </p>
        ) : null}

        {/* ABA 1: VISÃO GERAL */}
        {abaAtiva === "overview" ? (
          <section id="pj-panel-overview" role="tabpanel" aria-labelledby="pj-tab-overview">
            <div className="pj-section-head">
              <div>
                <h3>Visão geral</h3>
                <p>Principais saldos, pendências e atalhos administrativos.</p>
              </div>
            </div>

            <div className="pj-metrics">
              <div className="pj-metric">
                <div className="pj-metric-label">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/arte/s-ryo.webp" alt="" aria-hidden="true" className="pj-coin-img" width={16} height={16} />
                  <span>Saldo em Ryō</span>
                </div>
                <div className="pj-number">
                  {formatarRyo(jogador.ryo)} <small>S Ryō</small>
                </div>
              </div>

              <div className="pj-metric">
                <div className="pj-metric-label">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/arte/s-token.webp" alt="" aria-hidden="true" className="pj-coin-img" width={16} height={16} />
                  <span>Saldo em Tokens</span>
                </div>
                <div className="pj-number">
                  {formatarRyo(jogador.stoken)} <small>S Token</small>
                </div>
              </div>

              <div className="pj-metric">
                <div className="pj-metric-label">
                  <Icone nome="note" tamanho="sm" />
                  <span>Notas pendentes</span>
                </div>
                <div className="pj-number">
                  {pend} <small>{pend === 1 ? "nota" : "notas"}</small>
                </div>
              </div>
            </div>

            <div className="pj-grid">
              {/* Coluna esquerda: Ações rápidas + Inventário */}
              <div className="pj-col">
                <div className="pj-card">
                  <div className="pj-card-head">
                    <h4>
                      <Icone nome="wallet" tamanho="sm" />
                      Ações rápidas
                    </h4>
                  </div>
                  <div className="pj-quick-actions" role="group" aria-label="Ações rápidas">
                    <button
                      type="button"
                      className="pj-btn"
                      aria-pressed={modo === "dar"}
                      onClick={() => abrirModo("dar")}
                    >
                      <Icone nome="plus" tamanho="sm" />
                      Dar saldo
                    </button>
                    <button
                      type="button"
                      className="pj-btn"
                      aria-pressed={modo === "retirar"}
                      onClick={() => abrirModo("retirar")}
                    >
                      <Icone nome="minus" tamanho="sm" />
                      Retirar saldo
                    </button>
                    <button
                      type="button"
                      className="pj-btn"
                      aria-pressed={modo === "dar-item"}
                      onClick={() => abrirModo("dar-item")}
                    >
                      <Icone nome="box" tamanho="sm" />
                      Dar item
                    </button>
                    <button
                      type="button"
                      className="pj-btn"
                      aria-pressed={modo === "retirar-item"}
                      onClick={() => abrirModo("retirar-item")}
                    >
                      <Icone nome="minus" tamanho="sm" />
                      Retirar item
                    </button>
                  </div>
                  <div className="pj-info-box">
                    Alterações de saldo e inventário exigem motivo e são registradas automaticamente na auditoria.
                  </div>
                </div>

                <AjusteXpStaff
                  key={jogador.id}
                  jogadorId={jogador.id}
                  nomeJogador={jogador.nome}
                  xp={jogador.xp}
                  semTeto={jogador.semTetoNivel}
                  onToast={(m, erro) => mostrarToast(m, erro ? { erro: true } : undefined)}
                />

                <div className="pj-card">
                  <div className="pj-card-head">
                    <h4>
                      <Icone nome="box" tamanho="sm" />
                      Inventário
                    </h4>
                    <button type="button" className="pj-text-btn" onClick={() => setAbaAtiva("inventory")}>
                      Gerenciar →
                    </button>
                  </div>
                  {!detalhe ? (
                    <div className="pj-empty"><IndicadorCarregamento texto="Carregando inventário…" /></div>
                  ) : detalhe.inventario.length ? (
                    <div className="pj-list">
                      {detalhe.inventario.slice(0, 3).map((item) => renderLinhaInventario(item, false))}
                    </div>
                  ) : (
                    <div className="pj-empty">Inventário vazio.</div>
                  )}
                </div>
              </div>

              {/* Coluna direita: Notas pendentes + Atividade recente */}
              <div className="pj-col">
                <div className="pj-card">
                  <div className="pj-card-head">
                    <h4>
                      <Icone nome="note" tamanho="sm" />
                      Notas pendentes
                    </h4>
                    <button type="button" className="pj-text-btn" onClick={() => setAbaAtiva("notes")}>
                      Ver todas →
                    </button>
                  </div>
                  {notasPendentes.length ? (
                    <div className="pj-note-list">
                      {notasPendentes.slice(0, 2).map((n) => renderCartaoNota(n, false))}
                    </div>
                  ) : (
                    <div className="pj-empty">Nenhuma nota pendente.</div>
                  )}
                </div>

                <div className="pj-card">
                  <div className="pj-card-head">
                    <h4>
                      <Icone nome="clock" tamanho="sm" />
                      Atividade recente
                    </h4>
                    <button type="button" className="pj-text-btn" onClick={() => setAbaAtiva("history")}>
                      Ver histórico →
                    </button>
                  </div>
                  {!detalhe ? (
                    <div className="pj-empty"><IndicadorCarregamento texto="Carregando histórico…" /></div>
                  ) : detalhe.extrato.length ? (
                    <div className="pj-list">
                      {detalhe.extrato.slice(0, 3).map((t) => renderLinhaExtrato(t, false))}
                    </div>
                  ) : (
                    <div className="pj-empty">Nenhuma movimentação registrada.</div>
                  )}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* ABA 2: NOTAS */}
        {abaAtiva === "notes" ? (
          <section id="pj-panel-notes" role="tabpanel" aria-labelledby="pj-tab-notes" className="pj-stack">
            <div className="pj-section-head">
              <div>
                <h3 id="pj-notas">Notas do jogador</h3>
                <p>Entregas no RP, pendências e observações administrativas.</p>
              </div>
              <button type="button" className="pj-btn pj-btn-primary pj-btn-sm" onClick={() => abrirModo("nota")}>
                <Icone nome="plus" tamanho="xs" />
                Nova nota
              </button>
            </div>

            <div className="pj-filters" role="group" aria-label="Filtrar notas por status">
              {(
                [
                  ["todas", `Todas (${jogador.notas.length})`],
                  ["pendente", `Pendentes (${pend})`],
                  ["feito", `Feito (${jogador.notas.filter((n) => n.status === "feito").length})`],
                  ["gerado", `Gerado (${jogador.notas.filter((n) => n.status === "gerado").length})`],
                ] as [FiltroNota, string][]
              ).map(([chave, label]) => (
                <button
                  key={chave}
                  type="button"
                  className={`pj-filter-btn${filtroNota === chave ? " is-active" : ""}`}
                  onClick={() => setFiltroNota(chave)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="pj-card">
              {notasFiltradas.length ? (
                <div className="pj-note-list">{notasFiltradas.map((n) => renderCartaoNota(n, true))}</div>
              ) : (
                <div className="pj-empty">
                  {jogador.notas.length
                    ? "Nenhuma nota nesta categoria."
                    : "Sem notas. Use “Criar nota” para registrar uma entrega."}
                </div>
              )}
            </div>

            <div className="pj-card">
              <div className="pj-card-head">
                <h4 id="pj-obs">
                  <Icone nome="shield" tamanho="sm" />
                  Anotações internas da staff
                </h4>
              </div>
              <label className="pj-field" htmlFor="pj-obs-input">
                Visível apenas para a staff
                <textarea
                  id="pj-obs-input"
                  aria-label="Anotações internas da staff"
                  rows={3}
                  maxLength={2000}
                  value={obsInterna}
                  onChange={(e) => setObsInterna(e.target.value)}
                  placeholder="Registre observações relevantes sobre o jogador (nunca aparece para jogadores)..."
                />
              </label>
              <div className="pj-form-foot">
                <span className="pj-hint">Não aparece no perfil público do jogador.</span>
                <button
                  type="button"
                  className="pj-btn pj-btn-primary"
                  disabled={salvandoExtra || !detalhe}
                  onClick={() => void salvarObsInterna()}
                >
                  {salvandoExtra ? "Salvando…" : "Salvar anotação"}
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {/* ABA 3: INVENTÁRIO */}
        {abaAtiva === "inventory" ? (
          <section id="pj-panel-inventory" role="tabpanel" aria-labelledby="pj-tab-inventory">
            <div className="pj-section-head">
              <div>
                <h3 id="pj-inv">Inventário</h3>
                <p>Itens atualmente em posse do jogador.</p>
              </div>
              <button type="button" className="pj-btn pj-btn-primary" onClick={() => abrirModo("dar-item")}>
                <Icone nome="plus" tamanho="sm" />
                Dar item
              </button>
            </div>

            <div className="pj-card">
              <div className="pj-card-head">
                <h4>
                  <Icone nome="box" tamanho="sm" />
                  Itens cadastrados
                </h4>
                <span className="pj-hint">
                  {detalhe
                    ? `${detalhe.inventario.length} ${detalhe.inventario.length === 1 ? "tipo de item" : "tipos de item"}`
                    : <IndicadorCarregamento compacto />}
                </span>
              </div>

              {!detalhe ? (
                <div className="pj-empty"><IndicadorCarregamento texto="Carregando inventário…" /></div>
              ) : detalhe.inventario.length ? (
                <div className="pj-list">
                  {detalhe.inventario.map((item) => renderLinhaInventario(item, true))}
                </div>
              ) : (
                <div className="pj-empty">Inventário vazio.</div>
              )}
            </div>
          </section>
        ) : null}

        {/* ABA 4: FICHA */}
        {abaAtiva === "combat" ? (
          <section id="pj-panel-combat" role="tabpanel" aria-labelledby="pj-tab-combat" className="pj-stack">
            <div className="pj-section-head">
              <div>
                <h3 id="pj-ficha">Ficha de combate</h3>
                <p>Atributos base, timers individuais de missões e permissões do jogador.</p>
              </div>
              <Link href={`/ninja/${encodeURIComponent(jogador.id)}`} className="pj-btn pj-btn-sm" onClick={onFechar}>
                <Icone nome="external" tamanho="xs" />
                Abrir ficha completa
              </Link>
            </div>

            <form className="pj-card" onSubmit={salvarFichaCombate}>
              <div className="pj-card-head">
                <h4>
                  <Icone nome="sword" tamanho="sm" />
                  Atributos base de combate
                </h4>
              </div>

              <div className="pj-fields-3">
                <label className="pj-field" htmlFor="pj-hp-max">
                  HP máximo
                  <input
                    id="pj-hp-max"
                    type="number"
                    min={1}
                    value={hpBase}
                    onChange={(e) => setHpBase(e.target.value)}
                  />
                </label>
                <label className="pj-field" htmlFor="pj-ch-max">
                  Chakra máximo
                  <input
                    id="pj-ch-max"
                    type="number"
                    min={0}
                    value={chBase}
                    onChange={(e) => setChBase(e.target.value)}
                  />
                </label>
                <label className="pj-field" htmlFor="pj-es-max">
                  Escudo máximo
                  <input
                    id="pj-es-max"
                    type="number"
                    min={0}
                    value={esBase}
                    onChange={(e) => setEsBase(e.target.value)}
                  />
                </label>
              </div>

              <div className="pj-form-foot">
                <span className="pj-hint">Vale a partir do próximo combate.</span>
                <button type="submit" className="pj-btn pj-btn-primary" disabled={salvandoExtra || !detalhe}>
                  {salvandoExtra ? "Salvando…" : "Salvar ficha"}
                </button>
              </div>

              {detalhe?.maximos ? (
                <div className="pj-info-box">
                  <div className="pj-card-head" style={{ marginBottom: 10 }}>
                    <h4>Dados lidos do bot Iro</h4>
                    <span className="pj-badge is-generated">Referência</span>
                  </div>
                  <div className="pj-ref-grid">
                    <div>
                      <div className="pj-meta">HP</div>
                      <div className="pj-ref-val">
                        {detalhe.maximos.hpMax != null ? formatarRyo(detalhe.maximos.hpMax) : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="pj-meta">Chakra</div>
                      <div className="pj-ref-val">
                        {detalhe.maximos.chakraMax != null ? formatarRyo(detalhe.maximos.chakraMax) : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="pj-meta">Defesa</div>
                      <div className="pj-ref-val">{formatarRyo(detalhe.maximos.escudoMax ?? 0)}</div>
                    </div>
                  </div>
                </div>
              ) : null}
            </form>

            <div className="pj-card">
              <div className="pj-card-head">
                <h4 id="pj-timers">
                  <Icone nome="timer" tamanho="sm" />
                  Timers de missões (individual)
                </h4>
              </div>
              <p className="pj-hint" style={{ marginBottom: 14 }}>
                Cada jogador possui recarga independente. Ajuste ou zere abaixo apenas para {jogador.nome}.
              </p>

              {!detalhe ? (
                <div className="pj-empty"><IndicadorCarregamento texto="Carregando timers…" /></div>
              ) : detalhe.timersMissoes && detalhe.timersMissoes.length > 0 ? (
                <div className="pj-list">
                  {detalhe.timersMissoes.map((tm) => {
                    const aberto = timerEditando?.missaoId === tm.missaoId;
                    return (
                      <div key={tm.missaoId} className="pj-row-block">
                        <div className="pj-row-head">
                          <div className="pj-row-main">
                            <strong className="pj-row-title">
                              {tm.titulo}{" "}
                              <span className="pj-meta" style={{ fontWeight: 500 }}>
                                ({TIPO_MISSAO_LABEL[tm.tipo]} · Rank {tm.rank})
                              </span>
                            </strong>
                            <div className="pj-meta">
                              {tm.estado === "em_andamento"
                                ? "Em andamento agora"
                                : tm.disponivelEm
                                  ? `${tm.estado === "aguardando" ? "Aguardando avaliação · " : ""}Volta em ${formatarRestante(tm.disponivelEm)} (${formatarDataBrasilia(tm.disponivelEm)})`
                                  : "Disponível agora"}
                            </div>
                          </div>

                          <div className="pj-inline-row">
                            {tm.estado === "em_andamento" ? (
                              <>
                                <button
                                  type="button"
                                  className="pj-btn pj-btn-sm"
                                  disabled={salvandoTimer}
                                  onClick={() => void cancelarEmAndamento(false)}
                                >
                                  Destravar
                                </button>
                                <button
                                  type="button"
                                  className="pj-btn pj-btn-danger pj-btn-sm"
                                  disabled={salvandoTimer}
                                  onClick={() => void cancelarEmAndamento(true)}
                                >
                                  Cancelar c/ recarga
                                </button>
                              </>
                            ) : (
                              <>
                                {tm.disponivelEm ? (
                                  <button
                                    type="button"
                                    className="pj-btn pj-btn-success pj-btn-sm"
                                    disabled={salvandoTimer}
                                    onClick={() => void aplicarTimerMissao(tm, null)}
                                  >
                                    Zerar timer
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className="pj-btn pj-btn-sm"
                                  disabled={salvandoTimer}
                                  onClick={() =>
                                    setTimerEditando(
                                      aberto
                                        ? null
                                        : {
                                            missaoId: tm.missaoId,
                                            local: isoParaCampoLocal(tm.disponivelEm, Date.now() + 24 * 3_600_000),
                                          },
                                    )
                                  }
                                >
                                  {aberto ? "Fechar" : tm.disponivelEm ? "Ajustar" : "Definir timer"}
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {aberto && timerEditando ? (
                          <div className="pj-timer-editor">
                            <div className="pj-inline-row">
                              {[
                                { rotulo: "+1h", horas: 1 },
                                { rotulo: "+6h", horas: 6 },
                                { rotulo: "+24h", horas: 24 },
                                { rotulo: "+3d", horas: 72 },
                                { rotulo: "+7d", horas: 168 },
                              ].map((p) => (
                                <button
                                  key={p.rotulo}
                                  type="button"
                                  className="pj-btn pj-btn-sm"
                                  disabled={salvandoTimer}
                                  onClick={() =>
                                    void aplicarTimerMissao(
                                      tm,
                                      new Date(Date.now() + p.horas * 3_600_000).toISOString(),
                                    )
                                  }
                                >
                                  {p.rotulo}
                                </button>
                              ))}
                            </div>
                            <div className="pj-inline-row">
                              <input
                                type="datetime-local"
                                aria-label={`Novo prazo de ${tm.titulo} (horário de Brasília)`}
                                title="Horário de Brasília"
                                value={timerEditando.local}
                                onChange={(e) =>
                                  setTimerEditando({ missaoId: tm.missaoId, local: e.target.value })
                                }
                              />
                              <button
                                type="button"
                                className="pj-btn pj-btn-primary pj-btn-sm"
                                disabled={salvandoTimer}
                                onClick={() => {
                                  const iso = campoBrasiliaParaIso(timerEditando.local);
                                  if (!iso) {
                                    mostrarToast("Escolha uma data e hora válidas.", { erro: true });
                                    return;
                                  }
                                  void aplicarTimerMissao(tm, iso);
                                }}
                              >
                                Salvar prazo
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="pj-empty">Nenhuma missão ativa cadastrada.</div>
              )}
            </div>

            {ehDono ? (
              <div className="pj-card">
                <div className="pj-card-head">
                  <h4 id="pj-cargo">
                    <Icone nome="shield" tamanho="sm" />
                    Cargo no site (Dono)
                  </h4>
                </div>
                <div className="pj-cargo-row">
                  <select
                    aria-label="Cargo do jogador"
                    value={cargoNovo}
                    onChange={(e) => setCargoNovo(e.target.value as CargoUsuario)}
                  >
                    <option value="jogador">Jogador</option>
                    <option value="staff">Staff (Mod)</option>
                    <option value="admin">Admin</option>
                    <option value="dono">Dono</option>
                  </select>
                  <button
                    type="button"
                    className="pj-btn pj-btn-primary"
                    disabled={salvandoExtra || cargoNovo === jogador.cargo}
                    onClick={() => void salvarCargo()}
                  >
                    Salvar cargo
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* ABA 5: HISTÓRICO */}
        {abaAtiva === "history" ? (
          <section id="pj-panel-history" role="tabpanel" aria-labelledby="pj-tab-history">
            <div className="pj-section-head">
              <div>
                <h3 id="pj-hist">Histórico de saldo</h3>
                <p>Movimentações registradas no extrato financeiro deste jogador.</p>
              </div>
            </div>

            <div className="pj-filters" role="group" aria-label="Filtrar movimentações">
              {(
                [
                  ["todas", `Todas (${extratoCompleto.length})`],
                  ["entradas", `Entradas (${extratoCompleto.filter((t) => t.valor >= 0).length})`],
                  ["saidas", `Saídas (${extratoCompleto.filter((t) => t.valor < 0).length})`],
                ] as [FiltroHistorico, string][]
              ).map(([chave, label]) => (
                <button
                  key={chave}
                  type="button"
                  className={`pj-filter-btn${filtroHist === chave ? " is-active" : ""}`}
                  onClick={() => setFiltroHist(chave)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="pj-card">
              {!detalhe ? (
                <div className="pj-empty"><IndicadorCarregamento texto="Carregando histórico…" /></div>
              ) : extratoFiltrado.length ? (
                <div className="pj-list">
                  {extratoFiltrado.map((t) => renderLinhaExtrato(t, true))}
                </div>
              ) : (
                <div className="pj-empty">
                  {extratoCompleto.length
                    ? "Nenhuma movimentação nesta categoria."
                    : "Nenhuma movimentação registrada."}
                </div>
              )}
            </div>
          </section>
        ) : null}
      </div>

      {/* Rodapé administrativo */}
      <footer className="pj-bottom">
        <span className="pj-bottom-left">
          <Icone nome="shield" tamanho="xs" />
          Área administrativa · Acesso restrito à staff
        </span>
        <span>Alterações auditadas automaticamente</span>
      </footer>

      {/* Sub-modal para ações rápidas, confirmação e notas */}
      {subModalAberto ? (
        <div
          className="pj-sub-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharSubModal();
          }}
        >
          <div
            ref={subDialogRef}
            className="pj-sub-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pj-sub-titulo"
          >
            <h3 id="pj-sub-titulo">{tituloSubModal}</h3>
            <p className="pj-sub-desc">{descSubModal}</p>

            {/* Formulário de saldo / item */}
            {modo && modo !== "nota" && !pendente ? (
              <form onSubmit={revisar} noValidate>
                <div className="pj-sub-fields">
                  {modo === "dar" || modo === "retirar" ? (
                    <label className="pj-field" htmlFor="pj-moeda">
                      Moeda
                      <select
                        id="pj-moeda"
                        value={moeda}
                        onChange={(e) => setMoeda(e.target.value as "sryo" | "s_token")}
                      >
                        <option value="sryo">S Ryō (atual: {formatarRyo(jogador.ryo)})</option>
                        <option value="s_token">S Token (atual: {formatarRyo(jogador.stoken)})</option>
                      </select>
                    </label>
                  ) : (
                    <label className="pj-field" htmlFor="pj-item">
                      Item
                      <select id="pj-item" value={itemId} onChange={(e) => setItemId(e.target.value)}>
                        {(modo === "retirar-item" && detalhe?.inventario.length
                          ? detalhe.inventario.map((i) => ({ id: i.itemId, nome: `${i.nome} (${i.quantidade}×)` }))
                          : itens
                        ).map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.nome}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="pj-field" htmlFor="pj-qtd">
                    {modo === "dar-item"
                      ? "Quantidade para dar"
                      : modo === "retirar-item"
                        ? "Quantidade para retirar"
                        : modo === "dar"
                          ? `Quanto dar (${moeda === "s_token" ? "S Token" : "S Ryō"})`
                          : `Quanto retirar (${moeda === "s_token" ? "S Token" : "S Ryō"})`}
                    <input
                      id="pj-qtd"
                      data-sub-focus=""
                      type="number"
                      inputMode="numeric"
                      min={1}
                      placeholder="0"
                      value={qtd}
                      onChange={(e) => setQtd(e.target.value)}
                    />
                  </label>

                  <label className="pj-field" htmlFor="pj-motivo">
                    Motivo (obrigatório, vai para a auditoria)
                    <input
                      id="pj-motivo"
                      maxLength={200}
                      placeholder="Ex.: recompensa de missão"
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                    />
                  </label>

                  {erro ? (
                    <p className="pj-alert-err" role="alert" style={{ margin: 0 }}>
                      {erro}
                    </p>
                  ) : null}
                </div>

                <div className="pj-sub-actions">
                  <button type="button" className="pj-btn" onClick={fecharSubModal}>
                    Cancelar
                  </button>
                  <button type="submit" className="pj-btn pj-btn-primary">
                    Revisar
                  </button>
                </div>
              </form>
            ) : null}

            {/* Etapa de confirmação */}
            {pendente ? (
              <div role="region" aria-label="Confirmar alteração">
                <div className="pj-confirm-box">
                  <p className="pj-confirm-title">
                    {pendente.tipo === "moeda"
                      ? `${pendente.sinal > 0 ? "Dar" : "Retirar"} ${formatarRyo(pendente.quantidade)} ${rotuloMoedaPend} ${pendente.sinal > 0 ? "para" : "de"} ${jogador.nome}`
                      : `${pendente.sinal > 0 ? "Dar" : "Retirar"} ${pendente.quantidade}× ${itemPend?.nome ?? "item"} ${pendente.sinal > 0 ? "para" : "de"} ${jogador.nome}`}
                  </p>
                  <p className="pj-confirm-diff">
                    {pendente.tipo === "moeda" ? (
                      <>
                        <span>{formatarRyo(saldoBaseMoeda)}</span> →{" "}
                        <b>{formatarRyo(saldoBaseMoeda + pendente.sinal * pendente.quantidade)}</b> {rotuloMoedaPend}
                      </>
                    ) : (
                      <>
                        <span>{qtdAtualItem}</span> →{" "}
                        <b>{Math.max(0, qtdAtualItem + pendente.sinal * pendente.quantidade)}</b> no inventário
                      </>
                    )}
                  </p>
                  <div className="pj-meta">Motivo: {pendente.motivo}</div>
                </div>

                {erro ? (
                  <p className="pj-alert-err" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>
                    {erro}
                  </p>
                ) : null}

                <div className="pj-sub-actions">
                  <button type="button" className="pj-btn" onClick={() => setPendente(null)}>
                    Voltar
                  </button>
                  <button
                    type="button"
                    className={`pj-btn ${pendente.sinal < 0 ? "pj-btn-danger-solid" : "pj-btn-primary"}`}
                    data-sub-focus=""
                    disabled={enviando}
                    onClick={() => void confirmar()}
                  >
                    {enviando ? "Aplicando…" : "Confirmar ajuste"}
                  </button>
                </div>
              </div>
            ) : null}

            {/* Formulário de nota */}
            {modo === "nota" ? (
              <form onSubmit={salvarNota} noValidate>
                <div className="pj-sub-fields">
                  <label className="pj-field" htmlFor="pj-nota">
                    {editandoNotaId !== null ? "Descrição da nota" : "Nova nota"}
                    <textarea
                      id="pj-nota"
                      data-sub-focus=""
                      rows={3}
                      maxLength={300}
                      placeholder="Ex.: entregar a kunai no RP"
                      value={texto}
                      onChange={(e) => setTexto(e.target.value)}
                    />
                  </label>
                  {erro ? (
                    <p className="pj-alert-err" role="alert" style={{ margin: 0 }}>
                      {erro}
                    </p>
                  ) : null}
                </div>

                <div className="pj-sub-actions">
                  <button type="button" className="pj-btn" onClick={fecharSubModal}>
                    Cancelar
                  </button>
                  <button type="submit" className="pj-btn pj-btn-primary" disabled={enviando}>
                    {enviando ? "Salvando…" : editandoNotaId !== null ? "Salvar nota" : "Criar nota"}
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </BottomSheet>
  );
}
