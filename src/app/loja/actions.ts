"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { LIMITES } from "@/lib/limites";
import { notificarDiscordStaff } from "@/lib/discord-webhook";
import { formatarRyo } from "@/lib/format";

// O cliente manda item, quantidade, cupom e chave de idempotência.
// Preço, desconto e saldo são calculados dentro de comprar_item().
const pedido = z.object({
  item_id: z.number().int().positive().safe(),
  quantidade: z.number().int().min(1).max(99).default(1),
  cupom: z.string().trim().max(LIMITES.CUPOM_CODIGO.max).nullable(),
  chave: z.string().uuid().optional(),
}).strict();

export interface CompraConcluida {
  compra_id: number;
  preco_unit: number;
  total: number;
  saldo: number;
  idempotente?: boolean;
}

export async function comprarItem(entrada: unknown): Promise<Resultado<CompraConcluida>> {
  const parsed = pedido.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados da compra inválidos." };

  const supabase = createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, mensagem: "Entre com o Discord para comprar." };

  const rpcArgs: Record<string, unknown> = {
    p_item_id: parsed.data.item_id,
    p_quantidade: parsed.data.quantidade,
    p_cupom: parsed.data.cupom || null,
  };
  if (parsed.data.chave) {
    rpcArgs.p_chave = parsed.data.chave;
  }

  const { data, error } = await supabase.rpc("comprar_item", rpcArgs);
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível concluir a compra.") };

  const resultado = data as CompraConcluida;
  const { data: item } = await supabase
    .from("itens")
    .select("slug, nome")
    .eq("id", parsed.data.item_id)
    .maybeSingle();

  if (!resultado.idempotente) {
    notificarDiscordStaff({
      tipo: "compra",
      titulo: "Nova compra para entrega no RP",
      descricao: `Pedido #${resultado.compra_id}: **${item?.nome ?? `Item #${parsed.data.item_id}`}** (${parsed.data.quantidade}x)`,
      campos: [
        { name: "Total", value: `${formatarRyo(resultado.total)} Ryō`, inline: true },
        { name: "Cupom", value: parsed.data.cupom || "Nenhum", inline: true },
      ],
    });
  }

  revalidatePath("/loja");
  if (item?.slug) revalidatePath(`/loja/${item.slug}`);
  revalidatePath("/perfil");
  return { ok: true, data: resultado };
}

/** Prévia do cupom (o jogador não pode listar a tabela de cupons). */
export async function validarCupom(codigo: unknown): Promise<Resultado<{ codigo: string; desconto_pct: number; fim: string | null }>> {
  const parsed = z
    .string()
    .trim()
    .min(LIMITES.CUPOM_CODIGO.min)
    .max(LIMITES.CUPOM_CODIGO.max)
    .safeParse(codigo);
  if (!parsed.success) return { ok: false, campo: "cupom", mensagem: "Digite o código do cupom." };

  const supabase = createServerSupabase();
  const { data, error } = await supabase.rpc("validar_cupom", { p_codigo: parsed.data });
  if (error) return { ok: false, campo: "cupom", mensagem: mensagemDoErro(error, "Este cupom não existe ou já expirou.") };
  return { ok: true, data };
}
