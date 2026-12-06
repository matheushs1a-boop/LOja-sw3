"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

const schemaCadastro = z.object({ nome: z.string().trim().min(2).max(40) }).strict();

/** Primeiro acesso: o jogador confirma o nome do ninja (RPC completar_cadastro, migration 0018). */
export async function completarCadastroAction(entrada: unknown): Promise<Resultado<null>> {
  const parsed = schemaCadastro.safeParse(entrada);
  if (!parsed.success) {
    return { ok: false, campo: "nome", mensagem: "O nome do ninja precisa ter de 2 a 40 caracteres." };
  }

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, mensagem: "Entre com o Discord para fazer o cadastro." };

  const { error } = await supabase.rpc("completar_cadastro", { p_nome: parsed.data.nome });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      return { ok: false, mensagem: "O cadastro ainda não foi instalado no banco. Avise a staff (migration 0018)." };
    }
    return { ok: false, campo: "nome", mensagem: mensagemDoErro(error, "Não foi possível salvar o cadastro.") };
  }

  revalidatePath("/", "layout");
  return { ok: true, data: null };
}
