"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

const postSchema = z
  .object({
    tipo: z.enum(["aviso", "venda", "troca", "procura"]),
    titulo: z.string().trim().min(3).max(60),
    texto: z.string().trim().min(3).max(400),
  })
  .strict();

/**
 * Publica no mural via RPC `mural_publicar` (supabase/migrations/20261128000003_funcoes.sql).
 * A própria RPC restringe `aviso` à staff e limita a 5 posts/hora.
 */
export async function publicarMural(
  entrada: unknown,
): Promise<Resultado<{ id: number }>> {
  const parsed = postSchema.safeParse(entrada);
  if (!parsed.success) {
    return {
      ok: false,
      mensagem: "Título e detalhes precisam ter pelo menos 3 caracteres.",
    };
  }

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, mensagem: "Entre com o Discord para publicar no mural." };
  }

  const { data, error } = await supabase.rpc("mural_publicar", {
    p_tipo: parsed.data.tipo,
    p_titulo: parsed.data.titulo,
    p_texto: parsed.data.texto,
  });

  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível publicar o anúncio."),
    };
  }

  revalidatePath("/mural");
  return { ok: true, data: { id: Number(data) } };
}
