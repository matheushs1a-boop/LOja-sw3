"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

// Criar, editar e excluir eventos no Modo Staff (como no loja-sw3.html).
// Campos e limites espelham public.eventos (migration 0001).

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;

const evento = z.object({
  id: z.number().int().positive().safe().optional(),
  nome: z.string().trim().min(3).max(60),
  descricao: z.string().trim().max(400),
  inicio: z.string().datetime({ offset: true }),
  fim: z.string().datetime({ offset: true }),
  descontoPct: z.number().int().min(0).max(90),
  ativo: z.boolean(),
}).strict().refine((e) => Date.parse(e.fim) > Date.parse(e.inicio), {
  message: "O fim precisa ser depois do início.",
  path: ["fim"],
});

function concluir<T>(data: T): Resultado<T> {
  revalidatePath("/eventos");
  revalidatePath("/loja");
  return { ok: true, data };
}

export async function salvarEvento(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = evento.safeParse(entrada);
  if (!parsed.success) {
    const fim = parsed.error.issues.some((i) => i.path[0] === "fim");
    return fim
      ? { ok: false, campo: "fim", mensagem: "O fim precisa ser depois do início." }
      : { ok: false, mensagem: "Confira os dados do evento." };
  }
  const d = parsed.data;
  const campos = {
    nome: d.nome,
    descricao: d.descricao || null,
    inicio: d.inicio,
    fim: d.fim,
    desconto_pct: d.descontoPct,
    ativo: d.ativo,
  };

  if (d.id) {
    const { error } = await supabase.from("eventos").update(campos).eq("id", d.id);
    if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar o evento.") };
    return concluir({ id: d.id });
  }

  const { data, error } = await supabase.from("eventos").insert(campos).select("id").single();
  if (error || !data) return { ok: false, mensagem: mensagemDoErro(error ?? {}, "Não foi possível criar o evento.") };
  return concluir({ id: Number(data.id) });
}

export async function excluirEvento(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = z.number().int().positive().safe().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Evento inválido." };

  const { error } = await supabase.from("eventos").delete().eq("id", parsed.data);
  if (error) {
    // Itens ligados ao evento impedem a exclusão (FK): desativar é o caminho seguro.
    return {
      ok: false,
      mensagem: error.code === "23503"
        ? "Há itens ligados a este evento. Desmarque \"Ativo\" em vez de excluir."
        : mensagemDoErro(error, "Não foi possível excluir o evento."),
    };
  }
  return concluir(null);
}
