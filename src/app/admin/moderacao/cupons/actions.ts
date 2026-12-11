"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { extrasParaBanco, normalizarExtras } from "@/lib/recompensas";
import { recompensaSchema } from "@/lib/recompensas-schema";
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
    // 0 = cupom só de prêmio (0047); com desconto continua de 1 a 90%.
    descontoPct: z.number().int().min(0).max(90),
    inicioIso: z.string().datetime({ offset: true }).nullable(),
    fimIso: z.string().datetime({ offset: true }).nullable(),
    usosMax: z.number().int().min(1).max(999_999).nullable(),
    usosPorJogador: z.number().int().min(1).max(999_999),
    ativo: z.boolean(),
    premios: z.array(recompensaSchema).max(10).optional(),
  })
  .strict()
  .refine((c) => c.descontoPct > 0 || (c.premios?.length ?? 0) > 0, {
    message: "Dê um desconto (1–90%) ou ao menos um prêmio.",
    path: ["descontoPct"],
  })
  .refine(
    (c) => !c.inicioIso || !c.fimIso || Date.parse(c.fimIso) > Date.parse(c.inicioIso),
    { message: "A data final precisa ser depois da inicial.", path: ["fimIso"] },
  );

function colunaCupomAusente(error: { code?: string } | null) {
  return error?.code === "42703" || error?.code === "PGRST204";
}

export async function listarCuponsStaff(): Promise<Resultado<CupomAdmin[]>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;

  const colunas = "id, codigo, desconto_pct, inicio, fim, usos_max, usos, usos_por_jogador, ativo, created_at";
  const consultar = (cols: string, filtrarArquivados = true) => {
    const consulta = supabase.from("cupons").select(cols);
    if (filtrarArquivados) consulta.is("arquivado_em", null);
    return consulta.order("ativo", { ascending: false }).order("created_at", { ascending: false });
  };
  let { data, error } = await consultar(`${colunas}, premios`);
  // Compatibilidade com o banco durante a publicação das migrations.
  if (colunaCupomAusente(error)) ({ data, error } = await consultar(`${colunas}, premios`, false));
  if (colunaCupomAusente(error)) ({ data, error } = await consultar(colunas, false));

  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível carregar os cupons.") };

  const resgates = new Map<number, number>();
  const totais = await supabase.rpc("cupons_total_resgates");
  if (totais.error?.code === "PGRST202" || totais.error?.code === "42883") {
    const legado = await supabase.from("cupom_resgates").select("cupom_id").not("cupom_id", "is", null).limit(20000);
    if (legado.error) return { ok: false, mensagem: mensagemDoErro(legado.error, "Não foi possível contar os resgates.") };
    for (const x of legado.data ?? []) resgates.set(Number(x.cupom_id), (resgates.get(Number(x.cupom_id)) ?? 0) + 1);
  } else if (totais.error) {
    return { ok: false, mensagem: mensagemDoErro(totais.error, "Não foi possível contar os resgates.") };
  } else {
    for (const x of totais.data ?? []) resgates.set(Number(x.cupom_id), Number(x.total));
  }

  return {
    ok: true,
    data: ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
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
      premios: normalizarExtras(row.premios),
      resgates: resgates.get(Number(row.id)) ?? 0,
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
    ...(d.premios !== undefined ? { premios: extrasParaBanco(d.premios) } : {}),
  };
  // Sem a migration 0047 a coluna premios não existe: cupom só de desconto salva sem ela.
  const semColunaPremios = (e: { code?: string } | null) =>
    Boolean(e && (e.code === "42703" || e.code === "PGRST204") && !d.premios?.length);
  const { premios: _premios, ...camposSemPremios } = campos as typeof campos & { premios?: unknown };
  void _premios;

  if (d.id) {
    let { data: alterados, error } = await supabase.from("cupons").update(campos).eq("id", d.id).is("arquivado_em", null).select("id");
    if (colunaCupomAusente(error) && error?.message?.includes("arquivado_em")) {
      ({ data: alterados, error } = await supabase.from("cupons").update(campos).eq("id", d.id).select("id"));
    }
    if (semColunaPremios(error)) ({ data: alterados, error } = await supabase.from("cupons").update(camposSemPremios).eq("id", d.id).select("id"));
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
    revalidatePath("/admin/moderacao/cupons");
    revalidatePath("/loja");
    return { ok: true, data: { id: d.id } };
  }

  let { data, error } = await supabase.from("cupons").insert(campos).select("id").single();
  if (semColunaPremios(error)) ({ data, error } = await supabase.from("cupons").insert(camposSemPremios).select("id").single());
  if (error || !data) {
    return {
      ok: false,
      mensagem:
        error?.code === "23505"
          ? "Já existe um cupom com esse código."
          : mensagemDoErro(error ?? {}, "Não foi possível criar o cupom."),
    };
  }
  revalidatePath("/admin/moderacao/cupons");
  revalidatePath("/loja");
  return { ok: true, data: { id: Number(data.id) } };
}

export async function alternarCupomStaff(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = z.object({ id: idSchema, ativo: z.boolean() }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Cupom inválido." };

  const atualizar = (filtrarArquivados: boolean) => {
    const consulta = supabase.from("cupons").update({ ativo: parsed.data.ativo }).eq("id", parsed.data.id);
    if (filtrarArquivados) consulta.is("arquivado_em", null);
    return consulta.select("id");
  };
  let { data, error } = await atualizar(true);
  if (colunaCupomAusente(error)) ({ data, error } = await atualizar(false));
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível alterar o cupom.") };
  if ((data ?? []).length === 0) {
    return { ok: false, mensagem: "Cupom não encontrado (pode ter sido excluído). Recarregue a página." };
  }
  revalidatePath("/admin/moderacao/cupons");
  revalidatePath("/loja");
  return { ok: true, data: null };
}

export async function excluirCupomStaff(id: unknown): Promise<Resultado<{ excluido: boolean; arquivado: boolean }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, mensagem: "Cupom inválido." };

  const { data, error } = await supabase.rpc("staff_excluir_cupom", { p_id: parsed.data });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir o cupom.") };

  let arquivado = false;
  if (data !== true) {
    const { data: cupom, error: erroLeitura } = await supabase
      .from("cupons").select("arquivado_em").eq("id", parsed.data).maybeSingle();
    if (erroLeitura && !colunaCupomAusente(erroLeitura)) {
      return { ok: false, mensagem: mensagemDoErro(erroLeitura, "Não foi possível confirmar a exclusão do cupom.") };
    }
    arquivado = Boolean(cupom?.arquivado_em);
  }

  revalidatePath("/admin/moderacao/cupons");
  revalidatePath("/loja");
  return { ok: true, data: { excluido: data === true, arquivado } };
}
