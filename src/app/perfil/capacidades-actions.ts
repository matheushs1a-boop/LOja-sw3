"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { carregarCartaoPlayer } from "@/lib/discord/roles/cartao";
import { carregarCatalogoCargos, carregarRegrasDesbloqueio, obterRotuloRecurso } from "@/lib/discord/roles/catalog";
import { limparNomeCargo } from "@/lib/discord/roles/nomes";
import { cargoEditavelNaLoja, type AjusteCapacidade } from "@/lib/discord/roles/permissions";
import { getStaffContext } from "@/lib/supabase/staff";

const alvoJogador = z.string().uuid();
const schema = z.object({
  jogadorId: alvoJogador,
  tipo: z.enum(["cargo", "ficha", "titulo", "kekkei"]),
  alvo: z.string().trim().min(1).max(120),
  ativo: z.boolean().nullable(),
}).strict();
const negado = { ok: false, mensagem: "Apenas ADM e DONO podem gerenciar capacidades da loja." } as const;

export async function listarCapacidadesEditor(jogadorId: unknown) {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const id = alvoJogador.safeParse(jogadorId);
  if (!id.success) return { ok: false, mensagem: "Jogador inválido." } as const;
  const [res, { roles: catalogo, fromDatabase }, regras, { snapshot, resources, cartao }] = await Promise.all([
    supabase.from("ajustes_capacidades_jogador").select("tipo, alvo, ativo").eq("jogador_id", id.data),
    carregarCatalogoCargos(),
    carregarRegrasDesbloqueio(true, false),
    carregarCartaoPlayer(id.data),
  ]);
  if (res.error || !fromDatabase) return { ok: false, mensagem: "Não foi possível carregar as capacidades do Supabase." } as const;

  const ajustes = (res.data ?? []) as AjusteCapacidade[];
  const cargos = catalogo.filter(cargoEditavelNaLoja).map((cargo) => ({
    id: cargo.discord_role_id,
    nome: limparNomeCargo(cargo.display_name),
    categoria: cargo.functional_category,
    ativo: snapshot.roles.some((role) => role.discord_role_id === cargo.discord_role_id),
  }));
  const fichas = [...new Set(regras.filter((r) => r.resource_type === "ficha").map((r) => r.resource_id))]
    .map((id) => ({ id, nome: obterRotuloRecurso("ficha", id), ativo: resources.some((r) => r.resource_type === "ficha" && r.resource_id === id && r.unlocked) }));
  return { ok: true, data: { cargos, fichas, ajustes, cartao } } as const;
}

export async function salvarCapacidadeEditor(entrada: unknown) {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const resultado = schema.safeParse(entrada);
  if (!resultado.success) return { ok: false, mensagem: "Confira o jogador e a capacidade escolhida." } as const;
  const { jogadorId, tipo, alvo, ativo } = resultado.data;

  if (ativo !== null && tipo === "cargo") {
    const catalogo = await carregarCatalogoCargos();
    if (!catalogo.fromDatabase || !catalogo.roles.some((cargo) => cargo.discord_role_id === alvo && cargoEditavelNaLoja(cargo))) {
      return { ok: false, mensagem: "Esse cargo não pode ser alterado pelo editor da loja." } as const;
    }
  }
  if (ativo !== null && tipo === "ficha") {
    const regras = await carregarRegrasDesbloqueio(true, false);
    if (!regras.some((r) => r.resource_type === "ficha" && r.resource_id === alvo)) {
      return { ok: false, mensagem: "Ficha não encontrada no catálogo ativo." } as const;
    }
  }

  const tabela = supabase.from("ajustes_capacidades_jogador");
  const { error } = ativo === null
    ? await tabela.delete().eq("jogador_id", jogadorId).eq("tipo", tipo).eq("alvo", alvo)
    : await tabela.upsert({ jogador_id: jogadorId, tipo, alvo, ativo }, { onConflict: "jogador_id,tipo,alvo" });
  if (error) return { ok: false, mensagem: "O Supabase recusou a alteração. Tente novamente." } as const;
  revalidatePath("/perfil");
  revalidatePath("/ninja/[id]", "page");
  return { ok: true } as const;
}
