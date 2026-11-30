"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { combatesAbertosAction, participarCombateAction } from "@/app/missoes/actions";
import type { CombateAbertoJogador } from "@/types";

// Prévia sem Supabase: a "Escolta do mercador" (missão 3) tem combate com inscrições abertas.
const MOCK_ABERTOS: CombateAbertoJogador[] = [{ combateId: 1, missaoId: 3, status: "inscricoes", jaInscrito: false }];

/** Combates abertos que o jogador pode ver (só missão, status e se já está inscrito). */
export function useCombatesAbertos() {
  const { modoSupabase, autenticado, mostrarToast } = useApp();
  const [lista, setLista] = useState<CombateAbertoJogador[]>(modoSupabase ? [] : MOCK_ABERTOS);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    if (!modoSupabase || !autenticado) return;
    const r = await combatesAbertosAction();
    if (r.ok) setLista(r.data);
  }, [autenticado, modoSupabase]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const participar = useCallback(
    async (combateId: number) => {
      setOcupado(combateId);
      try {
        if (modoSupabase) {
          const r = await participarCombateAction(combateId);
          if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
          await carregar();
        } else {
          setLista((l) => l.map((c) => (c.combateId === combateId ? { ...c, jaInscrito: true } : c)));
        }
        mostrarToast("Você entrou no combate. A staff conduz a luta a partir daqui.");
      } finally {
        setOcupado(null);
      }
    },
    [carregar, modoSupabase, mostrarToast],
  );

  return { lista, participar, ocupado };
}

/** Botão "Participar" de uma missão com combate aberto. Não renderiza nada se não houver combate. */
export function ParticiparCombate({
  missaoId,
  combates,
  ocupado,
  aoParticipar,
}: {
  missaoId: number;
  combates: CombateAbertoJogador[];
  ocupado: number | null;
  aoParticipar: (combateId: number) => void;
}) {
  const c = combates.find((x) => x.missaoId === missaoId);
  if (!c) return null;
  if (c.jaInscrito) {
    return (
      <div className="perg-combate-ok" role="status" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <span>Você está no combate desta missão.</span>
        <Link
          href={`/combate?c=${c.combateId}`}
          className="btn sm"
          onClick={(e) => e.stopPropagation()}
        >
          <NarutoText>Acompanhar luta</NarutoText>
        </Link>
      </div>
    );
  }
  if (c.status !== "inscricoes") return null;
  return (
    <button
      type="button"
      className="btn sm perg-combate-btn"
      disabled={ocupado === c.combateId}
      onClick={(e) => {
        e.stopPropagation();
        aoParticipar(c.combateId);
      }}
    >
      <NarutoText>{ocupado === c.combateId ? "Entrando…" : "Participar do combate"}</NarutoText>
    </button>
  );
}
