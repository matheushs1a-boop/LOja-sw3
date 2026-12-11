"use server";

import { extrasParaBanco, normalizarExtras } from "@/lib/recompensas";
import { recompensaSchema } from "@/lib/recompensas-schema";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import type { MissaoAdmin, MissaoRank, MissaoTipo, MissaoEmAndamentoStaff, RelatoMissaoFila } from "@/types";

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
    .select("id, missao_id, jogador_id, relato, entregue_em, missoes ( titulo, rank, recompensa_ryo, recompensa_tipo, recompensa_valor ), profiles!missoes_jogador_jogador_id_fkey ( nome_ninja, discord_username )")
    .eq("status", "aguardando")
    .order("entregue_em", { ascending: true })
    .limit(100);
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível carregar a fila.") };
  return {
    ok: true,
    data: (data ?? []).map((r) => {
      const m = um(r.missoes as unknown as { titulo: string; rank: MissaoRank; recompensa_ryo: number; recompensa_tipo: "xp" | "sryo" | "stoken"; recompensa_valor: number } | null);
      const p = um(r.profiles as unknown as { nome_ninja: string; discord_username: string | null } | null);
      return {
        registroId: Number(r.id),
        missaoId: Number(r.missao_id),
        missaoTitulo: String(m?.titulo ?? "Missão"),
        missaoRank: (m?.rank ?? "D") as MissaoRank,
        recompensaRyo: Number(m?.recompensa_ryo ?? 0),
        recompensaTipo: m?.recompensa_tipo ?? "sryo",
        recompensaValor: Number(m?.recompensa_valor ?? m?.recompensa_ryo ?? 0),
        jogadorId: String(r.jogador_id),
        jogadorNome: String(p?.nome_ninja ?? "Ninja"),
        jogadorUsuario: p?.discord_username ? `@${p.discord_username}` : "@ninja",
        relato: String(r.relato ?? ""),
        entregueEm: String(r.entregue_em ?? ""),
      };
    }),
  };
}

export async function carregarMissoesEmAndamentoStaff(): Promise<Resultado<MissaoEmAndamentoStaff[]>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  // O jogador não pode ler codigo_conclusao (migration 0064). A staff recebe os códigos pela
  // RPC staff_codigos_missoes() (0063), que confere is_staff() no banco.
  const [lista, codigos] = await Promise.all([
    supabase
      .from("missoes_jogador")
      .select("id, iniciada_em, missoes ( titulo ), profiles!missoes_jogador_jogador_id_fkey ( nome_ninja, discord_username )")
      .eq("status", "em_andamento")
      .order("iniciada_em", { ascending: true }),
    supabase.rpc("staff_codigos_missoes"),
  ]);
  const { data, error } = lista;
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível carregar os códigos das missões.") };

  const codigoPorRegistro = new Map<number, string>();
  if (!codigos.error) {
    for (const c of (codigos.data ?? []) as { registro_id: number; codigo: string | null }[]) {
      codigoPorRegistro.set(Number(c.registro_id), String(c.codigo ?? ""));
    }
  } else if (codigos.error.code === "PGRST202") {
    // Banco ainda sem a 0063: lê a coluna direto, como antes.
    const antigo = await supabase.from("missoes_jogador").select("id, codigo_conclusao").eq("status", "em_andamento");
    if (antigo.error) return { ok: false, mensagem: mensagemDoErro(antigo.error, "Não foi possível carregar os códigos das missões.") };
    for (const r of antigo.data ?? []) codigoPorRegistro.set(Number(r.id), String(r.codigo_conclusao ?? ""));
  } else {
    return { ok: false, mensagem: mensagemDoErro(codigos.error, "Não foi possível carregar os códigos das missões.") };
  }

  return {
    ok: true,
    data: (data ?? []).map((row) => {
      const mission = um(row.missoes as unknown as { titulo: string } | null);
      const profile = um(row.profiles as unknown as { nome_ninja: string; discord_username: string | null } | null);
      return {
        registroId: Number(row.id),
        codigo: codigoPorRegistro.get(Number(row.id)) ?? "",
        missaoTitulo: String(mission?.titulo ?? "Missão"),
        jogadorNome: String(profile?.nome_ninja ?? "Ninja"),
        jogadorUsuario: profile?.discord_username ? `@${profile.discord_username}` : "@ninja",
        iniciadaEm: String(row.iniciada_em ?? ""),
      };
    }),
  };
}

export async function listarMissoesAdmin(): Promise<Resultado<MissaoAdmin[]>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { data, error } = await supabase
    .from("missoes")
    .select("id, titulo, descricao, tipo, rank, recompensa_ryo, recompensa_tipo, recompensa_valor, recompensas_extras, ativa")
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
      recompensaTipo: m.recompensa_tipo as "xp" | "sryo" | "stoken",
      recompensaValor: Number(m.recompensa_valor ?? m.recompensa_ryo),
      recompensasExtras: normalizarExtras(m.recompensas_extras),
      ativa: Boolean(m.ativa),
    })),
  };
}

// Missões aceitam o formato único (0047): também lootbox e prêmio de RP.
const extraSchema = recompensaSchema;

const missao = z
  .object({
    id: z.number().int().positive().safe().optional(),
    titulo: z.string().trim().min(3).max(60),
    descricao: z.string().trim().min(3).max(600),
    tipo: z.enum(["diaria", "intermediaria", "avancada"]),
    rank: z.enum(["S", "A", "B", "C", "D"]),
    recompensaTipo: z.enum(["xp", "sryo", "stoken"]),
    recompensaValor: z.number().int().min(0).max(1_000_000),
    recompensasExtras: z.array(extraSchema).max(8).optional(),
    ativa: z.boolean(),
  })
  .strict();

/** Cria ou edita uma missão. A RLS "missoes: staff escreve" e o trigger de auditoria cuidam do resto. */
export async function salvarMissao(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = missao.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira título (3–60), descrição (3–600) e recompensa." };
  const { id, recompensaTipo, recompensaValor, recompensasExtras, ...resto } = parsed.data;
  const linha = {
    ...resto,
    // Só envia a coluna quando há extras ou ela já existe; antes da 0035 a missão salva sem extras.
    ...(recompensasExtras !== undefined ? { recompensas_extras: extrasParaBanco(recompensasExtras) } : {}),
    recompensa_tipo: recompensaTipo,
    recompensa_valor: recompensaValor,
    recompensa_ryo: recompensaTipo === "sryo" ? recompensaValor : 0,
  };
  const res = id
    ? await supabase.from("missoes").update(linha).eq("id", id).select("id").single()
    : await supabase.from("missoes").insert(linha).select("id").single();
  if (res.error) {
    if (res.error.code === "42703" || res.error.code === "PGRST204") {
      return { ok: false, mensagem: "Recompensas extras precisam da migration 0035 no banco. Aplique-a e tente de novo." };
    }
    return { ok: false, mensagem: mensagemDoErro(res.error, "Não foi possível salvar a missão.") };
  }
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
