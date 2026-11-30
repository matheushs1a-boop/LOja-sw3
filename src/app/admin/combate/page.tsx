"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { FichaCombate } from "@/components/FichaCombate";
import { BOSS_SLOT, RodaTurnos, type EstadoTurnosSync } from "@/components/RodaTurnos";
import { Selo, Vazio } from "@/components/staff/ui";
import {
  adicionarParticipantesCombate,
  alternarPassivaCombate,
  aplicarNoCombate,
  atualizarTurnosCombate,
  carregarCombate,
  desfazerNoCombate,
  editarBossCombate,
  editarParticipanteCombate,
  encerrarCombate,
  excluirPassivaCombate,
  fecharInscricoes,
  removerParticipanteCombate,
  salvarPassivaCombate,
  uploadImagemBoss,
} from "@/app/admin/combate/actions";
import { AbrirCombate } from "@/app/admin/combate/AbrirCombate";
import { useAdminDados } from "@/app/admin/AdminDados";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { aplicarRecurso, CHAVE_COMBATE_LOCAL, descreverAcao, descreverMudanca, pct } from "@/lib/combate";
import { formatarRyo } from "@/lib/format";
import { participanteMock } from "@/lib/mock-staff";
import type {
  CombateDetalhe,
  EventoCombate,
  ParticipanteCombate,
  PassivaCombate,
  RecursoCombate,
} from "@/types";

interface SnapshotMock {
  bossNome: string;
  bossTitulo: string;
  bossImagemUrl: string | null;
  bossHp: number;
  bossHpMax: number;
  rodada: number;
  vezAtual: number;
  posVisual: number;
  ordem: string[];
  pularCaidos: boolean;
  passivas: PassivaCombate[];
  lista: ParticipanteCombate[];
}

function horaAgora(): string {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AdminCombatePage() {
  const { modoSupabase, usuarioAtual, jogadores, mostrarToast, ajustarRyoComDesfazer } = useApp();
  const { combates, combatesMock, setCombatesMock, recarregar } = useAdminDados();
  const params = useSearchParams();
  const router = useRouter();

  const paramId = Number(params.get("c")) || null;
  const selecionadoId = useMemo(() => {
    if (paramId && combates.some((c) => c.id === paramId)) return paramId;
    return combates[0]?.id ?? null;
  }, [combates, paramId]);

  const [combateReal, setCombateReal] = useState<CombateDetalhe | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const [abrirAberto, setAbrirAberto] = useState(false);
  const [encerrarAberto, setEncerrarAberto] = useState(false);
  const [pagarIds, setPagarIds] = useState<Set<string>>(new Set());
  const [recompensaFinal, setRecompensaFinal] = useState("1500");

  // Modal Editar Boss
  const [modalBossAberto, setModalBossAberto] = useState(false);
  const [ebNome, setEbNome] = useState("");
  const [ebTitulo, setEbTitulo] = useState("");
  const [ebImg, setEbImg] = useState<string | null>(null);
  const [ebHp, setEbHp] = useState("600");
  const [ebMax, setEbMax] = useState("600");
  const [subindoImg, setSubindoImg] = useState(false);

  // Passivas
  const [verComoJogador, setVerComoJogador] = useState(false);
  const [ultimaReveladaId, setUltimaReveladaId] = useState<number | null>(null);
  const [modalPassivaAberto, setModalPassivaAberto] = useState(false);
  const [pvEditId, setPvEditId] = useState<number | null>(null);
  const [pvNome, setPvNome] = useState("");
  const [pvDesc, setPvDesc] = useState("");
  const [pvOculta, setPvOculta] = useState(true);
  const [pvErro, setPvErro] = useState<string | null>(null);

  // Modal Editar Participante
  const [editPart, setEditPart] = useState<ParticipanteCombate | null>(null);
  const [epHp, setEpHp] = useState("0");
  const [epCh, setEpCh] = useState("0");
  const [epEs, setEpEs] = useState("0");
  const [epEf, setEpEf] = useState("");

  // Modal Adicionar Ninja Atrasado
  const [modalAddAberto, setModalAddAberto] = useState(false);
  const [addMarcados, setAddMarcados] = useState<Set<string>>(new Set());

  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [bossVal, setBossVal] = useState("50");
  const [loteVal, setLoteVal] = useState("10");

  // Rastro de perda de HP do Boss
  const [bossPerdaPct, setBossPerdaPct] = useState(0);
  const prevBossHpRef = useRef<number | null>(null);
  const perdaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pilha local de Desfazer (prévia sem Supabase)
  const [histMock, setHistMock] = useState<Record<number, SnapshotMock[]>>({});

  const combate: CombateDetalhe | null = useMemo(() => {
    if (selecionadoId === null) return null;
    if (modoSupabase) return combateReal && combateReal.id === selecionadoId ? combateReal : null;
    return combatesMock.find((c) => c.id === selecionadoId) ?? null;
  }, [combateReal, combatesMock, modoSupabase, selecionadoId]);

  // Sincroniza modo local no localStorage para a tela /combate atualizar ao vivo em outra aba
  useEffect(() => {
    if (modoSupabase) return;
    try {
      localStorage.setItem(CHAVE_COMBATE_LOCAL, JSON.stringify(combate));
    } catch {
      // ignora
    }
  }, [combate, modoSupabase]);

  const buscarReal = useCallback(
    async (id: number) => {
      setCarregando(true);
      try {
        const r = await carregarCombate(id);
        if (r.ok) setCombateReal(r.data);
        else mostrarToast(r.mensagem, { erro: true });
      } finally {
        setCarregando(false);
      }
    },
    [mostrarToast],
  );

  useEffect(() => {
    setSelecionados(new Set());
    prevBossHpRef.current = null;
    setBossPerdaPct(0);
    if (!modoSupabase || selecionadoId === null) return;
    void buscarReal(selecionadoId);
  }, [buscarReal, modoSupabase, selecionadoId]);

  // Realtime do Supabase entre membros da staff
  useEffect(() => {
    if (!modoSupabase || selecionadoId === null) return;
    let canal: ReturnType<ReturnType<typeof createBrowserSupabase>["channel"]> | null = null;
    let supa: ReturnType<typeof createBrowserSupabase> | null = null;
    try {
      supa = createBrowserSupabase();
      const recarregarSilencioso = () => {
        void carregarCombate(selecionadoId).then((r) => {
          if (r.ok) setCombateReal(r.data);
        });
      };
      canal = supa
        .channel(`sw3-combate-staff-${selecionadoId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "combates", filter: `id=eq.${selecionadoId}` }, recarregarSilencioso)
        .on("postgres_changes", { event: "*", schema: "public", table: "combate_participantes", filter: `combate_id=eq.${selecionadoId}` }, recarregarSilencioso)
        .on("postgres_changes", { event: "*", schema: "public", table: "combate_passivas", filter: `combate_id=eq.${selecionadoId}` }, recarregarSilencioso)
        .on("postgres_changes", { event: "*", schema: "public", table: "combate_eventos", filter: `combate_id=eq.${selecionadoId}` }, recarregarSilencioso)
        .subscribe();
    } catch {
      // Realtime opcional
    }
    return () => {
      if (supa && canal) void supa.removeChannel(canal);
    };
  }, [modoSupabase, selecionadoId]);

  useEffect(() => {
    if (!combate) return;
    const anterior = prevBossHpRef.current;
    prevBossHpRef.current = combate.bossHp;
    if (anterior !== null && combate.bossHp < anterior) {
      const deltaPct = pct(anterior, combate.bossHpMax) - pct(combate.bossHp, combate.bossHpMax);
      setBossPerdaPct(Math.max(0, deltaPct));
      if (perdaTimerRef.current) clearTimeout(perdaTimerRef.current);
      perdaTimerRef.current = setTimeout(() => setBossPerdaPct(0), 400);
    }
    return () => {
      if (perdaTimerRef.current) clearTimeout(perdaTimerRef.current);
    };
  }, [combate?.bossHp, combate?.bossHpMax]); // eslint-disable-line react-hooks/exhaustive-deps

  const autorNome = usuarioAtual?.nome ?? "Staff";

  const salvarSnapshotMock = useCallback(
    (c: CombateDetalhe) => {
      setHistMock((prev) => ({
        ...prev,
        [c.id]: [
          ...(prev[c.id] ?? []).slice(-39),
          {
            bossNome: c.bossNome,
            bossTitulo: c.bossTitulo ?? "",
            bossImagemUrl: c.bossImagemUrl,
            bossHp: c.bossHp,
            bossHpMax: c.bossHpMax,
            rodada: c.rodada ?? 1,
            vezAtual: c.vezAtual ?? 0,
            posVisual: c.posVisual ?? 0,
            ordem: [...(c.ordem ?? [...c.lista.map((p) => p.jogadorId), BOSS_SLOT])],
            pularCaidos: c.pularCaidos !== false,
            passivas: (c.passivas ?? []).map((pv) => ({ ...pv })),
            lista: c.lista.map((p) => ({ ...p, efeitos: [...(p.efeitos ?? [])] })),
          },
        ],
      }));
    },
    [],
  );

  const novoEvMock = (
    texto: string,
    tipoIcone: EventoCombate["tipoIcone"],
    publico: boolean,
    acao = "turno",
    alvo = combate?.bossNome ?? "Boss",
  ): EventoCombate => ({
    id: Date.now() + Math.floor(Math.random() * 999),
    lote: `l-${Date.now()}`,
    autor: autorNome,
    alvo,
    acao,
    recurso: null,
    delta: null,
    antes: null,
    depois: null,
    desfeito: false,
    criadoEm: horaAgora(),
    publico,
    texto,
    tipoIcone,
  });

  // ---------- Turnos e ordem ----------
  const handleMudarTurnos = async (
    proximo: EstadoTurnosSync,
    logTexto: string | null,
    logTipo: "turno" | "boss" | "ordem",
    publico: boolean,
  ) => {
    if (!combate) return;
    if (modoSupabase) {
      setCombateReal((prev) =>
        prev
          ? {
              ...prev,
              ordem: proximo.ordem,
              vezAtual: proximo.vez,
              rodada: proximo.rodada,
              posVisual: proximo.posVisual,
              pularCaidos: proximo.pularCaidos,
            }
          : prev,
      );
      const r = await atualizarTurnosCombate({
        combateId: combate.id,
        ordem: proximo.ordem,
        vez: proximo.vez,
        rodada: proximo.rodada,
        posVisual: proximo.posVisual,
        pularCaidos: proximo.pularCaidos,
        logTexto,
        logTipo,
        publico,
      });
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        await buscarReal(combate.id);
      } else {
        void carregarCombate(combate.id).then((res) => {
          if (res.ok) setCombateReal(res.data);
        });
      }
    } else {
      salvarSnapshotMock(combate);
      const evs = logTexto ? [novoEvMock(logTexto, logTipo === "boss" ? "boss" : "turno", publico, logTipo)] : [];
      setCombatesMock((lista) =>
        lista.map((c) =>
          c.id === combate.id
            ? {
                ...c,
                ordem: proximo.ordem,
                vezAtual: proximo.vez,
                rodada: proximo.rodada,
                posVisual: proximo.posVisual,
                pularCaidos: proximo.pularCaidos,
                eventos: [...evs, ...c.eventos],
              }
            : c,
        ),
      );
    }
  };

  // ---------- Dano / Cura / Chakra / Escudo ----------
  const aplicarAcao = async (alvos: string[], incluirBoss: boolean, recurso: RecursoCombate, delta: number) => {
    if (!combate || delta === 0 || (!incluirBoss && alvos.length === 0)) return;
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await aplicarNoCombate({
          combateId: combate.id,
          alvos,
          boss: incluirBoss,
          recurso,
          delta,
        });
        if (!r.ok) {
          mostrarToast(r.mensagem, { erro: true });
          return;
        }
        await buscarReal(combate.id);
      } else {
        salvarSnapshotMock(combate);
        const novosEventos: EventoCombate[] = [];
        let proximoBossHp = combate.bossHp;

        if (incluirBoss && recurso === "hp") {
          const antes = combate.bossHp;
          proximoBossHp = Math.max(0, Math.min(combate.bossHpMax, antes + delta));
          novosEventos.push(
            novoEvMock(
              `${delta < 0 ? "Boss recebeu" : "Boss curou"} ${Math.abs(delta)} (${formatarRyo(antes)} → ${formatarRyo(proximoBossHp)})`,
              "boss",
              true,
              delta < 0 ? "dano" : "cura",
            ),
          );
          for (const marco of [75, 50, 25]) {
            const lim = (combate.bossHpMax * marco) / 100;
            if (antes > lim && proximoBossHp <= lim) {
              novosEventos.unshift(novoEvMock(`Boss passou de ${marco}% de HP`, "boss", true, "boss_marco"));
            }
          }
          if (antes > 0 && proximoBossHp === 0) {
            novosEventos.unshift(novoEvMock("O Boss foi derrotado", "boss", true, "boss_marco"));
          }
        }

        const alvoSet = new Set(alvos);
        const nomesAlvos: string[] = [];
        const quedas: string[] = [];
        const novaLista = combate.lista.map((p) => {
          if (!alvoSet.has(p.jogadorId)) return p;
          nomesAlvos.push(p.nome.split(" ")[0]);
          const depoisP = aplicarRecurso(p, recurso, delta);
          if (p.hp > 0 && depoisP.hp === 0) quedas.push(p.nome);
          return depoisP;
        });

        if (nomesAlvos.length > 0) {
          const v = Math.abs(delta);
          const txt =
            recurso === "hp" && delta < 0
              ? `Dano de ${v} em ${nomesAlvos.join(", ")}`
              : recurso === "hp"
                ? `Curou ${v} de HP de ${nomesAlvos.join(", ")}`
                : recurso === "chakra" && delta < 0
                  ? `Gastou ${v} de chakra de ${nomesAlvos.join(", ")}`
                  : recurso === "chakra"
                    ? `Recuperou ${v} de chakra de ${nomesAlvos.join(", ")}`
                    : `Deu ${v} de escudo para ${nomesAlvos.join(", ")}`;
          novosEventos.push(novoEvMock(txt, delta < 0 ? "dano" : "cura", true, recurso === "hp" ? (delta < 0 ? "dano" : "cura") : recurso));
          quedas.forEach((nm) => novosEventos.unshift(novoEvMock(`${nm} ficou inconsciente`, "dano", true, "dano", nm)));
        }

        setCombatesMock((lista) =>
          lista.map((c) =>
            c.id === combate.id
              ? { ...c, bossHp: proximoBossHp, lista: novaLista, eventos: [...novosEventos, ...c.eventos] }
              : c,
          ),
        );
      }
    } finally {
      setOcupado(false);
    }
  };

  // ---------- Editar Boss ----------
  const abrirModalBoss = () => {
    if (!combate) return;
    setEbNome(combate.bossNome);
    setEbTitulo(combate.bossTitulo ?? "");
    setEbImg(combate.bossImagemUrl);
    setEbHp(String(combate.bossHp));
    setEbMax(String(combate.bossHpMax));
    setModalBossAberto(true);
  };

  const handleUploadBossImg = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (modoSupabase) {
      setSubindoImg(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const r = await uploadImagemBoss(fd);
        if (!r.ok) {
          mostrarToast(r.mensagem, { erro: true });
          return;
        }
        setEbImg(r.data.url);
        mostrarToast("Imagem enviada.");
      } finally {
        setSubindoImg(false);
      }
    } else {
      const reader = new FileReader();
      reader.onload = () => setEbImg(String(reader.result));
      reader.readAsDataURL(file);
    }
  };

  const salvarBoss = async () => {
    if (!combate) return;
    const nome = ebNome.trim();
    if (nome.length < 2) return mostrarToast("O nome do Boss precisa ter pelo menos 2 caracteres.", { erro: true });
    const maxN = Math.max(1, parseInt(ebMax, 10) || combate.bossHpMax);
    const hpN = Math.max(0, Math.min(maxN, parseInt(ebHp, 10) || 0));

    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await editarBossCombate({
          combateId: combate.id,
          nome,
          titulo: ebTitulo.trim(),
          imagemUrl: ebImg && /^https:\/\//.test(ebImg) ? ebImg : null,
          hp: hpN,
          hpMax: maxN,
        });
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        await buscarReal(combate.id);
      } else {
        salvarSnapshotMock(combate);
        const ev = novoEvMock(`Editou o Boss ${nome} (HP ${combate.bossHp}/${combate.bossHpMax} → ${hpN}/${maxN})`, "boss", false, "boss_editado");
        setCombatesMock((lista) =>
          lista.map((c) =>
            c.id === combate.id
              ? {
                  ...c,
                  bossNome: nome,
                  bossTitulo: ebTitulo.trim(),
                  bossImagemUrl: ebImg,
                  bossHp: hpN,
                  bossHpMax: maxN,
                  eventos: [ev, ...c.eventos],
                }
              : c,
          ),
        );
      }
      setModalBossAberto(false);
      mostrarToast("Boss atualizado.");
    } finally {
      setOcupado(false);
    }
  };

  // ---------- Passivas ----------
  const abrirModalPassiva = (p?: PassivaCombate) => {
    setPvEditId(p?.id ?? null);
    setPvNome(p?.nome ?? "");
    setPvDesc(p?.descricao ?? "");
    setPvOculta(p ? p.oculta : true);
    setPvErro(null);
    setModalPassivaAberto(true);
  };

  const salvarPassiva = async () => {
    if (!combate) return;
    const nome = pvNome.trim();
    if (!nome) return setPvErro("Dê um nome à passiva.");
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await salvarPassivaCombate({
          combateId: combate.id,
          passivaId: pvEditId,
          nome,
          descricao: pvDesc.trim(),
          oculta: pvOculta,
        });
        if (!r.ok) return setPvErro(r.mensagem);
        await buscarReal(combate.id);
      } else {
        salvarSnapshotMock(combate);
        const atual = combate.passivas ?? [];
        const novaLista = pvEditId
          ? atual.map((x) => (x.id === pvEditId ? { ...x, nome, descricao: pvDesc.trim(), oculta: pvOculta } : x))
          : [...atual, { id: Date.now(), nome, descricao: pvDesc.trim(), oculta: pvOculta, ordem: atual.length }];
        const ev = novoEvMock(
          pvEditId ? `Editou a passiva ${nome}` : pvOculta ? `Adicionou a passiva ${nome} (oculta)` : `Revelou a passiva ${nome}`,
          "passiva",
          !pvEditId && !pvOculta,
          "passiva",
        );
        setCombatesMock((lista) =>
          lista.map((c) => (c.id === combate.id ? { ...c, passivas: novaLista, eventos: [ev, ...c.eventos] } : c)),
        );
      }
      setModalPassivaAberto(false);
    } finally {
      setOcupado(false);
    }
  };

  const alternarPassiva = async (p: PassivaCombate) => {
    if (!combate) return;
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await alternarPassivaCombate(combate.id, p.id);
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        if (!r.data.oculta) {
          setUltimaReveladaId(p.id);
          mostrarToast(`Passiva revelada: ${p.nome ?? "Passiva"}`);
        }
        await buscarReal(combate.id);
      } else {
        salvarSnapshotMock(combate);
        const novaOculta = !p.oculta;
        if (!novaOculta) {
          setUltimaReveladaId(p.id);
          mostrarToast(`Passiva revelada: ${p.nome ?? "Passiva"}`);
        }
        const ev = novoEvMock(
          novaOculta ? `Ocultou a passiva ${p.nome}` : `Revelou a passiva ${p.nome}`,
          "passiva",
          !novaOculta,
          "passiva",
        );
        setCombatesMock((lista) =>
          lista.map((c) =>
            c.id === combate.id
              ? {
                  ...c,
                  passivas: (c.passivas ?? []).map((x) => (x.id === p.id ? { ...x, oculta: novaOculta } : x)),
                  eventos: [ev, ...c.eventos],
                }
              : c,
          ),
        );
      }
    } finally {
      setOcupado(false);
    }
  };

  const excluirPassiva = async () => {
    if (!combate || !pvEditId) return;
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await excluirPassivaCombate(combate.id, pvEditId);
        if (!r.ok) return setPvErro(r.mensagem);
        await buscarReal(combate.id);
      } else {
        salvarSnapshotMock(combate);
        const alvo = (combate.passivas ?? []).find((x) => x.id === pvEditId);
        const ev = novoEvMock(`Excluiu a passiva ${alvo?.nome ?? ""}`, "passiva", false, "passiva");
        setCombatesMock((lista) =>
          lista.map((c) =>
            c.id === combate.id
              ? { ...c, passivas: (c.passivas ?? []).filter((x) => x.id !== pvEditId), eventos: [ev, ...c.eventos] }
              : c,
          ),
        );
      }
      setModalPassivaAberto(false);
    } finally {
      setOcupado(false);
    }
  };

  // ---------- Editar / Adicionar / Remover Participante ----------
  const abrirModalPart = (p: ParticipanteCombate) => {
    setEditPart(p);
    setEpHp(String(p.hp));
    setEpCh(String(p.chakra));
    setEpEs(String(p.escudo));
    setEpEf((p.efeitos ?? []).join(", "));
  };

  const salvarPart = async () => {
    if (!combate || !editPart) return;
    const hpN = Math.max(0, Math.min(editPart.hpMax, parseInt(epHp, 10) || 0));
    const chN = Math.max(0, Math.min(editPart.chakraMax, parseInt(epCh, 10) || 0));
    const esN = Math.max(0, Math.min(editPart.escudoMax, parseInt(epEs, 10) || 0));
    const efeitos = epEf
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await editarParticipanteCombate({
          combateId: combate.id,
          jogadorId: editPart.jogadorId,
          hp: hpN,
          chakra: chN,
          escudo: esN,
          efeitos,
        });
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        await buscarReal(combate.id);
      } else {
        salvarSnapshotMock(combate);
        const evs = [
          novoEvMock(
            `Editou ${editPart.nome.split(" ")[0]}: HP/Chakra/Escudo ${editPart.hp}/${editPart.chakra}/${editPart.escudo} → ${hpN}/${chN}/${esN}`,
            "cura",
            false,
            "participante_editado",
            editPart.nome,
          ),
        ];
        if (editPart.hp > 0 && hpN === 0) {
          evs.unshift(novoEvMock(`${editPart.nome} ficou inconsciente`, "dano", true, "dano", editPart.nome));
        }
        setCombatesMock((lista) =>
          lista.map((c) =>
            c.id === combate.id
              ? {
                  ...c,
                  lista: c.lista.map((p) =>
                    p.jogadorId === editPart.jogadorId ? { ...p, hp: hpN, chakra: chN, escudo: esN, efeitos } : p,
                  ),
                  eventos: [...evs, ...c.eventos],
                }
              : c,
          ),
        );
      }
      setEditPart(null);
    } finally {
      setOcupado(false);
    }
  };

  const removerPart = async () => {
    if (!combate || !editPart) return;
    if (combate.lista.length <= 1) {
      return mostrarToast("A luta precisa de pelo menos um participante.", { erro: true });
    }
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await removerParticipanteCombate(combate.id, editPart.jogadorId);
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        await buscarReal(combate.id);
      } else {
        salvarSnapshotMock(combate);
        const ordemAtual = combate.ordem ?? [...combate.lista.map((p) => p.jogadorId), BOSS_SLOT];
        const proxOrdem = ordemAtual.filter((x) => x !== editPart.jogadorId);
        const ordSeg = proxOrdem.length ? proxOrdem : [BOSS_SLOT];
        const ev = novoEvMock(`${editPart.nome} saiu da luta`, "turno", true, "saida", editPart.nome);
        setCombatesMock((lista) =>
          lista.map((c) =>
            c.id === combate.id
              ? {
                  ...c,
                  lista: c.lista.filter((p) => p.jogadorId !== editPart.jogadorId),
                  ordem: ordSeg,
                  vezAtual: Math.min(c.vezAtual ?? 0, ordSeg.length - 1),
                  eventos: [ev, ...c.eventos],
                }
              : c,
          ),
        );
      }
      setSelecionados((prev) => {
        const prox = new Set(prev);
        prox.delete(editPart.jogadorId);
        return prox;
      });
      setEditPart(null);
    } finally {
      setOcupado(false);
    }
  };

  const jogadoresFora = useMemo(() => {
    if (!combate) return [];
    const dentro = new Set(combate.lista.map((p) => p.jogadorId));
    return jogadores.filter((j) => !dentro.has(j.id));
  }, [combate, jogadores]);

  const confirmarAddParts = async () => {
    if (!combate || addMarcados.size === 0) return setModalAddAberto(false);
    const ids = Array.from(addMarcados);
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await adicionarParticipantesCombate({ combateId: combate.id, jogadores: ids });
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        await buscarReal(combate.id);
      } else {
        salvarSnapshotMock(combate);
        const agora = horaAgora();
        const novos = ids
          .map((id) => jogadores.find((j) => j.id === id))
          .filter((j): j is NonNullable<typeof j> => Boolean(j))
          .map((j) => participanteMock(j, agora));
        const ev = novoEvMock(`Entraram na luta: ${novos.map((n) => n.nome.split(" ")[0]).join(", ")}`, "turno", true, "entrada");
        setCombatesMock((lista) =>
          lista.map((c) =>
            c.id === combate.id
              ? {
                  ...c,
                  lista: [...c.lista, ...novos],
                  ordem: [...(c.ordem ?? [...c.lista.map((p) => p.jogadorId), BOSS_SLOT]), ...novos.map((n) => n.jogadorId)],
                  eventos: [ev, ...c.eventos],
                }
              : c,
          ),
        );
      }
      setModalAddAberto(false);
      setAddMarcados(new Set());
    } finally {
      setOcupado(false);
    }
  };

  // ---------- Fechar inscrições / Desfazer / Encerrar ----------
  const handleFecharInscricoes = async () => {
    if (!combate) return;
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await fecharInscricoes(combate.id);
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        await Promise.all([buscarReal(combate.id), recarregar()]);
      } else {
        const ev = novoEvMock("Inscrições fechadas · Luta iniciada", "turno", true, "inscricoes_fechadas");
        setCombatesMock((lista) =>
          lista.map((c) => (c.id === combate.id ? { ...c, status: "em_andamento", eventos: [ev, ...c.eventos] } : c)),
        );
      }
      mostrarToast("Inscrições fechadas. Combate em andamento.");
    } finally {
      setOcupado(false);
    }
  };

  const handleDesfazer = useCallback(async () => {
    if (!combate) return;
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await desfazerNoCombate(combate.id);
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        await buscarReal(combate.id);
        mostrarToast("Última ação desfeita.");
      } else {
        const pilha = histMock[combate.id] ?? [];
        if (pilha.length === 0) return;
        const ultimo = pilha[pilha.length - 1];
        setHistMock((prev) => ({ ...prev, [combate.id]: pilha.slice(0, -1) }));
        const ev: EventoCombate = {
          id: Date.now(),
          lote: `l-${Date.now()}`,
          autor: autorNome,
          alvo: combate.bossNome,
          acao: "desfazer",
          recurso: null,
          delta: null,
          antes: null,
          depois: null,
          desfeito: false,
          criadoEm: horaAgora(),
          publico: false,
          texto: "Desfez a última ação",
          tipoIcone: "turno",
        };
        setCombatesMock((lista) =>
          lista.map((c) =>
            c.id === combate.id
              ? {
                  ...c,
                  bossNome: ultimo.bossNome,
                  bossTitulo: ultimo.bossTitulo,
                  bossImagemUrl: ultimo.bossImagemUrl,
                  bossHp: ultimo.bossHp,
                  bossHpMax: ultimo.bossHpMax,
                  rodada: ultimo.rodada,
                  vezAtual: ultimo.vezAtual,
                  posVisual: ultimo.posVisual,
                  ordem: ultimo.ordem,
                  pularCaidos: ultimo.pularCaidos,
                  passivas: ultimo.passivas,
                  lista: ultimo.lista,
                  eventos: [ev, ...c.eventos],
                }
              : c,
          ),
        );
        mostrarToast("Última ação desfeita.");
      }
    } finally {
      setOcupado(false);
    }
  }, [autorNome, buscarReal, combate, histMock, modoSupabase, mostrarToast, setCombatesMock]);

  const abrirModalEncerrar = () => {
    if (!combate) return;
    setPagarIds(new Set(combate.lista.map((p) => p.jogadorId)));
    setRecompensaFinal(String(combate.recompensaRyo));
    setEncerrarAberto(true);
  };

  const confirmarEncerrar = async () => {
    if (!combate) return;
    setOcupado(true);
    const listaPagar = Array.from(pagarIds);
    const recN = Math.max(0, Math.min(1_000_000, parseInt(recompensaFinal, 10) || 0));
    try {
      if (modoSupabase) {
        const r = await encerrarCombate({
          combateId: combate.id,
          pagar: listaPagar,
          recompensaOverride: recN,
        });
        if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
        mostrarToast(
          `Combate encerrado. ${r.data.pagos} ${r.data.pagos === 1 ? "participante pago" : "participantes pagos"} (${formatarRyo(r.data.totalPago)} S Ryō).`,
        );
        setEncerrarAberto(false);
        await recarregar();
        router.replace("/admin/combate", { scroll: false });
      } else {
        if (recN > 0) {
          for (const id of listaPagar) {
            await ajustarRyoComDesfazer(id, recN, 1, `Recompensa do combate "${combate.missaoTitulo}"`);
          }
        }
        setCombatesMock((lista) => lista.map((c) => (c.id === combate.id ? { ...c, status: "encerrado" } : c)));
        setEncerrarAberto(false);
        mostrarToast(`Combate encerrado (${listaPagar.length} ${listaPagar.length === 1 ? "pago" : "pagos"}).`);
      }
    } finally {
      setOcupado(false);
    }
  };

  const alternarSel = (id: string, on: boolean) => {
    setSelecionados((prev) => {
      const prox = new Set(prev);
      if (on) prox.add(id);
      else prox.delete(id);
      return prox;
    });
  };

  const alternarTodosVivos = () => {
    if (!combate) return;
    const vivos = combate.lista.filter((p) => p.hp > 0).map((p) => p.jogadorId);
    setSelecionados((prev) => (prev.size > 0 ? new Set() : new Set(vivos)));
  };

  const aplicarLote = (recurso: RecursoCombate, sinal: 1 | -1) => {
    const valor = parseInt(loteVal, 10);
    if (!Number.isFinite(valor) || valor <= 0) return;
    void aplicarAcao(Array.from(selecionados), false, recurso, sinal * valor);
  };

  const aplicarBoss = (sinal: 1 | -1) => {
    const valor = parseInt(bossVal, 10);
    if (!Number.isFinite(valor) || valor <= 0) return;
    void aplicarAcao([], true, "hp", sinal * valor);
  };

  const ordemAtual = useMemo(() => {
    if (!combate) return [BOSS_SLOT];
    return combate.ordem && combate.ordem.length > 0
      ? combate.ordem
      : [...combate.lista.map((p) => p.jogadorId), BOSS_SLOT];
  }, [combate]);

  const vezAtual = Math.max(0, Math.min(ordemAtual.length - 1, combate?.vezAtual ?? 0));
  const vezAtualId = ordemAtual[vezAtual] ?? BOSS_SLOT;
  const bossNaVez = vezAtualId === BOSS_SLOT;
  const bossPct = combate ? pct(combate.bossHp, combate.bossHpMax) : 0;
  const passivas = combate?.passivas ?? [];
  const reveladasCount = passivas.filter((p) => !p.oculta).length;
  const podeDesfazer = modoSupabase ? Boolean(combate) : Boolean(combate && (histMock[combate.id]?.length ?? 0) > 0);

  return (
    <div className="stf-pilha">
      <div className="stf-cmb-topo">
        {combates.length > 0 ? (
          <label className="stf-campo" htmlFor="sel-combate">
            <span className="stf-campo-r">Combate ativo</span>
            <select
              id="sel-combate"
              value={selecionadoId ?? ""}
              onChange={(e) => router.replace(`/admin/combate?c=${e.target.value}`, { scroll: false })}
            >
              {combates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.missaoTitulo} — {c.bossNome} ({c.participantes})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="stf-meta">Nenhum combate ativo no momento.</span>
        )}

        <div className="stf-acoes">
          {combate ? (
            <Link
              href={`/combate?c=${combate.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="stf-btn sec sm"
            >
              Abrir tela dos jogadores
            </Link>
          ) : null}
          {combate?.status === "inscricoes" ? (
            <button
              type="button"
              className="stf-btn sec sm"
              disabled={ocupado}
              onClick={() => void handleFecharInscricoes()}
            >
              Fechar inscrições
            </button>
          ) : null}
          <button type="button" className="stf-btn sm" onClick={() => setAbrirAberto(true)}>
            Abrir combate
          </button>
        </div>
      </div>

      {carregando && !combate ? (
        <p className="stf-meta">Carregando combate…</p>
      ) : !combate ? (
        <Vazio
          titulo="Nenhum combate em andamento"
          acao={{ rotulo: "Abrir combate", onClick: () => setAbrirAberto(true) }}
        >
          Abra um combate numa missão ativa. Os jogadores que clicarem em Participar aparecem aqui com HP, Chakra e Escudo.
        </Vazio>
      ) : (
        <>
          <div className="sw3-combate-topo">
            <div className="sw3-col-luta">
              <section className={`stf-boss${bossNaVez ? " navez" : ""}`} aria-label="Boss do combate">
                <button
                  type="button"
                  className="sw3-icone-btn sw3-boss-editar"
                  title="Editar Boss"
                  aria-label="Editar Boss"
                  onClick={abrirModalBoss}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
                    <path d="M16 3l5 5L8 21H3v-5z" />
                  </svg>
                </button>

                <div className="stf-boss-img" aria-hidden="true">
                  {combate.bossImagemUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={combate.bossImagemUrl} alt={combate.bossNome} />
                  ) : (
                    <svg viewBox="0 0 64 64" width="60" height="60">
                      <circle cx="32" cy="26" r="16" fill="#3b1c10" />
                      <path d="M16 22h32" stroke="#e8561c" strokeWidth="5" />
                      <circle cx="26" cy="28" r="2.6" fill="#ff3b2b" />
                      <circle cx="38" cy="28" r="2.6" fill="#ff3b2b" />
                      <path d="M8 64c0-14 11-22 24-22s24 8 24 22z" fill="#3b1c10" />
                      <circle cx="48" cy="12" r="7" fill="#ffd27a" />
                    </svg>
                  )}
                </div>

                <div className="stf-boss-info">
                  <div className="stf-boss-sub">
                    <span>
                      {combate.bossTitulo ? `${combate.bossTitulo} · ` : ""}
                      {combate.missaoTitulo}
                    </span>
                    <Selo tom={combate.status === "inscricoes" ? "alerta" : "info"}>
                      {combate.status === "inscricoes" ? "Inscrições abertas" : "Em andamento"}
                    </Selo>
                  </div>
                  <h2 className="stf-boss-nome">
                    {combate.bossNome}
                    {bossNaVez ? <span className="stf-tag-vez inline">Na vez</span> : null}
                  </h2>
                  <div
                    className="stf-boss-barra"
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={combate.bossHpMax}
                    aria-valuenow={combate.bossHp}
                    aria-label={`HP de ${combate.bossNome}`}
                  >
                    <div className="stf-boss-fill" style={{ width: `${bossPct}%` }} />
                    <div className="stf-boss-perda" style={{ left: `${bossPct}%`, width: `${bossPerdaPct}%` }} />
                    <span className="sw3-marca" style={{ left: "25%" }} aria-hidden="true" />
                    <span className="sw3-marca" style={{ left: "50%" }} aria-hidden="true" />
                    <span className="sw3-marca" style={{ left: "75%" }} aria-hidden="true" />
                    <div className="stf-boss-num num">
                      {combate.bossHp === 0
                        ? "Derrotado"
                        : `${formatarRyo(combate.bossHp)} / ${formatarRyo(combate.bossHpMax)}`}
                    </div>
                  </div>
                  <div className="sw3-boss-ctrl">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={bossVal}
                      aria-label="Valor de dano ou cura no Boss"
                      className="stf-boss-input num"
                      onChange={(e) => setBossVal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") aplicarBoss(-1);
                      }}
                    />
                    <button
                      type="button"
                      className="stf-btn perigo sm"
                      disabled={ocupado || combate.bossHp <= 0}
                      onClick={() => aplicarBoss(-1)}
                    >
                      Causar dano
                    </button>
                    <button
                      type="button"
                      className="stf-btn sec sm"
                      disabled={ocupado || combate.bossHp >= combate.bossHpMax}
                      onClick={() => aplicarBoss(1)}
                    >
                      Curar Boss
                    </button>
                  </div>
                </div>
              </section>

              <RodaTurnos
                bossNome={combate.bossNome}
                bossImagemUrl={combate.bossImagemUrl}
                bossHp={combate.bossHp}
                participantes={combate.lista}
                ordem={ordemAtual}
                vez={vezAtual}
                rodada={combate.rodada ?? 1}
                posVisual={combate.posVisual ?? vezAtual}
                pularCaidos={combate.pularCaidos !== false}
                desabilitado={ocupado}
                aoMudarTurnos={(p, txt, tipo, pub) => void handleMudarTurnos(p, txt, tipo, pub)}
                aoDesfazerAtalho={() => void handleDesfazer()}
              />
            </div>

            <aside className="sw3-passivas" aria-label="Passivas do Boss">
              <div className="sw3-passivas-top">
                <h3 className="stf-h3">Passivas do Boss</h3>
                <Selo tom={reveladasCount === passivas.length && passivas.length > 0 ? "ok" : "neutro"}>
                  {reveladasCount} de {passivas.length} reveladas
                </Selo>
              </div>
              <label className="sw3-alternar" style={{ marginTop: 6 }}>
                <input
                  type="checkbox"
                  checked={verComoJogador}
                  onChange={(e) => setVerComoJogador(e.target.checked)}
                />
                <span>Ver como os jogadores veem</span>
              </label>

              <ul className="sw3-passivas-lista">
                {passivas.length === 0 ? (
                  <li className="stf-meta">Nenhuma passiva cadastrada.</li>
                ) : (
                  passivas.map((p) =>
                    verComoJogador && p.oculta ? (
                      <li key={p.id} className="sw3-passiva oculta">
                        <div className="p-top">
                          <span className="p-nome">Passiva oculta</span>
                        </div>
                        <p>Ainda não revelada…</p>
                      </li>
                    ) : (
                      <li
                        key={p.id}
                        className={`sw3-passiva${p.oculta ? " oculta" : ""}${ultimaReveladaId === p.id ? " nova" : ""}`}
                      >
                        <div className="p-top">
                          <span className="p-nome">{p.nome}</span>
                          {p.oculta ? <Selo tom="neutro">Oculta</Selo> : null}
                          {!verComoJogador ? (
                            <button
                              type="button"
                              className="sw3-icone-btn"
                              title="Editar passiva"
                              aria-label={`Editar passiva ${p.nome ?? ""}`}
                              onClick={() => abrirModalPassiva(p)}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
                                <path d="M16 3l5 5L8 21H3v-5z" />
                              </svg>
                            </button>
                          ) : null}
                        </div>
                        <p>{p.descricao || <i>Sem descrição</i>}</p>
                        {!verComoJogador ? (
                          <button
                            type="button"
                            className={`stf-btn sm ${p.oculta ? "" : "fantasma"}`}
                            style={{ marginTop: 8 }}
                            disabled={ocupado}
                            onClick={() => void alternarPassiva(p)}
                          >
                            {p.oculta ? "Revelar para os jogadores" : "Ocultar de novo"}
                          </button>
                        ) : null}
                      </li>
                    ),
                  )
                )}
              </ul>

              {!verComoJogador ? (
                <button type="button" className="stf-btn sec sm" onClick={() => abrirModalPassiva()}>
                  + Adicionar passiva
                </button>
              ) : null}
            </aside>
          </div>

          <div className="stf-combate-grid">
            <div>
              <div className="stf-acao-lote" role="region" aria-label="Ações em lote nos selecionados">
                <span className="stf-lote-info">
                  {selecionados.size > 0 ? (
                    <>
                      <b>{selecionados.size}</b>{" "}
                      {selecionados.size === 1 ? "selecionado" : "selecionados"}
                    </>
                  ) : (
                    "Clique nas fichas para selecionar"
                  )}
                </span>
                <button
                  type="button"
                  className="stf-btn fantasma sm"
                  disabled={combate.lista.length === 0}
                  onClick={alternarTodosVivos}
                >
                  {selecionados.size > 0 ? "Limpar seleção" : "Selecionar todos de pé"}
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={loteVal}
                  aria-label="Valor da ação em lote"
                  className="stf-lote-input num"
                  onChange={(e) => setLoteVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") aplicarLote("hp", -1);
                  }}
                />
                <button
                  type="button"
                  className="stf-btn perigo sm"
                  disabled={ocupado || selecionados.size === 0}
                  onClick={() => aplicarLote("hp", -1)}
                >
                  Aplicar dano
                </button>
                <button
                  type="button"
                  className="stf-btn sec sm"
                  disabled={ocupado || selecionados.size === 0}
                  onClick={() => aplicarLote("hp", 1)}
                >
                  Curar HP
                </button>
                <button
                  type="button"
                  className="stf-btn sec sm"
                  disabled={ocupado || selecionados.size === 0}
                  onClick={() => aplicarLote("chakra", -1)}
                >
                  Gastar chakra
                </button>
                <button
                  type="button"
                  className="stf-btn sec sm"
                  disabled={ocupado || selecionados.size === 0}
                  onClick={() => aplicarLote("chakra", 1)}
                >
                  Recuperar chakra
                </button>
                <button
                  type="button"
                  className="stf-btn sec sm"
                  disabled={ocupado || selecionados.size === 0}
                  onClick={() => aplicarLote("escudo", 1)}
                >
                  Dar escudo
                </button>
              </div>

              <p className="stf-meta" style={{ marginBottom: 12 }}>
                O dano consome primeiro o Escudo e depois o HP. Use o lápis na ficha para editar valores exatos e efeitos.
              </p>

              <div className="stf-fichas">
                {combate.lista.map((p) => (
                  <FichaCombate
                    key={p.jogadorId}
                    p={p}
                    selecionado={selecionados.has(p.jogadorId)}
                    naVez={vezAtualId === p.jogadorId}
                    desabilitado={ocupado}
                    aoSelecionar={(sel) => alternarSel(p.jogadorId, sel)}
                    aoEditar={() => abrirModalPart(p)}
                  />
                ))}
                <button
                  type="button"
                  className="sw3-add-part"
                  disabled={ocupado || jogadoresFora.length === 0}
                  onClick={() => {
                    setAddMarcados(new Set());
                    setModalAddAberto(true);
                  }}
                >
                  {jogadoresFora.length > 0 ? "+ Adicionar ninja à luta" : "Todos os ninjas já estão na luta"}
                </button>
              </div>
            </div>

            <aside className="stf-log" aria-label="Registro da luta">
              <div className="stf-log-top">
                <h3 className="stf-h3">Registro da luta</h3>
                <button
                  type="button"
                  className="stf-btn sec sm"
                  disabled={ocupado || !podeDesfazer}
                  onClick={() => void handleDesfazer()}
                >
                  Desfazer
                </button>
              </div>
              <ol className="stf-log-lista">
                {combate.eventos.length === 0 ? (
                  <li className="stf-meta">Nenhuma ação registrada ainda.</li>
                ) : (
                  combate.eventos.map((e) => {
                    const mudanca = descreverMudanca(e.antes, e.depois);
                    const linha =
                      e.texto ||
                      `${descreverAcao(e.acao, e.recurso, e.delta)} · ${e.alvo}${mudanca ? ` (${mudanca})` : ""}`;
                    return (
                      <li key={e.id} className={`sw3-log-item${e.desfeito ? " desfeito" : ""}`}>
                        <span className={`sw3-ic${e.tipoIcone ? ` ic-${e.tipoIcone}` : ""}`} aria-hidden="true" />
                        <div>
                          <div>{linha}</div>
                          <small>
                            {e.criadoEm} · {e.autor}
                            {e.publico === false ? " · interno" : ""}
                            {e.desfeito ? " · desfeito" : ""}
                          </small>
                        </div>
                      </li>
                    );
                  })
                )}
              </ol>
              <div className="stf-log-pe">
                <button
                  type="button"
                  className="stf-btn"
                  style={{ width: "100%" }}
                  disabled={ocupado}
                  onClick={abrirModalEncerrar}
                >
                  Encerrar missão
                </button>
              </div>
            </aside>
          </div>
        </>
      )}

      <AbrirCombate aberto={abrirAberto} onFechar={() => setAbrirAberto(false)} />

      {/* Modal Editar Boss */}
      <BottomSheet aberto={modalBossAberto} tituloId="ed-boss-t" onFechar={() => setModalBossAberto(false)} className="stf-sheet">
        <div className="stf-form">
          <h2 id="ed-boss-t" className="stf-h2">
            Editar Boss
          </h2>
          <div className="sw3-img-escolha">
            <div
              className="sw3-img-prev"
              style={ebImg ? { backgroundImage: `url(${ebImg})` } : undefined}
            />
            <div className="stf-acoes" style={{ flexDirection: "column", alignItems: "flex-start" }}>
              <label className="stf-btn sec sm" style={{ cursor: "pointer" }}>
                {subindoImg ? "Enviando…" : "Escolher imagem"}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => void handleUploadBossImg(e)} />
              </label>
              {ebImg ? (
                <button type="button" className="stf-btn fantasma sm" onClick={() => setEbImg(null)}>
                  Remover imagem
                </button>
              ) : null}
            </div>
          </div>
          <div className="stf-form-linha">
            <label htmlFor="eb-nome">
              Nome
              <input id="eb-nome" data-focus="" maxLength={60} value={ebNome} onChange={(e) => setEbNome(e.target.value)} />
            </label>
            <label htmlFor="eb-tit">
              Título
              <input id="eb-tit" maxLength={80} placeholder="Ex.: Renegado rank S" value={ebTitulo} onChange={(e) => setEbTitulo(e.target.value)} />
            </label>
          </div>
          <div className="stf-form-linha">
            <label htmlFor="eb-hp">
              HP atual
              <input id="eb-hp" type="number" min={0} value={ebHp} onChange={(e) => setEbHp(e.target.value)} />
            </label>
            <label htmlFor="eb-max">
              HP máximo
              <input id="eb-max" type="number" min={1} value={ebMax} onChange={(e) => setEbMax(e.target.value)} />
            </label>
          </div>
          <div className="stf-acoes">
            <button type="button" className="stf-btn sec" onClick={() => setModalBossAberto(false)}>
              Cancelar
            </button>
            <button type="button" className="stf-btn" disabled={ocupado || subindoImg} onClick={() => void salvarBoss()}>
              Salvar Boss
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Modal Passiva */}
      <BottomSheet aberto={modalPassivaAberto} tituloId="pv-t" onFechar={() => setModalPassivaAberto(false)} className="stf-sheet">
        <div className="stf-form">
          <h2 id="pv-t" className="stf-h2">
            {pvEditId ? "Editar passiva" : "Nova passiva"}
          </h2>
          <label htmlFor="pv-nome">
            Nome
            <input id="pv-nome" data-focus="" maxLength={80} value={pvNome} onChange={(e) => { setPvNome(e.target.value); setPvErro(null); }} placeholder="Ex.: Fúria crescente" />
          </label>
          <label htmlFor="pv-desc">
            O que ela faz
            <textarea id="pv-desc" rows={3} maxLength={600} value={pvDesc} onChange={(e) => setPvDesc(e.target.value)} placeholder="Ex.: Abaixo de 50% de HP, ataca duas vezes por rodada." />
          </label>
          <label className="stf-check">
            <input type="checkbox" checked={pvOculta} onChange={(e) => setPvOculta(e.target.checked)} />
            Oculta para os jogadores (revele quando quiser)
          </label>
          {pvErro ? <p className="field-err" role="alert">{pvErro}</p> : null}
          <div className="stf-acoes">
            {pvEditId ? (
              <button type="button" className="stf-btn fantasma sm" style={{ marginRight: "auto", color: "var(--bad)" }} disabled={ocupado} onClick={() => void excluirPassiva()}>
                Excluir passiva
              </button>
            ) : null}
            <button type="button" className="stf-btn sec" onClick={() => setModalPassivaAberto(false)}>
              Cancelar
            </button>
            <button type="button" className="stf-btn" disabled={ocupado} onClick={() => void salvarPassiva()}>
              {pvEditId ? "Salvar" : "Adicionar passiva"}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Modal Editar Participante */}
      <BottomSheet aberto={editPart !== null} tituloId="ep-t" onFechar={() => setEditPart(null)} className="stf-sheet">
        {editPart ? (
          <div className="stf-form">
            <h2 id="ep-t" className="stf-h2">
              {editPart.nome}
            </h2>
            <p className="stf-meta">Valores desta luta. Para mudar os máximos fixos, edite a ficha base em Jogadores.</p>
            <div className="stf-form-linha">
              <label htmlFor="ep-hp">
                HP (máx. {editPart.hpMax})
                <input id="ep-hp" data-focus="" type="number" min={0} max={editPart.hpMax} value={epHp} onChange={(e) => setEpHp(e.target.value)} />
              </label>
              <label htmlFor="ep-ch">
                Chakra (máx. {editPart.chakraMax})
                <input id="ep-ch" type="number" min={0} max={editPart.chakraMax} value={epCh} onChange={(e) => setEpCh(e.target.value)} />
              </label>
              <label htmlFor="ep-es">
                Escudo (máx. {editPart.escudoMax})
                <input id="ep-es" type="number" min={0} max={editPart.escudoMax} value={epEs} onChange={(e) => setEpEs(e.target.value)} />
              </label>
            </div>
            <label htmlFor="ep-ef">
              Efeitos (separe por vírgula)
              <input id="ep-ef" value={epEf} onChange={(e) => setEpEf(e.target.value)} placeholder="Envenenado, Atordoado, Chakra selado" />
            </label>
            <div className="stf-acoes">
              <button
                type="button"
                className="stf-btn fantasma sm"
                style={{ marginRight: "auto", color: "var(--bad)" }}
                disabled={ocupado}
                onClick={() => void removerPart()}
              >
                Tirar da luta
              </button>
              <button type="button" className="stf-btn sec" onClick={() => setEditPart(null)}>
                Cancelar
              </button>
              <button type="button" className="stf-btn" disabled={ocupado} onClick={() => void salvarPart()}>
                Salvar
              </button>
            </div>
          </div>
        ) : null}
      </BottomSheet>

      {/* Modal Adicionar Ninja Atrasado */}
      <BottomSheet aberto={modalAddAberto} tituloId="add-part-t" onFechar={() => setModalAddAberto(false)} className="stf-sheet">
        <div className="stf-form">
          <h2 id="add-part-t" className="stf-h2">
            Adicionar ninja à luta
          </h2>
          <p className="stf-meta">Entra com HP, Chakra e Escudo cheios, no fim da sequência.</p>
          <ul className="stf-resumo-lista">
            {jogadoresFora.map((j) => (
              <li key={j.id}>
                <label className="stf-resumo-item">
                  <input
                    type="checkbox"
                    checked={addMarcados.has(j.id)}
                    onChange={(e) =>
                      setAddMarcados((prev) => {
                        const prox = new Set(prev);
                        if (e.target.checked) prox.add(j.id);
                        else prox.delete(j.id);
                        return prox;
                      })
                    }
                  />
                  <span className="stf-avatar sm" aria-hidden="true">
                    {j.nome.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="stf-ninja">
                    <b>{j.nome}</b>
                    <small>{j.rank} · {j.vila}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="stf-acoes">
            <button type="button" className="stf-btn sec" onClick={() => setModalAddAberto(false)}>
              Cancelar
            </button>
            <button type="button" className="stf-btn" disabled={ocupado || addMarcados.size === 0} onClick={() => void confirmarAddParts()}>
              Adicionar
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Modal Encerrar Missão */}
      <BottomSheet aberto={encerrarAberto && combate !== null} tituloId="enc-cmb-t" onFechar={() => setEncerrarAberto(false)} className="stf-sheet">
        {combate ? (
          <div className="stf-form">
            <h2 id="enc-cmb-t" className="stf-h2">
              Encerrar missão
            </h2>
            <p className="stf-meta">
              {combate.missaoTitulo} · {combate.rodada ?? 1} rodada{(combate.rodada ?? 1) > 1 ? "s" : ""} · Boss{" "}
              {combate.bossHp === 0
                ? "derrotado"
                : `com ${formatarRyo(combate.bossHp)} / ${formatarRyo(combate.bossHpMax)} de HP`}
            </p>
            <label htmlFor="enc-rec">
              Recompensa por participante (S Ryō)
              <input
                id="enc-rec"
                type="number"
                inputMode="numeric"
                min={0}
                value={recompensaFinal}
                onChange={(e) => setRecompensaFinal(e.target.value)}
              />
            </label>

            {combate.lista.length > 0 ? (
              <ul className="stf-resumo-lista">
                {combate.lista.map((p) => {
                  const marcado = pagarIds.has(p.jogadorId);
                  return (
                    <li key={p.jogadorId}>
                      <label className="stf-resumo-item">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={(e) =>
                            setPagarIds((prev) => {
                              const prox = new Set(prev);
                              if (e.target.checked) prox.add(p.jogadorId);
                              else prox.delete(p.jogadorId);
                              return prox;
                            })
                          }
                        />
                        <span className="stf-avatar sm" aria-hidden="true">
                          {p.nome.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="stf-ninja">
                          <b>{p.nome}</b>
                          <small>
                            {p.hp === 0 ? "Caiu na luta" : `Terminou com ${p.hp}/${p.hpMax} de HP`}
                          </small>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="stf-meta">Nenhum participante inscrito.</p>
            )}

            <p className="stf-meta">
              Desmarque quem não deve receber. Total a pagar:{" "}
              <b className="num">両 {formatarRyo(pagarIds.size * (parseInt(recompensaFinal, 10) || 0))} S Ryō</b>. O pagamento entra direto no saldo e fica na auditoria.
            </p>

            <div className="stf-acoes">
              <button type="button" className="stf-btn sec" onClick={() => setEncerrarAberto(false)}>
                Continuar lutando
              </button>
              <button type="button" className="stf-btn" data-focus="" disabled={ocupado} onClick={() => void confirmarEncerrar()}>
                {ocupado ? "Encerrando…" : "Encerrar e pagar"}
              </button>
            </div>
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}
