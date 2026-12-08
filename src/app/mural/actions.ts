"use server";

import { revalidatePath } from "next/cache";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { z } from "zod";
import { getModeradorContext } from "@/lib/supabase/staff";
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

  await invalidarCachePublico(["mural"]);
  revalidatePath("/mural");
  return { ok: true, data: { id: Number(data) } };
}

const idPost = z.string().regex(/^[1-9][0-9]{0,18}$/);

export async function apagarMural(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ id: idPost, moderar: z.boolean() }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Anúncio inválido." };

  const { id, moderar } = parsed.data;
  const supabase = moderar
    ? (await getModeradorContext()).supabase
    : await createServerSupabase();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };

  const { error } = moderar
    ? await supabase.rpc("mural_moderar", { p_post: id, p_status: "apagado" })
    : await supabase.rpc("mural_apagar_meu", { p_post: id });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível apagar o anúncio.") };

  await invalidarCachePublico(["mural"]);
  revalidatePath("/mural");
  return { ok: true, data: null };
}

export async function editarMural(entrada: unknown): Promise<Resultado<null>> {
  const parsed = postSchema.extend({ id: idPost }).safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira o título e os detalhes." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };

  const { id, tipo, titulo, texto } = parsed.data;
  const { error } = await supabase.rpc("mural_editar_staff", {
    p_post: id, p_tipo: tipo, p_titulo: titulo, p_texto: texto,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível editar o anúncio.") };

  await invalidarCachePublico(["mural"]);
  revalidatePath("/mural");
  return { ok: true, data: null };
}

export async function fixarMural(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ id: idPost, fixado: z.boolean() }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Anúncio inválido." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };

  const { error } = await supabase.rpc("mural_moderar", {
    p_post: parsed.data.id,
    p_fixado: parsed.data.fixado,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível alterar o destaque do anúncio.") };

  await invalidarCachePublico(["mural"]);
  revalidatePath("/mural");
  return { ok: true, data: null };
}
