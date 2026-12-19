"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getModeradorContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { rpcUnica } from "@/lib/supabase/operacao-unica";

// Recompensas dadas pela ficha pública do jogador (/ninja/[id]) no Modo Staff.
// Liberado para DONO, ADM e o cargo staff (MOD). As RPCs conferem o cargo de novo
// (public.is_moderador(), migration 0032), auditam e aplicam o teto diário de Ryō.

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados da recompensa." } as const;

const moeda = z.object({
  chave: z.string().uuid().optional(),
  jogadorId: z.string().uuid(),
  valor: z.number().int().safe().min(-10_000_000).max(10_000_000).refine((v) => v !== 0),
  moeda: z.enum(["sryo", "s_token"]),
  motivo: z.string().trim().min(3).max(200),
}).strict();

const item = z.object({
  chave: z.string().uuid().optional(),
  jogadorId: z.string().uuid(),
  itemId: z.number().int().positive().safe(),
  quantidade: z.number().int().min(-999).max(999).refine((v) => v !== 0),
  motivo: z.string().trim().min(3).max(200),
}).strict();

function concluir<T>(jogadorId: string, data: T): Resultado<T> {
  revalidatePath(`/ninja/${jogadorId}`);
  revalidatePath("/perfil");
  return { ok: true, data };
}

/** Dá (valor > 0) ou tira (valor < 0) S Ryō ou S Token. Retorna o novo saldo. */
export async function recompensarMoedaAction(entrada: unknown): Promise<Resultado<{ saldo: number }>> {
  const parsed = moeda.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;

  const d = parsed.data;
  const { data, error } = await rpcUnica(supabase, parsed.data.chave, "ajustar_ryo", {
    p_jogador: d.jogadorId,
    p_valor: d.valor,
    p_motivo: d.motivo,
    p_moeda: d.moeda,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar o saldo.") };
  return concluir(d.jogadorId, { saldo: Number(data) });
}

const xp = z.object({
  chave: z.string().uuid().optional(),
  jogadorId: z.string().uuid(),
  valor: z.number().int().min(-2_000_000).max(2_000_000).refine((v) => v !== 0),
  motivo: z.string().trim().min(3).max(200),
}).strict();

/** Dá (valor > 0) ou tira (valor < 0) XP no bot; o nível acompanha (RPC staff_ajustar_xp, migration 0033). */
export async function recompensarXpAction(
  entrada: unknown,
): Promise<Resultado<{ xp: number; nivel: number; nivelAntes: number; mudouFaixa: boolean }>> {
  const parsed = xp.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;

  const d = parsed.data;
  const { data, error } = await rpcUnica(supabase, parsed.data.chave, "staff_ajustar_xp", {
    p_jogador: d.jogadorId,
    p_modo: d.valor > 0 ? "adicionar" : "remover",
    p_valor: Math.abs(d.valor),
    p_motivo: d.motivo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar o XP.") };
  const r = data as { xp: number; nivel: number; nivel_antes: number; mudou_faixa: boolean };
  return concluir(d.jogadorId, {
    xp: Number(r.xp),
    nivel: Number(r.nivel),
    nivelAntes: Number(r.nivel_antes),
    mudouFaixa: Boolean(r.mudou_faixa),
  });
}

/** Entrega (quantidade > 0) ou retira itens do inventário. Retorna a quantidade nova. */
export async function recompensarItemAction(entrada: unknown): Promise<Resultado<{ quantidade: number }>> {
  const parsed = item.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;

  const d = parsed.data;
  const { data, error } = await rpcUnica(supabase, parsed.data.chave, "inventario_ajustar", {
    p_jogador: d.jogadorId,
    p_item: d.itemId,
    p_delta: d.quantidade,
    p_motivo: d.motivo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar o inventário.") };
  return concluir(d.jogadorId, { quantidade: Number(data) });
}
