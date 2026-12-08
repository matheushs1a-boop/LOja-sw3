"use client";

import { useEffect, useRef } from "react";
import { Sons } from "@/lib/sons";
import type { CombateStatus, ParticipanteCombate } from "@/types";

const BOSS = "boss";

type Retrato = {
  id: number;
  status: CombateStatus;
  posVisual: number;
  bossHp: number;
  recursos: Map<string, { hp: number; chakra: number; escudo: number }>;
  minhaRecompensa: number | null;
};

/**
 * Sons do combate pela DIFERENÇA entre dois estados salvos (staff e jogadores ouvem igual,
 * inclusive via realtime). Nada toca no carregamento.
 *
 * - inscrições → em andamento: combate_inicio (e mais nada nesse instante);
 * - HP/Chakra/Escudo: um som por atualização (queda > dano > escudo > cura);
 * - roda girou (posVisual): combate_turno ou combate_turno_boss (reordenar não toca);
 * - jogador: a recompensa do combate encerrado caiu → missao_concluida (uma vez).
 */
export function useSonsCombate(
  estado: {
    id: number;
    status: CombateStatus;
    posVisual: number;
    ordem: string[];
    vez: number;
    bossHp: number;
    participantes: ParticipanteCombate[];
  } | null,
  meuId?: string | null,
) {
  const anterior = useRef<Retrato | null>(null);

  useEffect(() => {
    if (!estado) {
      anterior.current = null;
      return;
    }
    const recursos = new Map(
      estado.participantes.map((p) => [p.jogadorId, { hp: p.hp, chakra: p.chakra, escudo: p.escudo }]),
    );
    const eu = meuId ? estado.participantes.find((p) => p.jogadorId === meuId) : undefined;
    const atual: Retrato = {
      id: estado.id,
      status: estado.status,
      posVisual: estado.posVisual,
      bossHp: estado.bossHp,
      recursos,
      minhaRecompensa: eu?.recompensaPaga ?? null,
    };
    const prev = anterior.current;
    anterior.current = atual;
    if (!prev || prev.id !== atual.id) return;

    if (prev.status === "inscricoes" && atual.status === "em_andamento") {
      Sons.tocar("combate_inicio");
      return;
    }

    if (meuId && prev.minhaRecompensa === null && atual.minhaRecompensa !== null) {
      Sons.tocar("missao_concluida");
      return;
    }

    let queda = false;
    let dano = false;
    let danoEscudo = false;
    let escudo = false;
    let cura = false;
    const comparar = (
      a: { hp: number; chakra: number; escudo: number },
      b: { hp: number; chakra: number; escudo: number },
    ) => {
      if (b.hp < a.hp) {
        if (b.hp <= 0 && a.hp > 0) queda = true;
        else dano = true;
      } else if (b.escudo < a.escudo) danoEscudo = true;
      if (b.escudo > a.escudo) escudo = true;
      if (b.hp > a.hp || b.chakra > a.chakra) cura = true;
    };
    for (const [id, b] of recursos) {
      const a = prev.recursos.get(id);
      if (a) comparar(a, b);
    }
    comparar({ hp: prev.bossHp, chakra: 0, escudo: 0 }, { hp: atual.bossHp, chakra: 0, escudo: 0 });

    const somRecurso = queda
      ? "combate_queda"
      : dano
        ? "combate_dano"
        : escudo
          ? "combate_escudo"
          : cura
            ? "combate_cura"
            : danoEscudo
              ? "combate_dano"
              : null;
    if (somRecurso) Sons.tocar(somRecurso, { volume: somRecurso === "combate_dano" && !dano ? 0.6 : 1 });

    if (atual.posVisual !== prev.posVisual) {
      const vezId = estado.ordem[estado.vez];
      // Se também houve dano/cura no mesmo salvamento, o taiko vem logo depois, sem empilhar.
      Sons.tocar(vezId === BOSS ? "combate_turno_boss" : "combate_turno", { atraso: somRecurso ? 0.6 : 0 });
    }
  }, [estado, meuId]);
}
