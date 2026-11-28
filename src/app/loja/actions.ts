"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

// O cliente manda só o item, a quantidade e o cupom. Preço, desconto e saldo
// são calculados dentro de comprar_item() (supabase/migrations/..._funcoes.sql).
const pedido = z.object({
  item_id: z.number().int().positive().safe(),
  quantidade: z.number().int().min(1).max(99).default(1),
  cupom: z.string().trim().max(24).nullable(),
}).strict();

export interface CompraConcluida {
  compra_id: number;
  preco_unit: number;
  total: number;
  saldo: number;
}

export async function comprarItem(entrada: unknown): Promise<Resultado<CompraConcluida>> {
  const parsed = pedido.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados da compra inválidos." };

  const supabase = createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, mensagem: "Entre com o Discord para comprar." };

  const { data, error } = await supabase.rpc("comprar_item", {
    p_item_id: parsed.data.item_id,
    p_quantidade: parsed.data.quantidade,
    p_cupom: parsed.data.cupom || null,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível concluir a compra.") };

  const { data: item } = await supabase.from("itens").select("slug").eq("id", parsed.data.item_id).maybeSingle();
  revalidatePath("/loja");
  if (item?.slug) revalidatePath(`/loja/${item.slug}`);
  revalidatePath("/perfil");
  return { ok: true, data: data as CompraConcluida };
}

/** Prévia do cupom (o jogador não pode listar a tabela de cupons). */
export async function validarCupom(codigo: unknown): Promise<Resultado<{ codigo: string; desconto_pct: number; fim: string | null }>> {
  const parsed = z.string().trim().min(3).max(24).safeParse(codigo);
  if (!parsed.success) return { ok: false, campo: "cupom", mensagem: "Digite o código do cupom." };

  const supabase = createServerSupabase();
  const { data, error } = await supabase.rpc("validar_cupom", { p_codigo: parsed.data });
  if (error) return { ok: false, campo: "cupom", mensagem: mensagemDoErro(error, "Este cupom não existe ou já expirou.") };
  return { ok: true, data };
}
