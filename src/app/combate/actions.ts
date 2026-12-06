"use server";

import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import type { CombateStatus, CombateVisaoJogador, RecursoCombate } from "@/types";

function horaBr(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * Busca a visão somente-leitura do combate para o jogador logado.
 * A RPC combate_visao_jogador filtra no banco:
 *  - só retorna combate em que o usuário participa (ou qualquer um se for staff);
 *  - passivas com oculta = true chegam com nome = null e descricao = null;
 *  - apenas eventos com publico = true são retornados.
 */
export async function carregarCombateJogador(
  combateId?: unknown,
): Promise<Resultado<CombateVisaoJogador | null>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, mensagem: "modo_local" };
  }
  const idValido =
    combateId === undefined || combateId === null || combateId === ""
      ? null
      : z.coerce.number().int().positive().safe().safeParse(combateId);

  if (idValido && !idValido.success) {
    return { ok: false, mensagem: "Combate inválido." };
  }

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, mensagem: "Entre com o Discord para acompanhar o combate." };
  }

  const { data, error } = await supabase.rpc("combate_visao_jogador", {
    p_combate: idValido ? idValido.data : null,
  });

  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível carregar o combate."),
    };
  }

  if (!data) return { ok: true, data: null };

  const raw = data as {
    id: number;
    missao_id: number;
    missao_titulo: string;
    status: CombateStatus;
    rodada: number;
    vez_atual: number;
    pos_visual: number;
    ordem: string[];
    pular_caidos: boolean;
    boss: {
      nome: string;
      titulo: string;
      imagem_url: string | null;
      hp: number;
      hp_max: number;
    };
    passivas: {
      id: number;
      nome: string | null;
      descricao: string | null;
      oculta: boolean;
      ordem: number;
    }[];
    participantes: {
      jogador_id: string;
      nome: string;
      usuario: string;
      avatar_url: string | null;
      rank: string;
      vila: string;
      hp: number;
      hp_max: number;
      chakra: number;
      chakra_max: number;
      escudo: number;
      escudo_max: number;
      efeitos: string[];
    }[];
    eventos: {
      id: number;
      acao: string;
      texto: string | null;
      tipo_icone: "dano" | "turno" | "boss" | "passiva" | "cura" | null;
      recurso: RecursoCombate | null;
      delta: number | null;
      alvo: string;
      created_at: string;
    }[];
  };

  return {
    ok: true,
    data: {
      id: Number(raw.id),
      missaoId: Number(raw.missao_id),
      missaoTitulo: String(raw.missao_titulo),
      status: raw.status,
      rodada: Number(raw.rodada ?? 1),
      vezAtual: Number(raw.vez_atual ?? 0),
      posVisual: Number(raw.pos_visual ?? 0),
      ordem: Array.isArray(raw.ordem) && raw.ordem.length > 0 ? raw.ordem : ["boss"],
      pularCaidos: raw.pular_caidos !== false,
      boss: {
        nome: String(raw.boss.nome),
        titulo: String(raw.boss.titulo ?? ""),
        imagemUrl: raw.boss.imagem_url ?? null,
        hp: Number(raw.boss.hp),
        hpMax: Number(raw.boss.hp_max),
      },
      passivas: (raw.passivas ?? []).map((pv) => ({
        id: Number(pv.id),
        nome: pv.oculta ? null : pv.nome,
        descricao: pv.oculta ? null : pv.descricao,
        oculta: Boolean(pv.oculta),
        ordem: Number(pv.ordem ?? 0),
      })),
      participantes: (raw.participantes ?? []).map((p) => ({
        jogadorId: String(p.jogador_id),
        nome: String(p.nome),
        usuario: String(p.usuario),
        avatarUrl: p.avatar_url ?? null,
        rank: String(p.rank),
        vila: String(p.vila),
        inscritoEm: "",
        recompensaPaga: null,
        hp: Number(p.hp),
        hpMax: Number(p.hp_max),
        chakra: Number(p.chakra),
        chakraMax: Number(p.chakra_max),
        escudo: Number(p.escudo),
        escudoMax: Number(p.escudo_max),
        efeitos: Array.isArray(p.efeitos) ? p.efeitos : [],
      })),
      eventos: (raw.eventos ?? []).map((e) => ({
        id: Number(e.id),
        acao: String(e.acao),
        texto: e.texto ?? null,
        tipoIcone: e.tipo_icone ?? null,
        recurso: e.recurso ?? null,
        delta: e.delta === null ? null : Number(e.delta),
        alvo: String(e.alvo),
        criadoEm: horaBr(e.created_at),
      })),
    },
  };
}
