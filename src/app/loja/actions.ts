"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";

const pedido = z.object({
  item_id: z.number().int().positive().safe(),
  cupom: z.string().trim().nullable(),
}).strict();

export async function comprarItem(entrada: unknown) {
  const parsed = pedido.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados da compra inválidos." } as const;

  const supabase = createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, mensagem: "Entre com o Discord para comprar." } as const;

  const { error } = await supabase.rpc("comprar_item", {
    p_item_id: parsed.data.item_id,
    p_cupom: parsed.data.cupom || null,
  });

  if (error) {
    return {
      ok: false,
      mensagem: error.code === "P0001" ? error.message : "Não foi possível concluir a compra.",
    } as const;
  }

  revalidatePath("/loja");
  revalidatePath(`/loja/${parsed.data.item_id}`);
  revalidatePath("/perfil");
  return { ok: true } as const;
}
