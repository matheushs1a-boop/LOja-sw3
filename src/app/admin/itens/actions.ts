"use server";

import { revalidatePath } from "next/cache";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { invalidarCatalogoPublico } from "@/lib/supabase/catalogo";
import { z } from "zod";
import { CATEGORIAS, OPCOES_ICONE } from "@/lib/format";
import { getModeradorContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

const idItem = z.number().int().positive().safe();
const ICONES_VALIDOS = new Set<string>(OPCOES_ICONE.map((o) => o.id));

const item = z.object({
  id: idItem.nullable(),
  codigo: z.string().trim().regex(/^(?!000)[0-9]{3}$/).nullable().optional(),
  nome: z.string().trim().min(2).max(60),
  descricao: z.string().trim().max(600),
  categoria: z.string().refine((valor) => CATEGORIAS.some((categoria) => categoria === valor)),
  raridade: z.enum(["comum", "raro", "epico", "lendario"]),
  preco: z.number().int().min(1).max(10_000_000),
  estoque: z.number().int().min(0).max(999_999).nullable(),
  descontoPct: z.number().int().min(0).max(90).optional(),
  limitePorJogador: z.number().int().min(1).max(9999).nullable().optional(),
  eventoId: idItem.nullable().optional(),
  icone: z.string().refine((v) => ICONES_VALIDOS.has(v)).nullable().optional(),
  imagemUrl: z.string().trim().regex(/^(https:\/\/|\/).+/).max(500).nullable().optional(),
  ativo: z.boolean().optional(),
}).strict();

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;

export async function salvarItemIro(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const parsed = item.safeParse(entrada);
  if (!parsed.success) {
    return { ok: false, mensagem: "Confira os campos do item (código Iro, nome, preço, estoque, desconto e imagem)." };
  }
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const d = parsed.data;

  if (d.id === null && !d.codigo) {
    return { ok: false, mensagem: "Informe um código Iro de 001 a 999 para criar o item." };
  }

  const { data, error } = await supabase.rpc("staff_salvar_item_completo", {
    p_id: d.id,
    p_codigo: d.codigo ?? null,
    p_nome: d.nome,
    p_descricao: d.descricao,
    p_categoria: d.categoria,
    p_raridade: d.raridade,
    p_preco: d.preco,
    p_estoque: d.estoque,
    p_desconto_pct: d.descontoPct ?? 0,
    p_limite_por_jogador: d.limitePorJogador ?? null,
    p_evento_id: d.eventoId ?? null,
    p_icone: d.icone ?? null,
    p_imagem_url: d.imagemUrl ?? null,
    p_ativo: d.ativo ?? true,
  });

  // Fallback automático se a migration 0027 ainda não foi aplicada no Supabase
  if (error?.code === "42883" || error?.code === "PGRST202") {
    if (!d.codigo) {
      return { ok: false, mensagem: "Aplique a migration 0027 no Supabase para editar itens sem código Iro." };
    }
    const legado = await supabase.rpc("staff_salvar_item_iro", {
      p_id: d.id,
      p_codigo: d.codigo,
      p_nome: d.nome,
      p_descricao: d.descricao,
      p_categoria: d.categoria,
      p_raridade: d.raridade,
      p_preco: d.preco,
      p_estoque: d.estoque ?? 0,
    });
    if (legado.error) {
      return { ok: false, mensagem: mensagemDoErro(legado.error, "Não foi possível salvar o item.") };
    }
    await invalidarCachePublico(["catalogo", "sitemap"]);
    invalidarCatalogoPublico();
    revalidatePath("/loja", "layout");
    revalidatePath("/admin/itens");
    return { ok: true, data: { id: Number(legado.data ?? d.id ?? 0) } };
  }

  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar o item.") };

  await invalidarCachePublico(["catalogo", "sitemap"]);
  invalidarCatalogoPublico();
  revalidatePath("/loja", "layout");
  revalidatePath("/admin/itens");
  return { ok: true, data: { id: Number(data ?? d.id ?? 0) } };
}

export async function mudarVendaIro(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ id: idItem, ativo: z.boolean() }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Item inválido." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_mudar_venda_iro", { p_id: parsed.data.id, p_ativo: parsed.data.ativo });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível atualizar a situação do item na loja e no Iro.") };

  await invalidarCachePublico(["catalogo", "sitemap"]);
  invalidarCatalogoPublico();
  revalidatePath("/loja", "layout");
  revalidatePath("/admin/itens");
  return { ok: true, data: null };
}

export async function excluirItemIro(id: unknown): Promise<Resultado<{ excluido: boolean }>> {
  const parsed = idItem.safeParse(id);
  if (!parsed.success) return { ok: false, mensagem: "Item inválido." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;

  const { data, error } = await supabase.rpc("staff_excluir_item", { p_id: parsed.data });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir o item.") };

  await invalidarCachePublico(["catalogo", "sitemap"]);
  invalidarCatalogoPublico();
  revalidatePath("/loja", "layout");
  revalidatePath("/admin/itens");
  return { ok: true, data: { excluido: Boolean(data) } };
}
