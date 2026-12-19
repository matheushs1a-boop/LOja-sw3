"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { rpcComChave } from "@/lib/supabase/operacao-unica";
import { getStaffContext } from "@/lib/supabase/staff";

const base = {
  registro: z.string().regex(/^[1-9]\d{0,15}$/),
  motivo: z.string().trim().min(3).max(200),
  chave: z.string().uuid(),
};
const retrocesso = z.object({ ...base, campos: z.array(z.string().regex(/^[a-z_]{1,40}$/)).min(1).max(30).nullable() }).strict();
const estorno = z.object({ ...base, quantidade: z.number().int().min(1).max(99) }).strict();

const negado = { ok: false, mensagem: "Só admin e dono podem fazer isso." } as const;
const invalido = { ok: false, mensagem: "Confira o motivo (de 3 a 200 letras) e tente de novo." } as const;

async function atualizarPaginas(tabela?: string) {
  await invalidarCachePublico(tabela === "garganta_itens" ? ["catalogo", "garganta"] : ["catalogo", "sitemap"]);
  revalidatePath("/loja", "layout");
  revalidatePath("/admin", "layout");
}

/** Desfaz um registro. O banco confere o cargo, o motivo, a lista fechada e se o dado mudou depois. */
export async function retrocederRegistro(entrada: unknown): Promise<Resultado<null>> {
  const p = retrocesso.safeParse(entrada);
  if (!p.success) return invalido;
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { data, error } = await rpcComChave(supabase, p.data.chave, "auditoria_retroceder", {
    p_registro: Number(p.data.registro), p_campos: p.data.campos, p_motivo: p.data.motivo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível retroceder. Nada foi alterado.") };
  await atualizarPaginas((data as { tabela?: string } | null)?.tabela);
  return { ok: true, data: null };
}

/** Estorna as unidades que o player ainda tem. O valor é calculado no banco. */
export async function estornarCompra(entrada: unknown): Promise<Resultado<null>> {
  const p = estorno.safeParse(entrada);
  if (!p.success) return invalido;
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { error } = await rpcComChave(supabase, p.data.chave, "auditoria_estornar", {
    p_registro: Number(p.data.registro), p_quantidade: p.data.quantidade, p_motivo: p.data.motivo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível estornar. Nada foi alterado.") };
  await atualizarPaginas();
  return { ok: true, data: null };
}
