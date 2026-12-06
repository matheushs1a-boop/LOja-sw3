"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { GIROS, type TipoGiro } from "@/lib/giros";
import { createServerSupabase, supabaseConfigurado } from "@/lib/supabase/server";

export async function girarAction(tipo: TipoGiro, chave: string) {
  if (!Object.hasOwn(GIROS, tipo) || !z.string().uuid().safeParse(chave).success) {
    return { erro: "Giro inválido." };
  }
  if (!supabaseConfigurado()) return { erro: "Giros disponíveis com o Supabase conectado." };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("executar_giro", { p_tipo: tipo, p_chave: chave });
  if (error) {
    if (error.code === "PGRST202") {
      return { erro: "O sorteio ainda não foi ativado no Supabase. Nenhum item foi consumido." };
    }
    return { erro: error.code === "P0001" ? error.details || "Não foi possível girar." : "Não foi possível confirmar o giro. Tente novamente." };
  }
  revalidatePath("/perfil");
  revalidatePath("/admin/notas");
  return { codigo: String(data) };
}
