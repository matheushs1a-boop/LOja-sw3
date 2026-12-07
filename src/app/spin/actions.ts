"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import type { OrigemSpin } from "@/lib/spin-clas";

export type RespostaSpin =
  | { ok: true; cla: { id: number; nome: string; cor: string; icone: string }; origem: OrigemSpin }
  | { ok: false; mensagem: string };

export async function girarClaAction(chave: unknown): Promise<RespostaSpin> {
  if (!z.string().uuid().safeParse(chave).success) return { ok: false, mensagem: "Spin inválido." };
  if (!supabaseConfigurado()) return { ok: false, mensagem: "O Spin de Clãs precisa do banco conectado." };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("girar_cla", { p_chave: chave });
  if (error) {
    if (error.code === "PGRST202") {
      return { ok: false, mensagem: "O Spin de Clãs ainda não foi ativado no banco. Nada foi gasto." };
    }
    console.error("girar_cla falhou", { code: error.code, message: error.message });
    if (error.code === "42501") return { ok: false, mensagem: "Sua sessão expirou. Entre de novo com o Discord. Nada foi gasto." };
    if (error.code === "P0001" && error.details) return { ok: false, mensagem: error.details };
    return { ok: false, mensagem: "Não foi possível confirmar o spin. Tente de novo; nada foi gasto." };
  }
  const r = (data ?? {}) as Record<string, unknown>;
  if (typeof r.nome !== "string") return { ok: false, mensagem: "Resposta inesperada do servidor." };
  revalidatePath("/perfil");
  revalidatePath("/spin");
  return {
    ok: true,
    cla: { id: Number(r.id), nome: r.nome, cor: String(r.cor ?? "#c62f2f"), icone: String(r.icone ?? "") },
    origem: (["gratis", "extra", "tubo"].includes(String(r.origem)) ? r.origem : "gratis") as OrigemSpin,
  };
}
