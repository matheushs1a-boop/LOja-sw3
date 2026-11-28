"use client";

import { useApp } from "@/context/AppContext";
import { TabelaAdmin } from "@/components/TabelaAdmin";
import type { ColunaTabelaAdmin } from "@/components/TabelaAdmin";
import type { RegistroAuditoria } from "@/types";

export default function AdminAuditoriaPage() {
  const { auditoria } = useApp();

  const colunas: ColunaTabelaAdmin<RegistroAuditoria>[] = [
    {
      chave: "acao",
      titulo: "Ação",
      renderizar: (l) => (
        <>
          <b>{l.acao}</b>
          <small style={{ display: "block", color: "var(--txt-3)" }}>
            {l.staff} · {l.horario}
          </small>
        </>
      ),
    },
    {
      chave: "anterior",
      titulo: "Valor anterior",
      alinhamento: "right",
      renderizar: (l) => (
        <span style={{ color: "var(--txt-3)", fontVariantNumeric: "tabular-nums" }}>
          {l.valorAnterior ?? "—"}
        </span>
      ),
    },
    {
      chave: "novo",
      titulo: "Valor novo",
      alinhamento: "right",
      renderizar: (l) => (
        <span style={{ color: "var(--txt)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
          {l.valorNovo ?? "—"}
        </span>
      ),
    },
  ];

  return (
    <div>
      <p className="note-s" style={{ marginBottom: 12 }}>
        Toda ação da staff fica registrada com autor, horário, valor anterior e
        valor novo.
      </p>

      <TabelaAdmin
        caption="Log de auditoria das ações da staff"
        colunas={colunas}
        linhas={auditoria}
        getRowKey={(l) => l.id}
        vazioTitulo="Nenhuma ação registrada"
        vazioDescricao="As ações da staff aparecerão aqui automaticamente."
      />
    </div>
  );
}
