"use client";

import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { TabelaAdmin } from "@/components/TabelaAdmin";
import type { ColunaTabelaAdmin } from "@/components/TabelaAdmin";
import { formatarRyo } from "@/lib/format";
import type { JogadorPerfil, RegistroAuditoria } from "@/types";

export default function AdminOverviewPage() {
  const { jogadores, itens, auditoria } = useApp();

  const itensEsgotados = itens.filter((i) => i.estoque === 0).length;

  const colunasJogadores: ColunaTabelaAdmin<JogadorPerfil>[] = [
    {
      chave: "jogador",
      titulo: "Ninja",
      renderizar: (j) => (
        <>
          <b>{j.nome}</b>
          <small style={{ display: "block", color: "var(--txt-3)" }}>
            {j.usuario} · {j.rank}
          </small>
        </>
      ),
    },
    {
      chave: "ryo",
      titulo: "Saldo",
      alinhamento: "right",
      renderizar: (j) => (
        <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 700 }}>
          両 {formatarRyo(j.ryo)}
        </span>
      ),
    },
    {
      chave: "pend",
      titulo: "Pendentes",
      alinhamento: "right",
      renderizar: (j) => {
        const qtd = j.notas.filter((n) => n.status === "pendente").length;
        return qtd > 0 ? (
          <span className="badge" style={{ marginLeft: "auto" }}>
            {qtd}
          </span>
        ) : (
          <span style={{ color: "var(--txt-3)" }}>0</span>
        );
      },
    },
  ];

  const colunasLog: ColunaTabelaAdmin<RegistroAuditoria>[] = [
    {
      chave: "acao",
      titulo: "Ação recente",
      renderizar: (l) => (
        <>
          <b>{l.acao}</b>
          <small style={{ display: "block", color: "var(--txt-3)" }}>
            {l.staff}, {l.horario}
          </small>
        </>
      ),
    },
    {
      chave: "mudanca",
      titulo: "Alteração",
      alinhamento: "right",
      renderizar: (l) => (
        <small style={{ color: "var(--txt-2)", fontVariantNumeric: "tabular-nums" }}>
          {l.valorAnterior ?? "—"} → {l.valorNovo ?? "—"}
        </small>
      ),
    },
  ];

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <p className="note-s">
          Resumo rápido da operação: {itens.length} itens cadastrados (
          {itensEsgotados} esgotado{itensEsgotados === 1 ? "" : "s"}).
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/admin/jogadores" className="btn sm">
            <NarutoText>Gerenciar jogadores</NarutoText>
          </Link>
          <Link href="/admin/itens" className="btn sec sm">
            <NarutoText>Gerenciar itens</NarutoText>
          </Link>
          <Link href="/admin/auditoria" className="btn sec sm">
            <NarutoText>Ver auditoria completa</NarutoText>
          </Link>
        </div>
      </div>

      <div>
        <h2 style={{ marginBottom: 8 }}>
          <NarutoText>Jogadores</NarutoText>
        </h2>
        <TabelaAdmin
          caption="Resumo de jogadores e notas pendentes"
          colunas={colunasJogadores}
          linhas={jogadores}
          getRowKey={(j) => j.id}
        />
      </div>

      <div>
        <h2 style={{ marginBottom: 8 }}>
          <NarutoText>Últimas ações da staff</NarutoText>
        </h2>
        <TabelaAdmin
          caption="Últimos registros de auditoria"
          colunas={colunasLog}
          linhas={auditoria.slice(0, 4)}
          getRowKey={(l) => l.id}
        />
      </div>
    </div>
  );
}
