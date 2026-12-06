"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import type { MissaoAdmin, MissaoRank, MissaoTipo, RelatoMissaoFila } from "@/types";

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;

function um<T>(rel: T | T[] | null | undefined): T | null {
  if (!rel) return null;
  return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

/** Fila real de entregas aguardando avaliação (mais antigas primeiro). */
export async function carregarFilaMissoes(): Promise<Resultado<RelatoMissaoFila[]>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { data, error } = await supabase
    .from("missoes_jogador")
    .select("id, missao_id, jogador_id, relato, entregue_em, missoes ( titulo, rank, recompensa_ryo ), profiles!missoes_jogador_jogador_id_fkey ( nome_ninja, discord_username )")
    .eq("status", "aguardando")
    .order("entregue_em", { ascending: true })
    .limit(100);
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível carregar a fila.") };
  return {
    ok: true,
    data: (data ?? []).map((r) => {
      const m = um(r.missoes as unknown as { titulo: string; rank: MissaoRank; recompensa_ryo: number } | null);
      const p = um(r.profiles as unknown as { nome_ninja: string; discord_username: string | null } | null);
      return {
        registroId: Number(r.id),
        missaoId: Number(r.missao_id),
        missaoTitulo: String(m?.titulo ?? "Missão"),
        missaoRank: (m?.rank ?? "D") as MissaoRank,
        recompensaRyo: Number(m?.recompensa_ryo ?? 0),
        jogadorId: String(r.jogador_id),
        jogadorNome: String(p?.nome_ninja ?? "Ninja"),
        jogadorUsuario: p?.discord_username ? `@${p.discord_username}` : "@ninja",
        relato: String(r.relato ?? ""),
        entregueEm: String(r.entregue_em ?? ""),
      };
    }),
  };
}

export async function listarMissoesAdmin(): Promise<Resultado<MissaoAdmin[]>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { data, error } = await supabase
    .from("missoes")
    .select("id, titulo, descricao, tipo, rank, recompensa_ryo, ativa")
    .order("tipo")
    .order("ordem")
    .order("id");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível listar as missões.") };
  return {
    ok: true,
    data: (data ?? []).map((m) => ({
      id: Number(m.id),
      titulo: String(m.titulo),
      descricao: String(m.descricao),
      tipo: m.tipo as MissaoTipo,
      rank: m.rank as MissaoRank,
      recompensaRyo: Number(m.recompensa_ryo),
      ativa: Boolean(m.ativa),
    })),
  };
}

const missao = z
  .object({
    id: z.number().int().positive().safe().optional(),
    titulo: z.string().trim().min(3).max(60),
    descricao: z.string().trim().min(3).max(600),
    tipo: z.enum(["diaria", "intermediaria", "avancada"]),
    rank: z.enum(["S", "A", "B", "C", "D"]),
    recompensaRyo: z.number().int().min(0).max(1_000_000),
    ativa: z.boolean(),
  })
  .strict();

/** Cria ou edita uma missão. A RLS "missoes: staff escreve" e o trigger de auditoria cuidam do resto. */
export async function salvarMissao(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = missao.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira título (3–60), descrição (3–600) e recompensa." };
  const { id, recompensaRyo, ...resto } = parsed.data;
  const linha = { ...resto, recompensa_ryo: recompensaRyo };
  const res = id
    ? await supabase.from("missoes").update(linha).eq("id", id).select("id").single()
    : await supabase.from("missoes").insert(linha).select("id").single();
  if (res.error) return { ok: false, mensagem: mensagemDoErro(res.error, "Não foi possível salvar a missão.") };
  revalidatePath("/admin/missoes");
  revalidatePath("/missoes");
  return { ok: true, data: { id: Number(res.data.id) } };
}

export async function excluirMissao(id: unknown): Promise<Resultado<{ excluida: boolean }>> {
  const parsed = z.number().int().positive().safe().safeParse(id);
  if (!parsed.success) return { ok: false, mensagem: "Missão inválida." };
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { data, error } = await supabase.rpc("staff_excluir_missao", { p_id: parsed.data });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir a missão.") };
  revalidatePath("/admin/missoes");
  revalidatePath("/missoes");
  return { ok: true, data: { excluida: data === true } };
}
