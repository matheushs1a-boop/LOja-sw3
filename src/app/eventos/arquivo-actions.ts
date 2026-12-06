"use server";

import { z } from "zod";
import { fichaArquivo, idArquivo, type PersonagemArkham } from "@/lib/arquivo-shinobi";
import { createServerSupabase } from "@/lib/supabase/server";
import { getModeradorContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";

const alteracao = z.object({ id: idArquivo, ficha: fichaArquivo.nullable() })
  .strict().refine(({ id, ficha }) => !ficha || ficha.id === id);

export async function listarArquivoShinobi(): Promise<Resultado<{ id: string; ficha: PersonagemArkham | null }[]>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("arquivo_shinobi").select("id, ficha").order("id");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível carregar o Arquivo Shinobi.") };
  const linhas = (data ?? []).flatMap((linha) => {
    const parsed = alteracao.safeParse(linha);
    return parsed.success ? [parsed.data] : [];
  });
  return { ok: true, data: linhas };
}

export async function salvarArquivoShinobi(entrada: unknown): Promise<Resultado<null>> {
  const parsed = alteracao.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira os dados e o tamanho dos campos do dossiê." };
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };
  const { error } = await supabase.from("arquivo_shinobi").upsert(parsed.data);
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar o dossiê.") };
  return { ok: true, data: null };
}
