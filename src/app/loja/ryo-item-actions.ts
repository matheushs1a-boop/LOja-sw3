"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { getModeradorContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

// Edição dos itens da Loja de Ryō (leth_shop_stock, moeda = 'ryo', ID 1000+) pela staff.
// O cargo é conferido aqui (getModeradorContext) e de novo no banco (is_moderador() em cada RPC, 0073).
// Nada é gravado direto em tabela: só pelas funções staff_ryo_item_* (que registram em audit_log).
const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;

const idItem = z.string().regex(/^[0-9]{4,6}$/).refine((v) => Number(v) >= 1000, "ID a partir de 1000");
const idLinha = z.number().int().positive().safe();

function recarregar(itemId: string) {
  revalidatePath(`/loja/ryo/${itemId}`);
}

// ---------------------------------------------------------------- Item (campos do bot)
const dadosItem = z.object({
  nome: z.string().trim().min(1).max(60),
  descricao: z.string().max(500),
  categoria: z.string().trim().min(1).max(50),
  valor: z.number().int().min(0).max(999_999_999),
  quantidade: z.number().int().min(0).max(9_999_999),
  usos: z.number().int().min(0).max(1_000_000),
  requisitos: z.string().max(400),
  imagem: z.string().trim().max(500),
  /** ISO com fuso, ou vazio = sem prazo. */
  disponivel_ate: z.string().max(40),
  ativo: z.boolean(),
}).strict();

const salvarItemSchema = z.object({
  itemId: idItem,
  /** null = criar item novo com este ID. */
  versao: z.string().regex(/^[0-9a-f]{32}$/).nullable(),
  dados: dadosItem,
}).strict();

export async function salvarItemRyo(entrada: unknown): Promise<Resultado<{ id: string; versao: string; criado: boolean }>> {
  const parsed = salvarItemSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const d = parsed.data.dados;
  const { data, error } = await supabase.rpc("staff_ryo_item_salvar", {
    p_item_id: parsed.data.itemId,
    p_dados: { ...d, valor: String(d.valor), quantidade: String(d.quantidade), usos: String(d.usos) },
    p_versao: parsed.data.versao,
  });
  if (error) {
    const r = { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar o item.") } as const;
    return error.message === "item_mudou" ? { ...r, campo: "versao" } : r;
  }
  recarregar(parsed.data.itemId);
  return { ok: true, data: data as { id: string; versao: string; criado: boolean } };
}

const situacaoSchema = z.object({ itemId: idItem, acao: z.enum(["retirar", "reativar", "excluir"]) }).strict();

export async function mudarSituacaoItemRyo(entrada: unknown): Promise<Resultado<null>> {
  const parsed = situacaoSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_ryo_item_situacao", { p_item_id: parsed.data.itemId, p_acao: parsed.data.acao });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível mudar a situação do item.") };
  recarregar(parsed.data.itemId);
  return { ok: true, data: null };
}

export async function proximoIdRyo(): Promise<Resultado<string>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { data, error } = await supabase.rpc("staff_ryo_proximo_id");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível sugerir o próximo ID.") };
  return { ok: true, data: String(data) };
}

// ---------------------------------------------------------------- Descrição longa, notas e técnicas
// Mesma forma de entrada das ações da loja de S Ryō, para os mesmos componentes servirem às duas.
const descricaoSchema = z.object({ itemId: idItem, texto: z.string().max(8000) }).strict();

export async function salvarDescricaoItemRyo(entrada: unknown): Promise<Resultado<null>> {
  const parsed = descricaoSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, campo: "texto", mensagem: "A descrição pode ter até 8000 caracteres." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_ryo_item_descricao", { p_item_id: parsed.data.itemId, p_texto: parsed.data.texto });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a descrição.") };
  recarregar(parsed.data.itemId);
  return { ok: true, data: null };
}

const corNota = z.enum(["verde", "azul", "roxo", "dourado", "vermelho", "cinza"]);
const notaSchema = z.object({
  itemId: idItem,
  id: idLinha.optional(),
  rotulo: z.string().trim().min(1).max(30),
  valor: z.string().trim().min(1).max(80),
  cor: corNota,
}).strict();

async function salvarNota(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const parsed = notaSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const d = parsed.data;
  const { data, error } = await supabase.rpc("staff_ryo_item_nota_salvar", {
    p_item_id: d.itemId, p_id: d.id ?? null, p_rotulo: d.rotulo, p_valor: d.valor, p_cor: d.cor,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a nota.") };
  recarregar(d.itemId);
  return { ok: true, data: { id: Number(data) } };
}

export async function adicionarNotaItemRyo(entrada: unknown) {
  return salvarNota(entrada);
}

export async function editarNotaItemRyo(entrada: unknown) {
  return salvarNota(entrada);
}

const removerSchema = z.object({ itemId: idItem, id: idLinha }).strict();

export async function removerNotaItemRyo(entrada: unknown): Promise<Resultado<null>> {
  const parsed = removerSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_ryo_item_nota_remover", { p_item_id: parsed.data.itemId, p_id: parsed.data.id });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível remover a nota.") };
  recarregar(parsed.data.itemId);
  return { ok: true, data: null };
}

const stat = z.object({ rotulo: z.string().trim().min(1).max(30), valor: z.string().trim().min(1).max(80) }).strict();
const tecnicaSchema = z.object({
  itemId: idItem,
  tecnicaId: idLinha.optional(),
  aba: z.string().trim().min(1).max(32),
  abaRotulo: z.string().trim().max(40).nullable().optional(),
  nome: z.string().trim().min(2).max(100),
  tipo: z.enum(["basico", "especial", "variante", "passiva", "combo", "ultimate"]),
  descricao: z.string().trim().min(1).max(4000),
  comando: z.string().trim().max(60).nullable().optional(),
  condicoes: z.string().trim().max(300).nullable().optional(),
  requisitos: z.array(z.string().trim().min(1).max(80)).max(8).optional(),
  detalhes: z.string().max(8000).nullable().optional(),
  // Sem upload no Supabase (REGRAS L3, R2 ainda inativo): mídia só por link https.
  midiaPath: z.null().optional(),
  midiaUrl: z.string().trim().regex(/^https:\/\/\S+$/).max(500).nullable().optional(),
  midiaTipo: z.enum(["imagem", "video"]).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12)
    .refine((t) => new Set(t.map((x) => x.toLowerCase())).size === t.length, "Tags repetidas."),
  stats: z.array(stat).max(6),
}).strict();

export async function salvarTecnicaItemRyo(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const parsed = tecnicaSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const d = parsed.data;
  const { data, error } = await supabase.rpc("staff_ryo_item_tecnica_salvar", {
    p_item_id: d.itemId,
    p_id: d.tecnicaId ?? null,
    p_dados: {
      aba: d.aba, aba_rotulo: d.abaRotulo ?? null, nome: d.nome, tipo: d.tipo, descricao: d.descricao,
      comando: d.comando ?? null, condicoes: d.condicoes ?? null, requisitos: d.requisitos ?? [],
      detalhes: d.detalhes?.trim() ? d.detalhes : null, midia_url: d.midiaUrl ?? null, midia_tipo: d.midiaTipo ?? null,
      tags: d.tags, stats: d.stats,
    },
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a técnica.") };
  recarregar(d.itemId);
  return { ok: true, data: { id: Number(data) } };
}

export async function removerTecnicaItemRyo(entrada: unknown): Promise<Resultado<null>> {
  const parsed = removerSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_ryo_item_tecnica_remover", { p_item_id: parsed.data.itemId, p_id: parsed.data.id });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir a técnica.") };
  recarregar(parsed.data.itemId);
  return { ok: true, data: null };
}

const ordemSchema = z.object({ itemId: idItem, ids: z.array(idLinha).min(1).max(200) }).strict();

export async function reordenarTecnicasItemRyo(entrada: unknown): Promise<Resultado<null>> {
  const parsed = ordemSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  // O componente manda a ordem da aba aberta; o banco exige a lista completa do item.
  const { data: atuais, error: errLer } = await supabase.from("ryo_item_tecnicas")
    .select("id, aba, ordem").eq("item_id", parsed.data.itemId).order("ordem").order("id").limit(200);
  if (errLer || !atuais) return { ok: false, mensagem: "Não foi possível ler as técnicas. Recarregue a página." };
  const movidas = new Set(parsed.data.ids);
  const aba = atuais.find((t) => movidas.has(Number(t.id)))?.aba;
  const daAba = atuais.filter((t) => t.aba === aba).map((t) => Number(t.id));
  if (!aba || daAba.length !== movidas.size || daAba.some((id) => !movidas.has(id))) {
    return { ok: false, mensagem: "As técnicas mudaram enquanto você reordenava. Recarregue a página." };
  }
  // Mantém as outras abas no lugar e troca só a sequência desta aba.
  const fila = [...parsed.data.ids];
  const completa = atuais.map((t) => (t.aba === aba ? fila.shift()! : Number(t.id)));
  const { error } = await supabase.rpc("staff_ryo_item_tecnicas_ordem", { p_item_id: parsed.data.itemId, p_ids: completa });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível reordenar.") };
  recarregar(parsed.data.itemId);
  return { ok: true, data: null };
}

// ---------------------------------------------------------------- Seções da vitrine (0074)
// Só mudam o site: o bot continua usando a categoria de cada item.
const secaoSchema = z.object({
  id: idLinha.nullable(),
  nome: z.string().trim().min(1).max(30),
  cor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  categorias: z.array(z.string().trim().min(1).max(50)).max(50),
  padrao: z.boolean(),
}).strict();

export async function salvarSecaoRyo(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const parsed = secaoSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const s = parsed.data;
  const { data, error } = await supabase.rpc("staff_ryo_secao_salvar", {
    p_id: s.id, p_nome: s.nome, p_cor: s.cor, p_categorias: s.categorias, p_padrao: s.padrao,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a seção.") };
  return { ok: true, data: { id: Number(data) } };
}

export async function removerSecaoRyo(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ id: idLinha }).strict().safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_ryo_secao_remover", { p_id: parsed.data.id });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível remover a seção.") };
  return { ok: true, data: null };
}

export async function ordenarSecoesRyo(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ ids: z.array(idLinha).min(1).max(20) }).strict().safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_ryo_secoes_ordem", { p_ids: parsed.data.ids });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível mudar a ordem.") };
  return { ok: true, data: null };
}

// ---------------------------------------------------------------- Imagem da moeda Ryō (0083)
/** null = imagem padrão. O endereço é conferido de novo no banco. */
export async function salvarImagemRyo(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({ url: z.string().trim().min(1).max(500).nullable() }).strict().safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_ryo_imagem_salvar", { p_url: parsed.data.url });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível trocar a imagem da moeda.") };
  await invalidarCachePublico(["catalogo"]);
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}
