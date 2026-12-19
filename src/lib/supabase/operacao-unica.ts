import type { SupabaseClient } from "@supabase/supabase-js";

type Operacao = "ajustar_ryo" | "staff_ajustar_xp" | "inventario_ajustar" | "garganta_comprar";

/** Chama a RPC pela chave única (migration 0078) ou direto, quando não há chave. */
export function rpcUnica(supabase: SupabaseClient, chave: string | undefined, operacao: Operacao, args: Record<string, unknown>) {
  return chave
    ? supabase.rpc("operacao_unica", { p_chave: chave, p_operacao: operacao, p_args: args })
    : supabase.rpc(operacao, args);
}
