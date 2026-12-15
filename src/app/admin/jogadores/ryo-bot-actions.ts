"use server";

import { z } from "zod";
import { getModeradorContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

// Moeda Ryō do bot (player_vars.vars->>'ryo'). NÃO é S Ryō nem S Token: estas ações
// só chamam staff_ajustar_ryo (0071), que confere o cargo de novo no banco.
const negado = { ok: false, mensagem: "Área restrita à staff." } as const;

const pedido = z.object({
  jogadores: z.array(z.string().uuid()).min(1).max(50),
  valor: z.number().int().safe().refine((v) => v !== 0 && Math.abs(v) <= 10_000_000),
  motivo: z.string().trim().min(3).max(200),
  lote: z.string().uuid(),
}).strict();

export interface ResultadoAjusteRyoBot {
  lote: string;
  jogadores: number;
  total: number;
  idempotente?: boolean;
  resultados: { jogador_id: string; nome: string; antes: number; depois: number }[];
}

export async function ajustarRyoBot(entrada: unknown): Promise<Resultado<ResultadoAjusteRyoBot>> {
  const parsed = pedido.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira os players, o valor e o motivo." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;

  const { data, error } = await supabase.rpc("staff_ajustar_ryo", {
    p_jogadores: parsed.data.jogadores,
    p_valor: parsed.data.valor,
    p_motivo: parsed.data.motivo,
    p_lote: parsed.data.lote,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar o Ryō.") };
  const r = data as ResultadoAjusteRyoBot;
  return {
    ok: true,
    data: {
      ...r,
      total: Number(r.total),
      resultados: (r.resultados ?? []).map((x) => ({ ...x, antes: Number(x.antes), depois: Number(x.depois) })),
    },
  };
}

export interface LinhaAjusteRyoBot {
  id: number;
  quando: string;
  valor: number;
  antes: number;
  depois: number;
  motivo: string;
  jogador: string;
  autor: string;
}

/** Últimos ajustes de Ryō (30 linhas, só as colunas usadas). Carregado só quando a staff abre o histórico. */
export async function listarAjustesRyoBot(): Promise<Resultado<LinhaAjusteRyoBot[]>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return negado;
  const { data, error } = await supabase
    .from("ryo_ajustes")
    .select("id, created_at, valor, saldo_antes, saldo_depois, motivo, jogador:profiles!ryo_ajustes_jogador_id_fkey(nome_ninja), autor:profiles!ryo_ajustes_autor_id_fkey(nome_ninja)")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ler o histórico de Ryō.") };
  const nome = (v: unknown) => {
    const x = Array.isArray(v) ? v[0] : v;
    return String((x as { nome_ninja?: string } | null)?.nome_ninja ?? "—");
  };
  return {
    ok: true,
    data: (data ?? []).map((l) => ({
      id: Number(l.id),
      quando: String(l.created_at),
      valor: Number(l.valor),
      antes: Number(l.saldo_antes),
      depois: Number(l.saldo_depois),
      motivo: String(l.motivo),
      jogador: nome(l.jogador),
      autor: nome(l.autor),
    })),
  };
}
