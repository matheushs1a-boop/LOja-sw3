"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CATEGORIAS } from "@/lib/format";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

const idItem = z.number().int().positive().safe();
const item = z.object({
  id: idItem.nullable(),
  codigo: z.string().regex(/^(?!000)[0-9]{3}$/),
  nome: z.string().trim().min(2).max(60),
  descricao: z.string().trim().max(600),
  categoria: z.string().refine((valor) => CATEGORIAS.some((categoria) => categoria === valor)),
  raridade: z.enum(["comum", "raro", "epico", "lendario"]),
  preco: z.number().int().min(1).max(10_000_000),
  estoque: z.number().int().min(0).max(999_999),
}).strict();
const negado = { ok: false, mensagem: "Área restrita à staff." } as const;

export async function salvarItemIro(entrada: unknown): Promise<Resultado<null>> {
  const parsed = item.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira o código Iro, nome, descrição, preço e estoque." };
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { id, codigo, nome, descricao, categoria, raridade, preco, estoque } = parsed.data;
  const { error } = await supabase.rpc("staff_salvar_item_iro", {
    p_id: id, p_codigo: codigo, p_nome: nome, p_descricao: descricao,
    p_categoria: categoria, p_raridade: raridade, p_preco: preco, p_estoque: estoque,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar o item.") };

  revalidatePath("/loja", "layout");
  revalidatePath("/admin/itens");
  return { ok: true, data: null };
}

export async function mudarVendaIro(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ id: idItem, ativo: z.boolean() }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Item inválido." };
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_mudar_venda_iro", { p_id: parsed.data.id, p_ativo: parsed.data.ativo });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível atualizar a situação do item na loja e no Iro.") };

  revalidatePath("/loja", "layout");
  revalidatePath("/admin/itens");
  return { ok: true, data: null };
}
