"use server";

import { getSupabaseSession } from "@/lib/supabase/server";
import type { Resultado } from "@/lib/supabase/erros";

// Histórico da moeda Ryō do bot (não é o extrato de S Ryō/S Token). A RLS só devolve as
// linhas do próprio player. Carregado só quando ele abre, com limite de 20 por fonte.
export interface MovimentoRyoBot {
  id: string;
  quando: string;
  descricao: string;
  valor: number;
}

export async function meuHistoricoRyoBot(): Promise<Resultado<MovimentoRyoBot[]>> {
  const { supabase, user } = await getSupabaseSession();
  if (!user) return { ok: false, mensagem: "Entre com o Discord para ver seu histórico." };
  const [compras, ajustes] = await Promise.all([
    supabase.from("compras_ryo").select("id, item_nome, quantidade, total, leth_codigo, created_at")
      .eq("jogador_id", user.id).order("created_at", { ascending: false }).limit(20),
    supabase.from("ryo_ajustes").select("id, valor, motivo, created_at")
      .eq("jogador_id", user.id).order("created_at", { ascending: false }).limit(20),
  ]);
  if (compras.error && ajustes.error) return { ok: false, mensagem: "Não foi possível ler seu histórico de Ryō." };
  const lista: MovimentoRyoBot[] = [
    ...(compras.data ?? []).map((c) => ({
      id: `c${c.id}`,
      quando: String(c.created_at),
      descricao: `Compra: ${c.quantidade} × ${c.item_nome} (código ${c.leth_codigo})`,
      valor: -Number(c.total),
    })),
    ...(ajustes.data ?? []).map((a) => ({
      id: `a${a.id}`,
      quando: String(a.created_at),
      descricao: `Staff: ${a.motivo}`,
      valor: Number(a.valor),
    })),
  ];
  lista.sort((x, y) => y.quando.localeCompare(x.quando));
  return { ok: true, data: lista.slice(0, 30) };
}
