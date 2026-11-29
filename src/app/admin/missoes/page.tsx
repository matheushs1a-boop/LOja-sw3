"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import { deveExibirContador, LIMITES } from "@/lib/limites";
import { avaliarMissaoAction } from "@/app/missoes/actions";
import type { RelatoMissaoFila } from "@/types";

const MOCK_FILA_RELATOS: RelatoMissaoFila[] = [
  {
    registroId: 101,
    missaoId: 1,
    missaoTitulo: "Patrulha do portão leste",
    missaoRank: "D",
    recompensaRyo: 300,
    jogadorId: "sakon",
    jogadorNome: "Sakon Kiri",
    jogadorUsuario: "@sakon",
    relato:
      "Ronda concluída no canal #portao-leste com dois turnos completos e registro de chegada dos mercadores.",
    entregueEm: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
  },
];

export default function AdminMissoesPage() {
  const { modoSupabase, mostrarToast, setRelatosPendentesCount } = useApp();
  const [fila, setFila] = useState<RelatoMissaoFila[]>(MOCK_FILA_RELATOS);
  const [rejeitando, setRejeitando] = useState<RelatoMissaoFila | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erroMotivo, setErroMotivo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<number | null>(null);

  const aprovar = async (item: RelatoMissaoFila) => {
    setEnviando(item.registroId);
    try {
      if (modoSupabase) {
        const res = await avaliarMissaoAction({
          registroId: item.registroId,
          aprovar: true,
        });
        if (!res.ok) {
          mostrarToast(res.mensagem, { erro: true });
          return;
        }
      }
      setFila((prev) => {
        const prox = prev.filter((r) => r.registroId !== item.registroId);
        setRelatosPendentesCount(prox.length);
        return prox;
      });
      mostrarToast(
        `Missão aprovada: +両 ${formatarRyo(item.recompensaRyo)} e +1 Rank ${item.missaoRank} para ${item.jogadorUsuario}`,
      );
    } finally {
      setEnviando(null);
    }
  };

  const confirmarRejeicao = async () => {
    if (!rejeitando) return;
    const limpo = motivo.trim();
    if (limpo.length < LIMITES.MOTIVO_REJEICAO_MISSAO.min) {
      setErroMotivo("Informe o motivo da rejeição (mínimo 3 caracteres).");
      return;
    }
    setEnviando(rejeitando.registroId);
    try {
      if (modoSupabase) {
        const res = await avaliarMissaoAction({
          registroId: rejeitando.registroId,
          aprovar: false,
          motivo: limpo,
        });
        if (!res.ok) {
          setErroMotivo(res.mensagem);
          return;
        }
      }
      setFila((prev) => {
        const prox = prev.filter((r) => r.registroId !== rejeitando.registroId);
        setRelatosPendentesCount(prox.length);
        return prox;
      });
      setRejeitando(null);
      setMotivo("");
      setErroMotivo(null);
      mostrarToast(
        `Entrega rejeitada. A missão voltou disponível para ${rejeitando.jogadorUsuario}.`,
      );
    } finally {
      setEnviando(null);
    }
  };

  return (
    <section aria-labelledby="h-admin-mis">
      <div className="sec-h">
        <h2 id="h-admin-mis">
          <NarutoText>Fila de avaliação de missões</NarutoText>
        </h2>
        <span className="brush" aria-hidden="true" />
      </div>
      <p className="note-s" style={{ marginBottom: 14 }}>
        Relatos mais antigos primeiro. Aprovar paga o Ryō no extrato e soma +1
        na ficha do ninja; rejeitar exige motivo e libera a missão na hora.
      </p>

      {fila.length === 0 ? (
        <div className="empty">
          <b>
            <NarutoText>Fila zerada</NarutoText>
          </b>
          Nenhum relato aguardando avaliação no momento.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {fila.map((r) => (
            <article key={r.registroId} className="panel">
              <div className="mis-meta" style={{ marginBottom: 8 }}>
                <div>
                  <strong>{r.jogadorNome}</strong>{" "}
                  <span style={{ color: "var(--text-3)" }}>
                    ({r.jogadorUsuario})
                  </span>
                </div>
                <span className="mis-rank">Rank {r.missaoRank}</span>
                <span className="mis-ryo">
                  両 {formatarRyo(r.recompensaRyo)}
                </span>
              </div>
              <h3 style={{ fontSize: "1.2rem", marginBottom: 6 }}>
                <NarutoText>{r.missaoTitulo}</NarutoText>
              </h3>
              <p style={{ color: "var(--text-2)", marginBottom: 8 }}>
                {r.relato || "Sem relato escrito."}
              </p>
              <p className="note-s" style={{ marginBottom: 12 }}>
                Entregue em {formatarDataBrasilia(r.entregueEm)}
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn sm"
                  disabled={enviando === r.registroId}
                  onClick={() => void aprovar(r)}
                >
                  <NarutoText>
                    {`Aprovar (+${formatarRyo(r.recompensaRyo)} Ryō)`}
                  </NarutoText>
                </button>
                <button
                  type="button"
                  className="btn sec sm"
                  disabled={enviando === r.registroId}
                  onClick={() => {
                    setRejeitando(r);
                    setMotivo("");
                    setErroMotivo(null);
                  }}
                >
                  <NarutoText>Rejeitar</NarutoText>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <BottomSheet
        aberto={rejeitando !== null}
        tituloId="h-rej-mis"
        onFechar={() => setRejeitando(null)}
      >
        <h2 id="h-rej-mis" style={{ fontSize: "1.35rem", marginBottom: 8 }}>
          <NarutoText>Rejeitar entrega</NarutoText>
        </h2>
        <p className="note-s" style={{ marginBottom: 12 }}>
          A missão <strong>{rejeitando?.missaoTitulo}</strong> volta disponível
          na hora para {rejeitando?.jogadorUsuario}, sem recompensa.
        </p>
        <label htmlFor="motivo-rej-mis">
          Motivo (visível para o jogador)
          <input
            id="motivo-rej-mis"
            minLength={LIMITES.MOTIVO_REJEICAO_MISSAO.min}
            maxLength={LIMITES.MOTIVO_REJEICAO_MISSAO.max}
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              if (erroMotivo) setErroMotivo(null);
            }}
            placeholder="Ex.: Faltou o link da cena no Discord"
            data-focus=""
          />
        </label>
        {deveExibirContador(motivo.length, LIMITES.MOTIVO_REJEICAO_MISSAO.max) ? (
          <p className="note-s" aria-live="polite" style={{ marginTop: 4 }}>
            {motivo.length}/{LIMITES.MOTIVO_REJEICAO_MISSAO.max}
          </p>
        ) : null}
        {erroMotivo ? (
          <p className="field-err" role="alert" style={{ marginTop: 6 }}>
            {erroMotivo}
          </p>
        ) : null}
        <div className="acts" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn sec"
            onClick={() => setRejeitando(null)}
          >
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void confirmarRejeicao()}
          >
            <NarutoText>Confirmar rejeição</NarutoText>
          </button>
        </div>
      </BottomSheet>
    </section>
  );
}
