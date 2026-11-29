"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { LIMITES } from "@/lib/limites";
import { notificarDiscordStaff } from "@/lib/discord-webhook";
import type { MissaoPainel, MissaoRank, MissaoTipo } from "@/types";

export async function carregarMinhasMissoes(): Promise<
  Resultado<{ missoes: MissaoPainel[]; servidorAgoraMs: number }>
> {
  if (!isSupabaseConfigured()) {
    return { ok: false, mensagem: "modo_local" };
  }
  const supabase = createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, mensagem: "Entre com o Discord para ver suas missões." };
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

  const supabase = createServerSupabase();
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
  return { ok: true, data: { registroId: Number(data) } };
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

  const supabase = createServerSupabase();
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
  revalidatePath("/admin/missoes");
  return { ok: true, data: { disponivelEm: String(data) } };
}

export async function desistirMissaoAction(): Promise<
  Resultado<{ disponivelEm: string }>
> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.rpc("desistir_missao");
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível desistir da missão."),
    };
  }

  revalidatePath("/missoes");
  return { ok: true, data: { disponivelEm: String(data) } };
}

const avaliacaoSchema = z
  .object({
    registroId: z.number().int().positive().safe(),
    aprovar: z.boolean(),
    motivo: z.string().trim().max(LIMITES.MOTIVO_REJEICAO_MISSAO.max).nullable().optional(),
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

  const supabase = createServerSupabase();
  const { error } = await supabase.rpc("avaliar_missao", {
    p_registro: parsed.data.registroId,
    p_aprovar: parsed.data.aprovar,
    p_motivo: parsed.data.motivo || null,
  });
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível avaliar a entrega."),
    };
  }

  revalidatePath("/admin/missoes");
  revalidatePath("/missoes");
  revalidatePath("/perfil");
  return { ok: true, data: null };
}
