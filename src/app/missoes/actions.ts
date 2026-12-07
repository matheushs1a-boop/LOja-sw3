"use server";

import { normalizarExtras } from "@/lib/recompensas";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase, createServiceSupabase } from "@/lib/supabase/server";
import { lerSessaoDiscord } from "@/lib/discord/sessao";
import {
  garantirContaSupabasePorDiscord,
  supabaseBridgeDisponivel,
} from "@/lib/discord/supabase-bridge";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { LIMITES } from "@/lib/limites";
import { notificarDiscordStaff } from "@/lib/discord-webhook";
import type { MissaoPainel, MissaoRank, MissaoTipo, RecompensaExtra } from "@/types";

export async function carregarMinhasMissoes(): Promise<
  Resultado<{ missoes: MissaoPainel[]; servidorAgoraMs: number }>
> {
  if (!isSupabaseConfigured()) {
    return { ok: false, mensagem: "A loja está sem conexão com o banco. Tente de novo em instantes." };
  }
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    // Se o jogador entrou via sessão Discord sem cookie Supabase Auth, lê o timer individual dele.
    const sessaoDiscord = await lerSessaoDiscord();
    if (sessaoDiscord && supabaseBridgeDisponivel()) {
      const conta = await garantirContaSupabasePorDiscord(sessaoDiscord.user);
      if (conta) {
        const service = createServiceSupabase();
        const [misRes, regRes] = await Promise.all([
          service
            .from("missoes")
            .select("id, titulo, descricao, tipo, rank, recompensa_ryo, recompensa_tipo, recompensa_valor, recompensas_extras, ativa")
            .eq("ativa", true)
            .order("tipo", { ascending: true })
            .order("ordem", { ascending: true })
            .order("id", { ascending: true }),
          service
            .from("missoes_jogador")
            .select("id, missao_id, status, iniciada_em, disponivel_em")
            .eq("jogador_id", conta.userId)
            .order("iniciada_em", { ascending: false })
            .order("id", { ascending: false }),
        ]);
        if (!misRes.error && !regRes.error) {
          const agoraMs = Date.now();
          const ultimoPorMissao = new Map<number, {
            id: number;
            status: string;
            iniciada_em: string | null;
            disponivel_em: string | null;
          }>();
          const maxDispPorMissao = new Map<number, string>();
          for (const reg of regRes.data ?? []) {
            const mid = Number(reg.missao_id);
            if (!ultimoPorMissao.has(mid)) {
              ultimoPorMissao.set(mid, {
                id: Number(reg.id),
                status: String(reg.status),
                iniciada_em: reg.iniciada_em ? String(reg.iniciada_em) : null,
                disponivel_em: reg.disponivel_em ? String(reg.disponivel_em) : null,
              });
            }
            if (
              reg.disponivel_em &&
              (reg.status === "aguardando" || reg.status === "concluida" || reg.status === "abandonada")
            ) {
              const atualMax = maxDispPorMissao.get(mid);
              const cand = String(reg.disponivel_em);
              if (!atualMax || Date.parse(cand) > Date.parse(atualMax)) {
                maxDispPorMissao.set(mid, cand);
              }
            }
          }
          return {
            ok: true,
            data: {
              servidorAgoraMs: agoraMs,
              missoes: (misRes.data ?? []).map((m) => {
                const mid = Number(m.id);
                const u = ultimoPorMissao.get(mid);
                const maxDisp = maxDispPorMissao.get(mid) ?? u?.disponivel_em ?? null;
                const dispFuturo = maxDisp && Date.parse(maxDisp) > agoraMs ? maxDisp : null;
                const estado: MissaoPainel["estado"] =
                  u?.status === "em_andamento"
                    ? "em_andamento"
                    : u?.status === "aguardando" && dispFuturo
                      ? "aguardando"
                      : dispFuturo
                        ? "recarga"
                        : "disponivel";
                return {
                  id: mid,
                  titulo: String(m.titulo),
                  descricao: String(m.descricao),
                  tipo: m.tipo as MissaoTipo,
                  rank: m.rank as MissaoRank,
                  recompensaRyo: Number(m.recompensa_ryo ?? 0),
                  recompensaTipo: m.recompensa_tipo as "xp" | "sryo" | "stoken",
                  recompensaValor: Number(m.recompensa_valor ?? m.recompensa_ryo ?? 0),
                  recompensasExtras: normalizarExtras(m.recompensas_extras),
                  estado,
                  disponivelEm: dispFuturo,
                  iniciadaEm: u?.iniciada_em ?? null,
                  registroId: u?.id ?? null,
                };
              }),
            },
          };
        }
      }
    }

    // Visitante: vê o quadro (só leitura). RPC quadro_missoes, migration 0020.
    const { data: quadro, error: erroQuadro } = await supabase.rpc("quadro_missoes");
    if (erroQuadro) return { ok: true, data: { servidorAgoraMs: Date.now(), missoes: [] } };
    return {
      ok: true,
      data: {
        servidorAgoraMs: Date.now(),
        missoes: ((quadro ?? []) as {
          id: number;
          titulo: string;
          descricao: string;
          tipo: MissaoTipo;
          rank: MissaoRank;
          recompensa_ryo: number;
          recompensa_tipo: "xp" | "sryo" | "stoken";
          recompensa_valor: number;
          recompensas_extras?: unknown;
        }[]).map((r) => ({
          id: r.id,
          titulo: r.titulo,
          descricao: r.descricao,
          tipo: r.tipo,
          rank: r.rank,
          recompensaRyo: r.recompensa_ryo,
          recompensaTipo: r.recompensa_tipo,
          recompensaValor: r.recompensa_valor,
          recompensasExtras: normalizarExtras(r.recompensas_extras),
          estado: "disponivel" as const,
        })),
      },
    };
  }

  const { data, error } = await supabase.rpc("minhas_missoes");
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível carregar as missões."),
    };
  }

  const rows = (data ?? []) as {
    id: number;
    titulo: string;
    descricao: string;
    tipo: MissaoTipo;
    rank: MissaoRank;
    recompensa_ryo: number;
    recompensa_tipo: "xp" | "sryo" | "stoken";
    recompensa_valor: number;
    recompensas_extras?: unknown;
    estado: MissaoPainel["estado"];
    disponivel_em: string | null;
    iniciada_em: string | null;
    registro_id: number | null;
  }[];

  return {
    ok: true,
    data: {
      servidorAgoraMs: Date.now(),
      missoes: rows.map((r) => ({
        id: r.id,
        titulo: r.titulo,
        descricao: r.descricao,
        tipo: r.tipo,
        rank: r.rank,
        recompensaRyo: r.recompensa_ryo,
        recompensaTipo: r.recompensa_tipo,
        recompensaValor: r.recompensa_valor,
        recompensasExtras: normalizarExtras(r.recompensas_extras),
        estado: r.estado,
        disponivelEm: r.disponivel_em,
        iniciadaEm: r.iniciada_em,
        registroId: r.registro_id,
      })),
    },
  };
}

export async function iniciarMissaoAction(
  missaoId: unknown,
): Promise<Resultado<{ registroId: number }>> {
  const parsed = z.number().int().positive().safe().safeParse(missaoId);
  if (!parsed.success) return { ok: false, mensagem: "Missão inválida." };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("iniciar_missao", {
    p_missao: parsed.data,
  });
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível aceitar a missão."),
    };
  }

  revalidatePath("/missoes");
  revalidatePath("/loja");
  return { ok: true, data: { registroId: Number(data) } };
}

export async function concluirMissaoCodigoAction(codigo: unknown): Promise<
  Resultado<{
    tipo: "xp" | "sryo" | "stoken";
    valor: number;
    /** Só em recompensa de XP (migration 0033). */
    nivel?: number;
    nivelAntes?: number;
    /** Mudou a faixa de HP/Chakra: o jogador precisa usar !rs no Discord. */
    mudouFaixa?: boolean;
    /** Recompensas extras entregues junto (migration 0035). */
    extras?: RecompensaExtra[];
    /** Itens extras sem estoque no bot: a Staff entrega depois. */
    itensPendentes?: RecompensaExtra[];
  }>
> {
  const parsed = z.string().trim().regex(/^[0-9]{1,5}$/).safeParse(codigo);
  if (!parsed.success) return { ok: false, mensagem: "Digite o código de até 5 dígitos recebido da Staff." };
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("concluir_missao_codigo", { p_codigo: parsed.data });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível validar o código.") };
  const result = data as {
    ok: boolean;
    mensagem?: string;
    tipo?: "xp" | "sryo" | "stoken";
    valor?: number;
    nivel?: number;
    nivel_antes?: number;
    mudou_faixa?: boolean;
    extras?: unknown;
    itens_pendentes?: unknown;
  };
  if (!result?.ok || !result.tipo || typeof result.valor !== "number") {
    return { ok: false, mensagem: result?.mensagem ?? "Código inválido." };
  }
  revalidatePath("/missoes");
  revalidatePath("/loja");
  revalidatePath("/perfil");
  revalidatePath("/admin/missoes");
  return {
    ok: true,
    data: {
      tipo: result.tipo,
      valor: result.valor,
      extras: normalizarExtras(result.extras),
      itensPendentes: normalizarExtras(result.itens_pendentes),
      ...(typeof result.nivel === "number"
        ? { nivel: result.nivel, nivelAntes: Number(result.nivel_antes ?? result.nivel), mudouFaixa: Boolean(result.mudou_faixa) }
        : {}),
    },
  };
}

export async function entregarMissaoAction(
  relato: unknown,
): Promise<Resultado<{ disponivelEm: string }>> {
  const parsed = z
    .string()
    .trim()
    .max(LIMITES.RELATO_MISSAO.max)
    .optional()
    .safeParse(relato ?? "");
  if (!parsed.success) {
    return {
      ok: false,
      mensagem: `O relato deve ter no máximo ${LIMITES.RELATO_MISSAO.max} caracteres.`,
    };
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("entregar_missao", {
    p_relato: parsed.data || null,
  });
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível entregar a missão."),
    };
  }

  notificarDiscordStaff({
    tipo: "missao_entregue",
    titulo: "Novo relato de missão aguardando avaliação",
    descricao: parsed.data
      ? parsed.data.slice(0, 280)
      : "Relato entregue sem texto adicional.",
  });

  revalidatePath("/missoes");
  revalidatePath("/loja");
  revalidatePath("/admin/missoes");
  return { ok: true, data: { disponivelEm: String(data) } };
}

export async function desistirMissaoAction(): Promise<
  Resultado<{ disponivelEm: string }>
> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("desistir_missao");
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível desistir da missão."),
    };
  }

  revalidatePath("/missoes");
  revalidatePath("/loja");
  return { ok: true, data: { disponivelEm: String(data) } };
}

const avaliacaoSchema = z
  .object({
    registroId: z.number().int().positive().safe(),
    aprovar: z.boolean(),
    motivo: z.string().trim().max(LIMITES.MOTIVO_REJEICAO_MISSAO.max).nullable().optional(),
    recompensaOverride: z.number().int().min(0).max(1_000_000).nullable().optional(),
  })
  .strict();

export async function avaliarMissaoAction(
  entrada: unknown,
): Promise<Resultado<null>> {
  const parsed = avaliacaoSchema.safeParse(entrada);
  if (!parsed.success) {
    return { ok: false, mensagem: "Dados de avaliação inválidos." };
  }
  if (
    !parsed.data.aprovar &&
    (!parsed.data.motivo ||
      parsed.data.motivo.length < LIMITES.MOTIVO_REJEICAO_MISSAO.min)
  ) {
    return {
      ok: false,
      campo: "motivo",
      mensagem: "Diga ao jogador por que a entrega foi rejeitada.",
    };
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("avaliar_missao", {
    p_registro: parsed.data.registroId,
    p_aprovar: parsed.data.aprovar,
    p_motivo: parsed.data.motivo || null,
    p_recompensa_override:
      parsed.data.aprovar && parsed.data.recompensaOverride !== undefined
        ? parsed.data.recompensaOverride
        : null,
  });
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível avaliar a entrega."),
    };
  }

  revalidatePath("/admin/missoes");
  revalidatePath("/missoes");
  revalidatePath("/loja");
  revalidatePath("/perfil");
  return { ok: true, data: null };
}

// ---------------- Combate: lado do jogador (0011) ----------------
import type { CombateAbertoJogador, CombateStatus } from "@/types";

/** Só diz se a missão tem combate aberto e se o jogador já está inscrito. */
export async function combatesAbertosAction(): Promise<Resultado<CombateAbertoJogador[]>> {
  if (!isSupabaseConfigured()) return { ok: false, mensagem: "A loja está sem conexão com o banco. Tente de novo em instantes." };
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("combates_abertos_para_mim");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ver os combates.") };
  return {
    ok: true,
    data: ((data ?? []) as { combate_id: number; missao_id: number; status: string; ja_inscrito: boolean }[]).map((r) => ({
      combateId: Number(r.combate_id),
      missaoId: Number(r.missao_id),
      status: r.status as CombateStatus,
      jaInscrito: Boolean(r.ja_inscrito),
    })),
  };
}

export async function participarCombateAction(combateId: unknown): Promise<Resultado<{ entrou: boolean }>> {
  const parsed = z.number().int().positive().safe().safeParse(combateId);
  if (!parsed.success) return { ok: false, mensagem: "Combate inválido." };
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("combate_participar", { p_combate: parsed.data });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível participar.") };
  revalidatePath("/missoes");
  return { ok: true, data: { entrou: Boolean(data) } };
}
