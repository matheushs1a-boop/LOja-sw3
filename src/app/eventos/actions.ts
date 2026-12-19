"use server";

import { revalidatePath } from "next/cache";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { z } from "zod";
import { getModeradorContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

// Criar, editar e excluir eventos no Modo Staff com todos os campos visuais e informativos.

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;

const evento = z.object({
  id: z.number().int().positive().safe().optional(),
  nome: z.string().trim().min(3).max(60),
  descricao: z.string().trim().min(3).max(400),
  inicio: z.string().datetime({ offset: true }),
  fim: z.string().datetime({ offset: true }),
  descontoPct: z.number().int().min(0).max(90),
  ativo: z.boolean(),
  recompensa: z.string().trim().max(120).nullable().optional(),
  requisito: z.string().trim().max(120).nullable().optional(),
  localRp: z.string().trim().max(120).nullable().optional(),
  detalhes: z.string().max(4000).nullable().optional(),
  kanji: z.string().trim().max(4).nullable().optional(),
  thumb: z.enum(["coral", "azul", "torii", "floresta", "ouro", "noite", "custom"]).nullable().optional(),
  thumbImg: z.string().trim().regex(/^(https:\/\/|\/).+/).max(500).nullable().optional(),
}).strict().refine((e) => Date.parse(e.fim) > Date.parse(e.inicio), {
  message: "O fim precisa ser depois do início.",
  path: ["fim"],
});

async function concluir<T>(data: T): Promise<Resultado<T>> {
  await invalidarCachePublico(["catalogo"]);
  revalidatePath("/eventos");
  revalidatePath("/loja");
  return { ok: true, data };
}

export async function salvarEvento(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = evento.safeParse(entrada);
  if (!parsed.success) {
    const campo = String(parsed.error.issues[0]?.path[0] ?? "");
    const MENSAGENS: Record<string, string> = {
      fim: "O fim precisa ser depois do início.",
      nome: "O nome precisa ter de 3 a 60 caracteres.",
      descricao: "O resumo precisa ter de 3 a 400 caracteres.",
      descontoPct: "O desconto vai de 0 a 90%.",
      thumbImg: "A imagem de capa precisa ser uma URL https://.",
    };
    if (parsed.error.issues.some((i) => i.path[0] === "fim")) {
      return { ok: false, campo: "fim", mensagem: MENSAGENS.fim };
    }
    return MENSAGENS[campo]
      ? { ok: false, campo, mensagem: MENSAGENS[campo] }
      : { ok: false, mensagem: "Confira os dados do evento." };
  }
  const d = parsed.data;
  const camposBasicos = {
    nome: d.nome,
    descricao: d.descricao || null,
    inicio: d.inicio,
    fim: d.fim,
    desconto_pct: d.descontoPct,
    ativo: d.ativo,
  };
  const camposCompletos = {
    ...camposBasicos,
    recompensa: d.recompensa || null,
    requisito: d.requisito || null,
    local_rp: d.localRp || null,
    detalhes: d.detalhes?.trim() ? d.detalhes : null,
    kanji: d.kanji || null,
    thumb: d.thumb || null,
    thumb_img: d.thumbImg || null,
  };

  if (d.id) {
    let { data: alterados, error } = await supabase.from("eventos").update(camposCompletos).eq("id", d.id).select("id");
    if (error?.code === "42703") {
      ({ data: alterados, error } = await supabase.from("eventos").update(camposBasicos).eq("id", d.id).select("id"));
    }
    if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar o evento.") };
    // Sem linha de volta = evento apagado ou a RLS negou: não pode virar "salvo".
    if ((alterados ?? []).length === 0) {
      return { ok: false, mensagem: "Evento não encontrado ou sem permissão para editar. Recarregue a página." };
    }
    return concluir({ id: d.id });
  }

  let res = await supabase.from("eventos").insert(camposCompletos).select("id").single();
  if (res.error?.code === "42703") {
    res = await supabase.from("eventos").insert(camposBasicos).select("id").single();
  }
  if (res.error || !res.data) {
    return { ok: false, mensagem: mensagemDoErro(res.error ?? {}, "Não foi possível criar o evento.") };
  }
  return concluir({ id: Number(res.data.id) });
}

export async function excluirEvento(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = z.number().int().positive().safe().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Evento inválido." };

  const { data, error } = await supabase.from("eventos").delete().eq("id", parsed.data).select("id");
  if (error) {
    // Itens ligados ao evento impedem a exclusão (FK): desativar é o caminho seguro.
    return {
      ok: false,
      mensagem: error.code === "23503"
        ? "Há itens ligados a este evento. Desmarque \"Ativo\" em vez de excluir."
        : mensagemDoErro(error, "Não foi possível excluir o evento."),
    };
  }
  if (!data?.length) return { ok: false, mensagem: "Evento não encontrado (pode já ter sido excluído). Recarregue a página." };
  return concluir(null);
}
