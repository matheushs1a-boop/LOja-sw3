"use server";

import { revalidatePath } from "next/cache";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;

const claSchema = z.object({
  id: z.number().int().positive(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida"),
  icone: z.string().trim().max(80),
  ativo: z.boolean(),
  peso: z.number().int().min(1).max(1000),
}).strict();

const extraSchema = z.object({ jogadorId: z.string().uuid(), qtd: z.number().int().min(1).max(20) }).strict();
const resetSchema = z.object({ jogadorId: z.string().uuid(), devolverGratis: z.boolean() }).strict();

function feito<T>(data: T): Resultado<T> {
  revalidatePath("/admin/moderacao/spin");
  revalidatePath("/spin");
  return { ok: true, data };
}

export async function salvarClaSpinAction(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const p = claSchema.safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: p.error.issues[0]?.message === "Cor inválida" ? "Use uma cor no formato #RRGGBB." : "Peso de 1 a 1000 e ícone curto." };
  const { error } = await supabase.rpc("staff_spin_cla_salvar", {
    p_id: p.data.id, p_cor: p.data.cor, p_icone: p.data.icone, p_ativo: p.data.ativo, p_peso: p.data.peso,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar o clã.") };
  await invalidarCachePublico(["spin-clas"]);
  return feito(null);
}

export async function darSpinExtraAction(entrada: unknown): Promise<Resultado<{ extras: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const p = extraSchema.safeParse(entrada);
  if (!p.success) return invalido;
  const { data, error } = await supabase.rpc("staff_spin_dar_extra", { p_jogador: p.data.jogadorId, p_qtd: p.data.qtd });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível dar o spin extra.") };
  return feito({ extras: Number(data) || 0 });
}

export async function resetarClaSpinAction(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const p = resetSchema.safeParse(entrada);
  if (!p.success) return invalido;
  const { error } = await supabase.rpc("staff_spin_resetar", { p_jogador: p.data.jogadorId, p_devolver_gratis: p.data.devolverGratis });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível resetar o clã.") };
  return feito(null);
}
