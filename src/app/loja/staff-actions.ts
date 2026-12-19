"use server";

import { revalidatePath } from "next/cache";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { z } from "zod";
import { getModeradorContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

// Ferramentas completas do Modo Staff na página do item.
// Toda ação confere o cargo no servidor (getModeradorContext) e a RLS confere de novo
// (is_moderador(), desde a migration 0032: ADM, DONO e o cargo Mod).
// Updates usam .select("id"): sem linha de volta = registro apagado ou RLS negou, e isso vira erro.

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;

const id = z.number().int().positive().safe();

const descricao = z.object({
  itemId: id,
  texto: z.string().max(8000),
}).strict();

const corNota = z.enum(["verde", "azul", "roxo", "dourado", "vermelho", "cinza"]);

const nota = z.object({
  itemId: id,
  rotulo: z.string().trim().min(1).max(30),
  valor: z.string().trim().min(1).max(80),
  cor: corNota,
}).strict();

const editarNotaSchema = nota.extend({
  id,
}).strict();

const stat = z.object({
  rotulo: z.string().trim().min(1).max(30),
  valor: z.string().trim().min(1).max(80),
}).strict();

const tecnicaImportavelSchema = z.object({
  aba: z.string().trim().min(1).max(32),
  abaRotulo: z.string().trim().max(40).nullable().optional(),
  nome: z.string().trim().min(2).max(100),
  tipo: z.enum(["basico", "especial", "variante", "passiva", "combo", "ultimate"]),
  descricao: z.string().trim().min(1).max(4000),
  comando: z.string().trim().max(60).nullable().optional(),
  condicoes: z.string().trim().max(300).nullable().optional(),
  requisitos: z.array(z.string().trim().min(1).max(80)).max(8).optional(),
  detalhes: z.string().max(8000).nullable().optional(),
  midiaUrl: z.string().trim().regex(/^https:\/\/.+/).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12),
  stats: z.array(stat).max(6),
}).strict();

const tecnica = z.object({
  itemId: id,
  tecnicaId: id.optional(),
  aba: z.string().trim().min(1).max(32),
  abaRotulo: z.string().trim().max(40).nullable().optional(),
  nome: z.string().trim().min(2).max(100),
  tipo: z.enum(["basico", "especial", "variante", "passiva", "combo", "ultimate"]),
  descricao: z.string().trim().min(1).max(4000),
  comando: z.string().trim().max(60).nullable().optional(),
  condicoes: z.string().trim().max(300).nullable().optional(),
  requisitos: z.array(z.string().trim().min(1).max(80)).max(8).optional(),
  detalhes: z.string().max(8000).nullable().optional(),
  midiaPath: z.string().trim().regex(/^[0-9]+\/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|gif|mp4|webm)$/).nullable().optional(),
  midiaUrl: z.string().trim().regex(/^https:\/\/.+/).nullable().optional(),
  midiaTipo: z.enum(["imagem", "video"]).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12)
    .refine((t) => new Set(t.map((x) => x.toLowerCase())).size === t.length, "Tags repetidas."),
  stats: z.array(stat).max(6),
  /** Quando a staff edita ou cria técnica em um item que ainda usa o JSON estático do catálogo. */
  importarEstilo: z.object({
    tecnicas: z.array(tecnicaImportavelSchema).max(200),
    substituirIndice: z.number().int().min(0).optional(),
  }).strict().optional(),
}).strict();

const remover = z.object({ itemId: id, id }).strict();

const removerDoEstiloSchema = z.object({
  itemId: id,
  tecnicas: z.array(tecnicaImportavelSchema).max(200),
  removerIndice: z.number().int().min(0),
}).strict();

const reordenarSchema = z.object({
  itemId: id,
  ids: z.array(id).min(1).max(200),
}).strict();

async function revalidarItem(
  supabase: NonNullable<Awaited<ReturnType<typeof getModeradorContext>>["supabase"]>,
  itemId: number,
) {
  const { data } = await supabase.from("itens").select("slug").eq("id", itemId).maybeSingle();
  await invalidarCachePublico(["catalogo", "sitemap"]);
  revalidatePath("/loja");
  revalidatePath("/admin/itens");
  if (data?.slug) revalidatePath(`/loja/${data.slug}`);
}

export async function salvarDescricaoItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = descricao.safeParse(entrada);
  if (!parsed.success) return { ok: false, campo: "texto", mensagem: "A descrição pode ter até 8000 caracteres." };

  const texto = parsed.data.texto.trim() ? parsed.data.texto : null; // vazio = null (regra da 0005)
  const { data, error } = await supabase.from("itens").update({ descricao_longa: texto })
    .eq("id", parsed.data.itemId).select("id");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a descrição.") };
  if ((data ?? []).length === 0) {
    return { ok: false, mensagem: "Item não encontrado ou sem permissão para editar. Recarregue a página." };
  }
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}

export async function adicionarNotaItem(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getModeradorContext();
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

export async function editarNotaItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = editarNotaSchema.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await supabase.from("item_notas").update({
    rotulo: parsed.data.rotulo,
    valor: parsed.data.valor,
    cor: parsed.data.cor,
  }).eq("id", parsed.data.id).eq("item_id", parsed.data.itemId).select("id");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível atualizar a nota.") };
  if ((data ?? []).length === 0) {
    return { ok: false, mensagem: "Nota não encontrada (pode ter sido apagada) ou sem permissão. Recarregue a página." };
  }
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}

export async function removerNotaItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = remover.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await supabase.from("item_notas").delete()
    .eq("id", parsed.data.id).eq("item_id", parsed.data.itemId).select("id");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível remover a nota.") };
  if (!data?.length) return { ok: false, mensagem: "Nota não encontrada (pode já ter sido apagada). Recarregue a página." };
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}

const MIME_TO_EXT: Record<string, { ext: string; tipo: "imagem" | "video" }> = {
  "image/png": { ext: "png", tipo: "imagem" },
  "image/jpeg": { ext: "jpg", tipo: "imagem" },
  "image/webp": { ext: "webp", tipo: "imagem" },
  "image/gif": { ext: "gif", tipo: "imagem" },
  "video/mp4": { ext: "mp4", tipo: "video" },
  "video/webm": { ext: "webm", tipo: "video" },
};

/** Envia imagem, GIF ou vídeo curto (até 8 MB) para o bucket `item-midia/<itemId>/<uuid>.<ext>`. */
export async function uploadMidiaItem(
  formData: FormData,
): Promise<Resultado<{ path: string; url: string; tipo: "imagem" | "video" }>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;

  const itemIdRaw = Number(formData.get("itemId"));
  const file = formData.get("file");
  const permitirVideo = formData.get("permitirVideo") !== "false";
  if (!(file instanceof File)) return { ok: false, mensagem: "Selecione um arquivo." };

  const meta = MIME_TO_EXT[file.type];
  if (!meta || (!permitirVideo && meta.tipo === "video")) {
    return {
      ok: false,
      mensagem: permitirVideo
        ? "Formato inválido. Use PNG, JPG, WebP, GIF, MP4 ou WebM."
        : "Formato inválido. Use PNG, JPG, WebP ou GIF.",
    };
  }
  if (file.size > 8 * 1024 * 1024) {
    return { ok: false, mensagem: "O arquivo deve ter no máximo 8 MB." };
  }

  // Capa de evento vai para item-midia/eventos/ (política de Storage da migration 0036).
  const pasta = formData.get("pasta") === "eventos"
    ? "eventos"
    : Number.isInteger(itemIdRaw) && itemIdRaw > 0 ? String(itemIdRaw) : "itens";
  const path = `${pasta}/${crypto.randomUUID()}.${meta.ext}`;
  const { error } = await supabase.storage.from("item-midia").upload(path, file, {
    contentType: file.type,
    cacheControl: "31536000", // nome único (UUID): o arquivo nunca muda
    upsert: false,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível enviar o arquivo.") };
  const { data } = supabase.storage.from("item-midia").getPublicUrl(path);
  return { ok: true, data: { path, url: data.publicUrl, tipo: meta.tipo } };
}

export async function salvarTecnicaItem(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = tecnica.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;

  // Se o item ainda usava técnicas estáticas do catálogo, importa primeiro para o banco (sem duplicar).
  let tecnicaAlvoId = d.tecnicaId;
  if (d.importarEstilo && !tecnicaAlvoId) {
    const { data: idsImportados, error: errImp } = await supabase.rpc("staff_importar_tecnicas_estilo", {
      p_item_id: d.itemId,
      p_tecnicas: d.importarEstilo.tecnicas,
    });
    if (errImp) {
      return {
        ok: false,
        mensagem: mensagemDoErro(
          errImp,
          "Não foi possível preparar as técnicas do catálogo para edição. Aplique a migration 0027 no Supabase.",
        ),
      };
    }
    if (
      d.importarEstilo.substituirIndice !== undefined &&
      Array.isArray(idsImportados) &&
      idsImportados[d.importarEstilo.substituirIndice]
    ) {
      tecnicaAlvoId = Number(idsImportados[d.importarEstilo.substituirIndice]);
    }
  }

  const midiaPath = d.midiaPath || null;
  const midiaUrl = midiaPath ? null : (d.midiaUrl || null);
  const midiaTipo =
    midiaPath || midiaUrl
      ? (d.midiaTipo ?? (/\.(mp4|webm)(\?.*)?$/i.test(midiaPath ?? midiaUrl ?? "") ? "video" : "imagem"))
      : null;

  const camposCompletos = {
    aba: d.aba,
    aba_rotulo: d.abaRotulo?.trim() || null,
    nome: d.nome,
    tipo: d.tipo,
    descricao: d.descricao,
    comando: d.comando?.trim() || null,
    condicoes: d.condicoes?.trim() || null,
    requisitos: d.requisitos ?? [],
    detalhes: d.detalhes?.trim() ? d.detalhes : null,
    midia_path: midiaPath,
    midia_url: midiaUrl,
    midia_tipo: midiaTipo,
    tags: d.tags,
    stats: d.stats,
  };

  if (tecnicaAlvoId) {
    const { data: alteradas, error } = await supabase.from("item_tecnicas").update(camposCompletos)
      .eq("id", tecnicaAlvoId).eq("item_id", d.itemId).select("id");
    if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a técnica.") };
    if ((alteradas ?? []).length === 0) {
      return { ok: false, mensagem: "Técnica não encontrada (pode ter sido apagada) ou sem permissão. Recarregue a página." };
    }
    await revalidarItem(supabase, d.itemId);
    return { ok: true, data: { id: tecnicaAlvoId } };
  }

  const { count } = await supabase.from("item_tecnicas")
    .select("id", { count: "exact", head: true }).eq("item_id", d.itemId).eq("aba", d.aba);
  const { data, error } = await supabase.from("item_tecnicas")
    .insert({ ...camposCompletos, item_id: d.itemId, ordem: Math.min(count ?? 0, 32767) })
    .select("id").single();
  if (error || !data) return { ok: false, mensagem: mensagemDoErro(error ?? {}, "Não foi possível criar a técnica.") };
  await revalidarItem(supabase, d.itemId);
  return { ok: true, data: { id: Number(data.id) } };
}

export async function removerTecnicaItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = remover.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await supabase.from("item_tecnicas").delete()
    .eq("id", parsed.data.id).eq("item_id", parsed.data.itemId).select("id");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir a técnica.") };
  if (!data?.length) return { ok: false, mensagem: "Técnica não encontrada (pode já ter sido apagada). Recarregue a página." };
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}

/** Exclui uma técnica do catálogo estático importando todas as demais para o banco. */
export async function removerTecnicaEstiloItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = removerDoEstiloSchema.safeParse(entrada);
  if (!parsed.success) return invalido;

  const restantes = parsed.data.tecnicas.filter((_, idx) => idx !== parsed.data.removerIndice);
  const { error } = await supabase.rpc("staff_importar_tecnicas_estilo", {
    p_item_id: parsed.data.itemId,
    p_tecnicas: restantes,
  });
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível excluir a técnica do catálogo."),
    };
  }
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}

export async function reordenarTecnicasItem(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = reordenarSchema.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { error } = await supabase.rpc("item_reordenar", {
    p_tabela: "item_tecnicas",
    p_item_id: parsed.data.itemId,
    p_ids: parsed.data.ids,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível reordenar as técnicas.") };
  await revalidarItem(supabase, parsed.data.itemId);
  return { ok: true, data: null };
}

export async function restaurarTecnicasEstiloItem(itemId: unknown): Promise<Resultado<null>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const parsed = id.safeParse(itemId);
  if (!parsed.success) return invalido;

  const { error } = await supabase.rpc("staff_restaurar_tecnicas_estilo", {
    p_item_id: parsed.data,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível restaurar as técnicas padrão.") };
  await revalidarItem(supabase, parsed.data);
  return { ok: true, data: null };
}
