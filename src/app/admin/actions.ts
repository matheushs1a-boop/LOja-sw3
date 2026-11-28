"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

// Nomes e limites espelham supabase/migrations (0001 schema, 0003 funções).
// Notas e Ryō só mudam pelas RPCs: a RLS bloqueia escrita direta nessas tabelas.

const nota = z.object({
  jogadorId: z.string().uuid(),
  texto: z.string().trim().min(3).max(300),
  tipo: z.string().trim().max(30).nullable().optional(),
}).strict();

const status = z.object({
  notaId: z.number().int().positive().safe(),
  status: z.enum(["pendente", "feito", "gerado"]),
}).strict();

const ajuste = z.object({
  jogadorId: z.string().uuid(),
  valor: z.number().int().safe().refine((value) => value !== 0),
  motivo: z.string().trim().min(3).max(200),
}).strict();

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;

function concluir<T>(data: T): Resultado<T> {
  revalidatePath("/admin", "layout");
  revalidatePath("/perfil");
  return { ok: true, data };
}

export async function criarNotaJogador(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = nota.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await supabase.rpc("nota_criar", {
    p_jogador: parsed.data.jogadorId,
    p_texto: parsed.data.texto,
    p_tipo: parsed.data.tipo || null,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível criar a nota.") };
  return concluir({ id: Number(data) });
}

/** Muda o status para qualquer um dos três (também usado pelo "Desfazer"). */
export async function mudarStatusNota(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = status.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { error } = await supabase.rpc("nota_mudar_status", {
    p_nota: parsed.data.notaId,
    p_status: parsed.data.status,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível mudar a nota.") };
  return concluir(null);
}

/**
 * Dá (valor > 0) ou tira (valor < 0) Ryō. Retorna o novo saldo.
 * "Desfazer" = chamar de novo com o valor oposto e o motivo "Desfeito: ...".
 */
export async function ajustarRyo(entrada: unknown): Promise<Resultado<{ saldo: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = ajuste.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await supabase.rpc("ajustar_ryo", {
    p_jogador: parsed.data.jogadorId,
    p_valor: parsed.data.valor,
    p_motivo: parsed.data.motivo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar o saldo.") };
  return concluir({ saldo: Number(data) });
}
