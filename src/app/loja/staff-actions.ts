"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

// Ferramentas do Modo Staff na página do item (como no loja-sw3.html).
// Toda ação confere o cargo no servidor (getStaffContext) e a RLS confere de novo (is_staff()).
// Limites espelham a migration 0005 (item_notas, item_tecnicas, itens.descricao_longa).

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;

const id = z.number().int().positive().safe();

const descricao = z.object({
  itemId: id,
  texto: z.string().max(8000),
}).strict();

const nota = z.object({
  itemId: id,
  rotulo: z.string().trim().min(1).max(30),
  valor: z.string().trim().min(1).max(80),
  cor: z.enum(["verde", "azul", "roxo", "dourado", "vermelho", "cinza"]),
}).strict();

const stat = z.object({
  rotulo: z.string().trim().min(1).max(20),
  valor: z.string().trim().min(1).max(30),
}).strict();

const tecnica = z.object({
  itemId: id,
  tecnicaId: id.optional(),
  aba: z.enum(["base", "despertar", "finalizacao"]),
  nome: z.string().trim().min(2).max(60),
  tipo: z.enum(["basico", "especial", "variante", "passiva", "combo", "ultimate"]),
  descricao: z.string().trim().min(3).max(1500),
  tags: z.array(z.string().trim().min(1).max(24)).max(8)
    .refine((t) => new Set(t.map((x) => x.toLowerCase())).size === t.length, "Tags repetidas."),
  stats: z.array(stat).max(4),
}).strict();

const remover = z.object({ itemId: id, id }).strict();

async function revalidarItem(supabase: NonNullable<Awaited<ReturnType<typeof getStaffContext>>["supabase"]>, itemId: number) {
  const { data } = await supabase.from("itens").select("slug").eq("id", itemId).maybeSingle();
  revalidatePath("/loja");
  if (data?.slug) revalidatePath(`/loja/${data.slug}`);
}

export async function salvarDescricaoItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = descricao.safeParse(entrada);
  if (!parsed.success) return { ok: false, campo: "texto", mensagem: "A descrição pode ter até 8000 caracteres." };

  const texto = parsed.data.texto.trim() ? parsed.data.texto : null; // vazio = null (regra da 0005)
  const { error } = await supabase.from("itens").update({ descricao_longa: texto }).eq("id", parsed.data.itemId);
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a descrição.") };
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}

export async function adicionarNotaItem(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = nota.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { count } = await supabase.from("item_notas")
    .select("id", { count: "exact", head: true }).eq("item_id", parsed.data.itemId);
  const { data, error } = await supabase.from("item_notas").insert({
    item_id: parsed.data.itemId,
    rotulo: parsed.data.rotulo,
    valor: parsed.data.valor,
    cor: parsed.data.cor,
    ordem: Math.min(count ?? 0, 32767),
  }).select("id").single();
  if (error || !data) return { ok: false, mensagem: mensagemDoErro(error ?? {}, "Não foi possível adicionar a nota.") };
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: { id: Number(data.id) } };
}

export async function removerNotaItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = remover.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { error } = await supabase.from("item_notas").delete()
    .eq("id", parsed.data.id).eq("item_id", parsed.data.itemId);
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível remover a nota.") };
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}

export async function salvarTecnicaItem(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = tecnica.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;

  const campos = {
    aba: d.aba,
    nome: d.nome,
    tipo: d.tipo,
    descricao: d.descricao,
    tags: d.tags,
    stats: d.stats,
  };

  if (d.tecnicaId) {
    const { error } = await supabase.from("item_tecnicas").update(campos)
      .eq("id", d.tecnicaId).eq("item_id", d.itemId);
    if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a técnica.") };
    await revalidarItem(supabase, d.itemId);
    return { ok: true, data: { id: d.tecnicaId } };
  }

  const { count } = await supabase.from("item_tecnicas")
    .select("id", { count: "exact", head: true }).eq("item_id", d.itemId).eq("aba", d.aba);
  const { data, error } = await supabase.from("item_tecnicas")
    .insert({ ...campos, item_id: d.itemId, ordem: Math.min(count ?? 0, 32767) })
    .select("id").single();
  if (error || !data) return { ok: false, mensagem: mensagemDoErro(error ?? {}, "Não foi possível criar a técnica.") };
  await revalidarItem(supabase, d.itemId);
  return { ok: true, data: { id: Number(data.id) } };
}

export async function removerTecnicaItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = remover.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { error } = await supabase.from("item_tecnicas").delete()
    .eq("id", parsed.data.id).eq("item_id", parsed.data.itemId);
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir a técnica.") };
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}
