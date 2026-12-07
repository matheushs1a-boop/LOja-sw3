"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import { lerResultadoAbertura, raridadeValida, type GrupoLootbox, type ResultadoAbertura } from "@/lib/lootbox";
import { normalizarExtras } from "@/lib/recompensas";
import type { RecompensaExtra } from "@/types";

const SEM_BANCO = "Lootbox precisa do banco conectado.";
const NAO_ATIVADO = new Set(["42P01", "PGRST202", "PGRST205", "42883"]);

/** Lootboxes fechadas do jogador logado, agrupadas por tipo. */
export async function minhasLootboxesAction(): Promise<{ ok: true; grupos: GrupoLootbox[] } | { ok: false; mensagem: string }> {
  if (!supabaseConfigurado()) return { ok: false, mensagem: SEM_BANCO };
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: true, grupos: [] };
  let { data, error } = await supabase
    .from("lootbox_jogador")
    .select("id, esferas, lootbox_tipos(id, nome, cor, raridade, esferas, descricao)")
    .eq("jogador_id", user.id)
    .is("aberta_em", null)
    .order("id");
  // Fallback se a migration 0050 (coluna esferas em lootbox_jogador) ainda não foi aplicada.
  if (error && error.code === "42703") {
    const retry = await supabase
      .from("lootbox_jogador")
      .select("id, lootbox_tipos(id, nome, cor, raridade, esferas, descricao)")
      .eq("jogador_id", user.id)
      .is("aberta_em", null)
      .order("id");
    data = (retry.data ?? []).map((r) => ({ ...r, esferas: null }));
    error = retry.error;
  }
  if (error) {
    // Sem a migration 0047 o inventário segue funcionando, só sem lootboxes.
    if (NAO_ATIVADO.has(error.code ?? "")) return { ok: true, grupos: [] };
    return { ok: false, mensagem: "Não deu para carregar suas lootboxes." };
  }
  const grupos = new Map<string, GrupoLootbox>();
  for (const linha of data ?? []) {
    const bruto = linha.lootbox_tipos as unknown;
    const t = (Array.isArray(bruto) ? bruto[0] : bruto) as Record<string, unknown> | null;
    if (!t) continue;
    const id = Number(t.id);
    const esfCustom = Number((linha as { esferas?: unknown }).esferas);
    const esferas = Number.isFinite(esfCustom) && esfCustom >= 1 && esfCustom <= 8 ? esfCustom : Number(t.esferas) || 1;
    const chave = `${id}:${esferas}`;
    if (!grupos.has(chave)) {
      grupos.set(chave, {
        tipo: {
          id,
          nome: String(t.nome),
          cor: String(t.cor),
          raridade: raridadeValida(t.raridade),
          esferas,
          descricao: String(t.descricao ?? ""),
        },
        ids: [],
      });
    }
    grupos.get(chave)!.ids.push(Number(linha.id));
  }
  return { ok: true, grupos: [...grupos.values()] };
}

export async function abrirLootboxAction(id: unknown): Promise<{ ok: true; resultado: ResultadoAbertura } | { ok: false; mensagem: string }> {
  const p = z.number().int().positive().safe().safeParse(id);
  if (!p.success) return { ok: false, mensagem: "Lootbox inválida." };
  if (!supabaseConfigurado()) return { ok: false, mensagem: SEM_BANCO };
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("abrir_lootbox", { p_id: p.data });
  if (error) {
    console.error("abrir_lootbox falhou", { code: error.code, message: error.message });
    if (error.code === "42501") return { ok: false, mensagem: "Sua sessão expirou. Entre de novo com o Discord; a lootbox continua guardada." };
    if (error.code === "P0001" && error.details) return { ok: false, mensagem: error.details };
    return { ok: false, mensagem: "Não foi possível abrir agora. Tente de novo: a lootbox continua guardada." };
  }
  const resultado = lerResultadoAbertura(data);
  if (!resultado) return { ok: false, mensagem: "Resposta inesperada do servidor." };
  revalidatePath("/perfil");
  return { ok: true, resultado };
}

export type RespostaResgate =
  | { ok: true; codigo: string; entregues: RecompensaExtra[]; pendentes: number; descontoPct?: number }
  | { ok: false; erro: string; mensagem: string; descontoPct?: number };

export async function resgatarCodigoAction(codigo: unknown): Promise<RespostaResgate> {
  const p = z.string().trim().min(1).max(32).safeParse(codigo);
  if (!p.success) return { ok: false, erro: "invalido", mensagem: "Digite o código." };
  if (!/^[A-Za-z0-9_-]{3,24}$/.test(p.data)) {
    return { ok: false, erro: "invalido", mensagem: "Código inválido: use só letras, números, - e _ (3 a 24)." };
  }
  if (!supabaseConfigurado()) return { ok: false, erro: "sem_banco", mensagem: SEM_BANCO };
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("resgatar_cupom", { p_codigo: p.data });
  if (error) {
    if (NAO_ATIVADO.has(error.code ?? "")) return { ok: false, erro: "sem_banco", mensagem: "Resgate de códigos ainda não foi ativado pela staff." };
    if (error.code === "42501") return { ok: false, erro: "sessao", mensagem: "Entre com o Discord para resgatar códigos." };
    if (error.code === "P0001" && error.details) return { ok: false, erro: "erro", mensagem: error.details };
    console.error("resgatar_cupom falhou", { code: error.code, message: error.message });
    return { ok: false, erro: "erro", mensagem: "Falha ao falar com o servidor. Confira a internet e tente de novo." };
  }
  const r = (data ?? {}) as Record<string, unknown>;
  if (r.ok !== true) {
    return {
      ok: false,
      erro: String(r.erro ?? "erro"),
      mensagem: String(r.mensagem ?? "Não foi possível resgatar."),
      descontoPct: typeof r.desconto_pct === "number" ? r.desconto_pct : undefined,
    };
  }
  revalidatePath("/perfil");
  revalidatePath("/loja");
  return {
    ok: true,
    codigo: String(r.codigo),
    entregues: normalizarExtras(r.entregues, 20),
    pendentes: Array.isArray(r.pendentes) ? r.pendentes.length : 0,
    descontoPct: typeof r.desconto_pct === "number" ? r.desconto_pct : undefined,
  };
}

export interface ResgateHistorico {
  id: number;
  codigo: string;
  em: string;
  premios: RecompensaExtra[];
}

export async function meusResgatesAction(): Promise<ResgateHistorico[]> {
  if (!supabaseConfigurado()) return [];
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("cupom_resgates")
    .select("id, codigo, criado_em, premios")
    .eq("jogador_id", user.id)
    .order("criado_em", { ascending: false })
    .limit(30);
  if (error) return [];
  return (data ?? []).map((r) => ({
    id: Number(r.id),
    codigo: String(r.codigo),
    em: String(r.criado_em),
    premios: normalizarExtras(r.premios, 20),
  }));
}

/** Lista de tipos de lootbox (para os editores de recompensa da staff). */
export async function listarLootboxTiposAction(): Promise<{ id: number; nome: string; ativa: boolean; esferas: number }[]> {
  if (!supabaseConfigurado()) return [];
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("lootbox_tipos").select("id, nome, ativa, esferas").order("nome");
  if (error) return [];
  return (data ?? []).map((t) => ({
    id: Number(t.id),
    nome: String(t.nome),
    ativa: Boolean(t.ativa),
    esferas: Math.max(1, Math.min(8, Number(t.esferas) || 1)),
  }));
}
