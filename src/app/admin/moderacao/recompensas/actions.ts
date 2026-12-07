"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { extrasParaBanco } from "@/lib/recompensas";
import { recompensaSchema } from "@/lib/recompensas-schema";

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const RARIDADE = z.enum(["comum", "raro", "epico", "lendario"]);

function erroRpc(error: { code?: string; details?: string | null; message?: string }, padrao: string) {
  if (error.code === "P0001" && error.details) return error.details;
  if (["42P01", "PGRST202", "PGRST205", "42883"].includes(error.code ?? "")) {
    return "As tabelas de lootbox ainda não existem: rode a migration 0047 no Supabase.";
  }
  return mensagemDoErro(error, padrao);
}

function atualizar() {
  revalidatePath("/admin/moderacao/recompensas");
  revalidatePath("/perfil");
}

const premioSchema = z
  .object({
    tipo: z.enum(["sryo", "stoken", "xp", "item", "rp"]),
    itemId: z.number().int().positive().safe().nullable(),
    nome: z.string().trim().max(60),
    qtdMin: z.number().int().min(1).max(1_000_000),
    qtdMax: z.number().int().min(1).max(1_000_000),
    raridade: RARIDADE,
    peso: z.number().positive().max(1_000_000),
  })
  .strict()
  .refine((p) => p.qtdMax >= p.qtdMin, { message: "Quantidade máxima menor que a mínima." })
  .refine((p) => p.tipo !== "item" || p.itemId, { message: "Escolha o item." })
  .refine((p) => p.tipo !== "rp" || p.nome.length >= 2, { message: "Dê um nome ao prêmio de RP." });

const lootboxSchema = z
  .object({
    id: z.number().int().positive().safe().nullable(),
    nome: z.string().trim().min(2).max(40),
    descricao: z.string().trim().max(300),
    cor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    raridade: RARIDADE,
    esferas: z.number().int().min(1).max(8),
    limitePorJogador: z.number().int().min(1).max(9999).nullable(),
    limiteGlobal: z.number().int().min(1).max(100_000).nullable(),
    ativa: z.boolean(),
    validaAte: z.string().datetime({ offset: true }).nullable(),
    premios: z.array(premioSchema).min(1).max(40),
  })
  .strict();

export async function salvarLootboxAction(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const p = lootboxSchema.safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: p.error.issues[0]?.message ?? "Confira os dados da lootbox." };
  const d = p.data;
  const { data, error } = await supabase.rpc("staff_lootbox_salvar", {
    p_id: d.id,
    p_dados: {
      nome: d.nome,
      descricao: d.descricao,
      cor: d.cor,
      raridade: d.raridade,
      esferas: d.esferas,
      limite_por_jogador: d.limitePorJogador ?? "",
      limite_global: d.limiteGlobal ?? "",
      ativa: d.ativa,
      valida_ate: d.validaAte ?? "",
    },
    p_premios: d.premios.map((x) => ({
      tipo: x.tipo,
      item_id: x.tipo === "item" ? x.itemId : null,
      nome: x.nome || null,
      qtd_min: x.qtdMin,
      qtd_max: x.qtdMax,
      raridade: x.raridade,
      peso: x.peso,
    })),
  });
  if (error) return { ok: false, mensagem: erroRpc(error, "Não foi possível salvar a lootbox.") };
  atualizar();
  return { ok: true, data: { id: Number(data) } };
}

const ativarSchema = z
  .object({
    id: z.number().int().positive().safe(),
    ativa: z.boolean(),
  })
  .strict();

export async function alternarAtivaLootboxAction(entrada: unknown): Promise<Resultado<{ ativa: boolean }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const p = ativarSchema.safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: "Dados inválidos." };
  const { data, error } = await supabase.rpc("staff_lootbox_ativar", {
    p_id: p.data.id,
    p_ativa: p.data.ativa,
  });
  if (error) {
    if (["42883", "PGRST202"].includes(error.code ?? "")) {
      return { ok: false, mensagem: "Rode a migration 0049 no Supabase para ativar em 1 clique." };
    }
    return { ok: false, mensagem: erroRpc(error, "Não foi possível alterar o status da lootbox.") };
  }
  atualizar();
  return { ok: true, data: { ativa: Boolean(data) } };
}

const entregaSchema = z
  .object({
    jogadores: z.array(z.string().uuid()).min(1).max(300),
    lista: z.array(recompensaSchema).min(1).max(10),
    motivo: z.string().trim().min(3).max(200),
    lote: z.string().uuid(),
  })
  .strict();

export interface ResumoEntrega {
  entregues: number;
  repetidos: number;
  erros: { jogadorId: string; mensagem: string }[];
  pendentes: number;
}

export async function entregarRecompensasAction(entrada: unknown): Promise<Resultado<ResumoEntrega>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const p = entregaSchema.safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: p.error.issues[0]?.message ?? "Confira a entrega." };
  const { data, error } = await supabase.rpc("staff_entregar_recompensas", {
    p_jogadores: [...new Set(p.data.jogadores)],
    p_lista: extrasParaBanco(p.data.lista),
    p_motivo: p.data.motivo,
    p_lote: p.data.lote,
  });
  if (error) return { ok: false, mensagem: erroRpc(error, "Não foi possível entregar.") };
  const r = (data ?? {}) as Record<string, unknown>;
  atualizar();
  return {
    ok: true,
    data: {
      entregues: Number(r.entregues) || 0,
      repetidos: Number(r.repetidos) || 0,
      erros: (Array.isArray(r.erros) ? r.erros : []).map((e) => ({
        jogadorId: String((e as Record<string, unknown>).jogador_id ?? ""),
        mensagem: String((e as Record<string, unknown>).mensagem ?? "erro"),
      })),
      pendentes: Array.isArray(r.pendentes) ? r.pendentes.length : 0,
    },
  };
}
