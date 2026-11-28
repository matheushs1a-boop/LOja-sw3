"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";

const nota = z.object({
  jogadorId: z.string().uuid(),
  texto: z.string().trim().min(1).max(300),
}).strict();

const avancar = z.object({
  notaId: z.string().uuid(),
  statusAtual: z.enum(["pendente", "feito"]),
}).strict();

const ajuste = z.object({
  jogadorId: z.string().uuid(),
  valor: z.number().int().safe().refine((value) => value !== 0),
  motivo: z.string().trim().min(1).max(120),
}).strict();

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;

function concluir() {
  revalidatePath("/admin", "layout");
  revalidatePath("/perfil");
  return { ok: true } as const;
}

export async function criarNotaJogador(entrada: unknown) {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = nota.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await supabase.from("player_notes")
    .insert({ jogador_id: parsed.data.jogadorId, texto: parsed.data.texto })
    .select("id")
    .single();
  if (error || !data) return { ok: false, mensagem: "Não foi possível criar a nota." } as const;
  return concluir();
}

export async function avancarNotaJogador(entrada: unknown) {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = avancar.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { notaId, statusAtual } = parsed.data;
  const { data, error } = await supabase.from("player_notes")
    .update({ status: statusAtual === "pendente" ? "feito" : "gerado" })
    .eq("id", notaId)
    .eq("status", statusAtual)
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, mensagem: "Não foi possível avançar a nota." } as const;
  if (!data) return { ok: false, mensagem: "A nota mudou ou foi removida. Recarregue a página." } as const;
  return concluir();
}

export async function ajustarRyo(entrada: unknown) {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = ajuste.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { error } = await supabase.rpc("admin_ajustar_ryo", {
    p_jogador: parsed.data.jogadorId,
    p_valor: parsed.data.valor,
    p_motivo: parsed.data.motivo,
  });

  if (error) {
    return {
      ok: false,
      mensagem: error.code === "P0001" ? error.message : "Não foi possível ajustar o saldo.",
    } as const;
  }
  return concluir();
}
