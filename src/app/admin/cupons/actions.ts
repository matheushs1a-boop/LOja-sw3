"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import type { CupomAdmin } from "@/types";

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;

const idSchema = z.number().int().positive().safe();

const cupomSchema = z
  .object({
    id: idSchema.optional(),
    codigo: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => /^[A-Z0-9_-]{3,24}$/.test(v), "Use de 3 a 24 letras, números, _ ou -."),
    descontoPct: z.number().int().min(1).max(90),
    inicioIso: z.string().datetime({ offset: true }).nullable(),
    fimIso: z.string().datetime({ offset: true }).nullable(),
    usosMax: z.number().int().min(1).max(999_999).nullable(),
    usosPorJogador: z.number().int().min(1).max(999_999),
    ativo: z.boolean(),
  })
  .strict()
  .refine(
    (c) => !c.inicioIso || !c.fimIso || Date.parse(c.fimIso) > Date.parse(c.inicioIso),
    { message: "A data final precisa ser depois da inicial.", path: ["fimIso"] },
  );

export async function listarCuponsStaff(): Promise<Resultado<CupomAdmin[]>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;

  const { data, error } = await supabase
    .from("cupons")
    .select("id, codigo, desconto_pct, inicio, fim, usos_max, usos, usos_por_jogador, ativo, created_at")
    .order("ativo", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível carregar os cupons.") };

  return {
    ok: true,
    data: (data ?? []).map((row) => ({
      id: Number(row.id),
      codigo: String(row.codigo),
      descontoPct: Number(row.desconto_pct),
      inicioIso: row.inicio ? String(row.inicio) : null,
      fimIso: row.fim ? String(row.fim) : null,
      usosMax: row.usos_max === null || row.usos_max === undefined ? null : Number(row.usos_max),
      usos: Number(row.usos ?? 0),
      usosPorJogador: Number(row.usos_por_jogador ?? 1),
      ativo: Boolean(row.ativo),
      criadoEm: String(row.created_at),
    })),
  };
}

export async function salvarCupomStaff(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;

  const parsed = cupomSchema.safeParse(entrada);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Confira os dados do cupom.";
    return { ok: false, mensagem: msg };
  }

  const d = parsed.data;
  const campos = {
    codigo: d.codigo,
    desconto_pct: d.descontoPct,
    inicio: d.inicioIso,
    fim: d.fimIso,
    usos_max: d.usosMax,
    usos_por_jogador: d.usosPorJogador,
    ativo: d.ativo,
  };

  if (d.id) {
    const { data: alterados, error } = await supabase.from("cupons").update(campos).eq("id", d.id).select("id");
    if (!error && (alterados ?? []).length === 0) {
      return { ok: false, mensagem: "Cupom não encontrado (pode ter sido excluído). Recarregue a página." };
    }
    if (error) {
      return {
        ok: false,
        mensagem:
          error.code === "23505"
            ? "Já existe um cupom com esse código."
            : mensagemDoErro(error, "Não foi possível atualizar o cupom."),
      };
    }
    revalidatePath("/admin/cupons");
    revalidatePath("/loja");
    return { ok: true, data: { id: d.id } };
  }

  const { data, error } = await supabase.from("cupons").insert(campos).select("id").single();
  if (error || !data) {
    return {
      ok: false,
      mensagem:
        error?.code === "23505"
          ? "Já existe um cupom com esse código."
          : mensagemDoErro(error ?? {}, "Não foi possível criar o cupom."),
    };
  }
  revalidatePath("/admin/cupons");
  revalidatePath("/loja");
  return { ok: true, data: { id: Number(data.id) } };
}

export async function alternarCupomStaff(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = z.object({ id: idSchema, ativo: z.boolean() }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Cupom inválido." };

  const { data, error } = await supabase
    .from("cupons")
    .update({ ativo: parsed.data.ativo })
    .eq("id", parsed.data.id)
    .select("id");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível alterar o cupom.") };
  if ((data ?? []).length === 0) {
    return { ok: false, mensagem: "Cupom não encontrado (pode ter sido excluído). Recarregue a página." };
  }
  revalidatePath("/admin/cupons");
  revalidatePath("/loja");
  return { ok: true, data: null };
}

export async function excluirCupomStaff(id: unknown): Promise<Resultado<{ excluido: boolean }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, mensagem: "Cupom inválido." };

  const { data, error } = await supabase.rpc("staff_excluir_cupom", { p_id: parsed.data });
  if (error?.code === "42883" || error?.code === "PGRST202") {
    const del = await supabase.from("cupons").delete().eq("id", parsed.data);
    if (del.error) {
      if (del.error.code === "23503") {
        const desat = await supabase.from("cupons").update({ ativo: false }).eq("id", parsed.data);
        if (desat.error) {
          return {
            ok: false,
            mensagem: mensagemDoErro(desat.error, "O cupom tem compras registradas e não foi possível desativá-lo."),
          };
        }
        revalidatePath("/admin/cupons");
        revalidatePath("/loja");
        return { ok: true, data: { excluido: false } };
      }
      return { ok: false, mensagem: mensagemDoErro(del.error, "Não foi possível excluir o cupom.") };
    }
    revalidatePath("/admin/cupons");
    revalidatePath("/loja");
    return { ok: true, data: { excluido: true } };
  }
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir o cupom.") };

  revalidatePath("/admin/cupons");
  revalidatePath("/loja");
  return { ok: true, data: { excluido: Boolean(data) } };
}
