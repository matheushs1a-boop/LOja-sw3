"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { GIROS, type TipoGiro } from "@/lib/giros";
import { createServerSupabase, supabaseConfigurado } from "@/lib/supabase/server";

export async function girarAction(tipo: TipoGiro, chave: string) {
  if (!Object.hasOwn(GIROS, tipo)) {
    return { erro: "Giro inválido." };
  }
  if (!z.string().uuid().safeParse(chave).success) {
    return { erro: "Chave de giro inválida.", chaveRecusada: true as const };
  }
  if (!supabaseConfigurado()) return { erro: "Giros disponíveis com o Supabase conectado." };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("executar_giro", { p_tipo: tipo, p_chave: chave });
  if (error) {
    if (error.code === "PGRST202") {
      return { erro: "O sorteio ainda não foi ativado no Supabase. Nenhum item foi consumido." };
    }
    // O banco detecta o conflito antes de descontar o inventário.
    if (error.code === "P0001" && error.message === "giro_invalido"
      && error.details === "A chave já pertence a outro giro.") {
      return { erro: error.details, chaveRecusada: true as const };
    }
    // Registra o motivo real no log do servidor (Cloudflare) para a staff conseguir investigar.
    console.error("executar_giro falhou", { tipo, code: error.code, message: error.message, details: error.details });
    if (error.code === "P0001") return { erro: error.details || "Não foi possível girar." };
    if (error.code === "42501") return { erro: "Sua sessão expirou. Saia e entre de novo com o Discord para girar. Nenhum item foi gasto." };
    return { erro: `Não foi possível confirmar o giro (${error.code ?? "erro"}). Tente novamente; nenhum item foi gasto.` };
  }
  revalidatePath("/perfil");
  revalidatePath("/admin/notas");
  return { codigo: String(data) };
}
