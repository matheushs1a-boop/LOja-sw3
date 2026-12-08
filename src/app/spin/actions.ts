"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { comTimeout, lerOuCarregarCachePublico } from "@/lib/supabase/cache-publico";
import { createPublicSupabase, createServerSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import { lerEstadoSpin, type ClaSpin, type EstadoSpin, type OrigemSpin } from "@/lib/spin-clas";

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

export type DadosSpin =
  | { ok: true; clas: ClaSpin[]; estado: EstadoSpin }
  | { ok: false; mensagem: string };

/** Clãs ativos e spins do jogador para abrir a roleta (mesma roleta dos outros giros). */
export async function carregarSpinClasAction(): Promise<DadosSpin> {
  if (!supabaseConfigurado()) return { ok: false, mensagem: "O Spin de Clãs precisa do banco conectado." };
  const supabase = await createServerSupabase();
  const [{ dados: catalogo }, { valor: estadoRes }] = await Promise.all([
    lerOuCarregarCachePublico("spin-clas", async () => {
      const { valor } = await comTimeout(
        createPublicSupabase().from("spin_clas")
          .select("id, nome, cor, icone, peso, ativo").eq("ativo", true).order("id"),
        6500,
        null,
      );
      return {
        ok: Boolean(valor && !valor.error),
        dados: { clas: (valor?.data ?? []) as ClaSpin[], erro: valor?.error?.code, falhou: !valor || Boolean(valor.error) },
      };
    }),
    comTimeout(supabase.rpc("spin_cla_estado"), 6500, null),
  ]);
  if (catalogo.falhou || !estadoRes || estadoRes.error) {
    const naoAtivado = [catalogo.erro, estadoRes?.error?.code].some((c) => c === "42P01" || c === "PGRST202" || c === "PGRST205");
    if (estadoRes?.error?.code === "42501") return { ok: false, mensagem: "Entre com o Discord para girar." };
    return { ok: false, mensagem: naoAtivado ? "O Spin de Clãs ainda está sendo preparado pela staff." : "Não foi possível carregar o Spin de Clãs. Tente de novo." };
  }
  return { ok: true, clas: catalogo.clas, estado: lerEstadoSpin(estadoRes.data) };
}
