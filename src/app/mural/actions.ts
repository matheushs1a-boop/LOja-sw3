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

const cargosSchema = z.array(z.string().regex(/^[0-9]{5,25}$/)).max(20).default([]);

/** Configurações do anúncio (migration 0053). O banco confere tudo de novo. */
const configSchema = z
  .object({
    duracao: z.enum(["1h", "6h", "24h", "3d", "7d", "30d", "custom", "sem_limite"]).default("7d"),
    expiraEm: z.string().datetime({ offset: true }).nullish(),
    visibilidade: z.enum(["todos", "logados", "staff", "cargos"]).default("todos"),
    visivelCargos: cargosSchema,
    interacao: z.enum(["todos", "cargos"]).default("todos"),
    interacaoCargos: cargosSchema,
  })
  .strict();

const novoPostSchema = postSchema.extend({ config: configSchema.optional(), deStaff: z.boolean().optional() }).strict();

function configParaJson(c: z.infer<typeof configSchema>) {
  return {
    duracao: c.duracao,
    expira_em: c.duracao === "custom" ? c.expiraEm ?? null : null,
    visibilidade: c.visibilidade,
    visivel_cargos: c.visibilidade === "cargos" ? c.visivelCargos : [],
    interacao: c.interacao,
    interacao_cargos: c.interacao === "cargos" ? c.interacaoCargos : [],
  };
}

async function depoisDeMudar() {
  await invalidarCachePublico(["mural"]);
  revalidatePath("/mural");
}

/**
 * Publica no mural via RPC `mural_publicar_v3` (migration 0053): avisos da staff só
 * pela staff, prazo, visibilidade, limite de ativos e suspensão garantidos no banco.
 */
export async function publicarMural(
  entrada: unknown,
): Promise<Resultado<{ id: number }>> {
  const parsed = novoPostSchema.safeParse(entrada);
  if (!parsed.success) {
    return {
      ok: false,
      mensagem: "Confira o título, os detalhes (pelo menos 3 caracteres) e as configurações.",
    };
  }

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, mensagem: "Entre com o Discord para publicar no mural." };
  }

  const { tipo, titulo, texto, config, deStaff } = parsed.data;
  const { data, error } = await supabase.rpc("mural_publicar_v3", {
    p: {
      tipo,
      titulo,
      texto,
      ...(tipo === "aviso" && deStaff !== undefined ? { de_staff: deStaff } : {}),
      ...configParaJson(configSchema.parse(config ?? {})),
    },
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

/** Autor edita o próprio anúncio; a staff edita qualquer um (inclusive a categoria). */
export async function editarAnuncioMural(entrada: unknown): Promise<Resultado<null>> {
  const parsed = postSchema
    .extend({ id: idPost, config: configSchema.optional(), mudarPrazo: z.boolean().default(false) })
    .strict()
    .safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira o título, os detalhes e as configurações." };
  const { id, tipo, titulo, texto, config, mudarPrazo } = parsed.data;
  const json: Record<string, unknown> = { tipo, titulo, texto };
  if (config) {
    const c = configParaJson(configSchema.parse(config));
    Object.assign(json, {
      visibilidade: c.visibilidade,
      visivel_cargos: c.visivel_cargos,
      interacao: c.interacao,
      interacao_cargos: c.interacao_cargos,
    });
    if (mudarPrazo) Object.assign(json, { duracao: c.duracao, expira_em: c.expira_em });
  }
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("mural_editar_v3", { p_post: id, p: json });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível editar o anúncio.") };
  await depoisDeMudar();
  return { ok: true, data: null };
}

/**
 * Registra as imagens do anúncio de Procura (já enviadas pelo navegador ao bucket,
 * na pasta do autor). O banco confere o autor, o tipo, a pasta e o máximo.
 */
export async function definirImagensMural(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z
    .object({
      id: idPost,
      paths: z.array(z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|gif)$/)).max(8),
    })
    .strict()
    .safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Imagens inválidas." };
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("mural_imagens_definir", { p_post: parsed.data.id, p_paths: parsed.data.paths });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar as imagens.") };
  await depoisDeMudar();
  return { ok: true, data: null };
}

/**
 * Itens do anúncio de Venda/Troca (do inventário do autor e/ou itens que quer)
 * e preço da Venda. O banco confere posse, quantidade e se o item é negociável.
 */
export async function definirItensMural(entrada: unknown): Promise<Resultado<null>> {
  const qtd = z.number().int().min(1).max(999);
  const preco = z.number().int().min(1).max(100_000_000).nullable();
  const parsed = z
    .object({
      id: idPost,
      oferece: z.array(z.object({ itemId: z.number().int().positive(), quantidade: qtd }).strict()).max(9),
      quer: z.array(z.object({ itemId: z.number().int().positive(), quantidade: qtd }).strict()).max(9),
      precoSryo: preco,
      precoStoken: preco,
      aceitaPropostas: z.boolean(),
    })
    .strict()
    .safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Itens ou preço inválidos." };
  const d = parsed.data;
  const itens = [
    ...d.oferece.map((i) => ({ item_id: i.itemId, quantidade: i.quantidade, papel: "oferece" })),
    ...d.quer.map((i) => ({ item_id: i.itemId, quantidade: i.quantidade, papel: "quer" })),
  ];
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("mural_itens_definir", {
    p_post: d.id,
    p_itens: itens,
    p_preco_sryo: d.precoSryo,
    p_preco_stoken: d.precoStoken,
    p_aceita_propostas: d.aceitaPropostas,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar os itens.") };
  await depoisDeMudar();
  return { ok: true, data: null };
}

/** Autor (ou staff) encerra o anúncio: sai do mural sem apagar. */
export async function encerrarMural(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ id: idPost }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Anúncio inválido." };
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("mural_encerrar", { p_post: parsed.data.id });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível encerrar o anúncio.") };
  await depoisDeMudar();
  return { ok: true, data: null };
}

/** Staff oculta (ou volta a mostrar) um anúncio para revisar, sem apagar. */
export async function ocultarMural(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ id: idPost, oculto: z.boolean() }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Anúncio inválido." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };
  const { error } = await supabase.rpc("mural_staff_ocultar", { p_post: parsed.data.id, p_oculto: parsed.data.oculto });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ocultar o anúncio.") };
  await depoisDeMudar();
  return { ok: true, data: null };
}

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

/**
 * Staff apaga vários anúncios de uma vez (seleção no Modo Staff). Cada um passa
 * pelo mesmo `mural_moderar` do apagar avulso, com auditoria individual.
 */
export async function apagarVariosMural(
  entrada: unknown,
): Promise<Resultado<{ apagados: number; falhas: number }>> {
  const parsed = z.object({ ids: z.array(idPost).min(1).max(100) }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Seleção inválida." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };

  const ids = [...new Set(parsed.data.ids)];
  const resultados = await Promise.all(
    ids.map((id) => supabase.rpc("mural_moderar", { p_post: id, p_status: "apagado" })),
  );
  const erros = resultados.filter((r) => r.error);
  const apagados = ids.length - erros.length;
  if (apagados > 0) await depoisDeMudar();
  if (apagados === 0) {
    return { ok: false, mensagem: mensagemDoErro(erros[0].error!, "Não foi possível apagar os anúncios.") };
  }
  return { ok: true, data: { apagados, falhas: erros.length } };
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
