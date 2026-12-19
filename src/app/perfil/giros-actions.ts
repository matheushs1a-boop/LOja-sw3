"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  buscarOpcaoCla,
  buscarOpcaoFanmade,
  GIROS,
  type EscolhaSalva,
  type FanmadeSalva,
  type TipoGiro,
} from "@/lib/giros";
import {
  createServerSupabase,
  getSupabaseSession,
  supabaseConfigurado,
} from "@/lib/supabase/server";

const NAO_ATIVADO = new Set(["42P01", "PGRST202", "PGRST205", "42883"]);

export async function girarAction(tipo: TipoGiro, chave: string) {
  if (!Object.hasOwn(GIROS, tipo)) {
    return { erro: "Giro inválido." };
  }
  if (tipo === "fanmade") {
    return { erro: "Fanmade à Escolha agora funciona pela janela de escolha no inventário." };
  }
  if (tipo === "cla") {
    return { erro: "Escolher Clã agora funciona pela janela de escolha no inventário." };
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

function mapearEscolhasSalvas(
  data: unknown,
  buscar: (codigo: string) => { nome: string; imagem: string } | undefined,
): EscolhaSalva[] {
  const linhas = Array.isArray(data) ? data : [];
  const lista: EscolhaSalva[] = [];
  for (const row of linhas) {
    if (!row || typeof row !== "object") continue;
    const reg = row as { codigo?: unknown; nome?: unknown; criado_em?: unknown };
    const codigo = typeof reg.codigo === "string" ? reg.codigo : "";
    if (!codigo) continue;
    const opcao = buscar(codigo);
    lista.push({
      codigo,
      nome: typeof reg.nome === "string" && reg.nome ? reg.nome : (opcao?.nome ?? codigo),
      imagem: opcao?.imagem ?? "",
      criadoEm: typeof reg.criado_em === "string" ? reg.criado_em : "",
    });
  }
  return lista;
}

export async function minhasFanmadesAction(): Promise<
  | { ok: true; fanmades: FanmadeSalva[]; pendenteMigracao?: boolean }
  | { ok: false; mensagem: string }
> {
  if (!supabaseConfigurado()) return { ok: true, fanmades: [] };
  const { supabase, user } = await getSupabaseSession();
  if (!user) return { ok: true, fanmades: [] };

  const { data, error } = await supabase.rpc("fanmades_jogador");
  if (error) {
    if (NAO_ATIVADO.has(error.code ?? "")) {
      return { ok: true, fanmades: [], pendenteMigracao: true };
    }
    console.error("fanmades_jogador falhou", { code: error.code, message: error.message });
    return { ok: false, mensagem: "Não foi possível carregar suas Kekkei Fanmade." };
  }

  return { ok: true, fanmades: mapearEscolhasSalvas(data, buscarOpcaoFanmade) };
}

export async function escolherFanmadeAction(codigo: string, chave: string) {
  const opcao = buscarOpcaoFanmade(codigo);
  if (!opcao) {
    return { erro: "Kekkei Fanmade inválida." };
  }
  if (!z.string().uuid().safeParse(chave).success) {
    return { erro: "Chave de escolha inválida.", chaveRecusada: true as const };
  }
  if (!supabaseConfigurado()) {
    return { erro: "A escolha de Kekkei Fanmade precisa do Supabase conectado." };
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("escolher_fanmade", {
    p_codigo: opcao.id,
    p_chave: chave,
  });
  if (error) {
    if (NAO_ATIVADO.has(error.code ?? "")) {
      return {
        erro: "A escolha de Kekkei Fanmade ainda não foi ativada no Supabase. Nenhum item foi consumido.",
      };
    }
    if (
      error.code === "P0001" &&
      error.message === "escolha_invalida" &&
      error.details === "A chave já pertence a outra escolha ou giro."
    ) {
      return { erro: error.details, chaveRecusada: true as const };
    }
    console.error("escolher_fanmade falhou", {
      codigo: opcao.id,
      code: error.code,
      message: error.message,
      details: error.details,
    });
    if (error.code === "P0001") {
      return { erro: error.details || "Não foi possível salvar sua escolha." };
    }
    if (error.code === "42501") {
      return {
        erro: "Sua sessão expirou. Saia e entre de novo com o Discord para escolher. Nenhum item foi gasto.",
      };
    }
    return {
      erro: `Não foi possível confirmar a escolha (${error.code ?? "erro"}). Tente novamente; nenhum item foi gasto.`,
    };
  }

  revalidatePath("/perfil");
  revalidatePath("/admin/notas");
  return { codigo: String(data) };
}

export async function meusClasEscolhidosAction(): Promise<
  | { ok: true; clas: EscolhaSalva[]; pendenteMigracao?: boolean }
  | { ok: false; mensagem: string }
> {
  if (!supabaseConfigurado()) return { ok: true, clas: [] };
  const { supabase, user } = await getSupabaseSession();
  if (!user) return { ok: true, clas: [] };

  const { data, error } = await supabase.rpc("clas_escolhidos_jogador");
  if (error) {
    if (NAO_ATIVADO.has(error.code ?? "")) {
      return { ok: true, clas: [], pendenteMigracao: true };
    }
    console.error("clas_escolhidos_jogador falhou", { code: error.code, message: error.message });
    return { ok: false, mensagem: "Não foi possível carregar seus clãs salvos." };
  }

  return { ok: true, clas: mapearEscolhasSalvas(data, buscarOpcaoCla) };
}

export async function escolherClaAction(codigo: string, chave: string) {
  const opcao = buscarOpcaoCla(codigo);
  if (!opcao) {
    return { erro: "Clã inválido." };
  }
  if (!z.string().uuid().safeParse(chave).success) {
    return { erro: "Chave de escolha inválida.", chaveRecusada: true as const };
  }
  if (!supabaseConfigurado()) {
    return { erro: "A escolha de clã precisa do Supabase conectado." };
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("escolher_cla", {
    p_codigo: opcao.id,
    p_chave: chave,
  });
  if (error) {
    if (NAO_ATIVADO.has(error.code ?? "")) {
      return {
        erro: "A escolha de clã ainda não foi ativada no Supabase. Nenhum item foi consumido.",
      };
    }
    if (
      error.code === "P0001" &&
      error.message === "escolha_invalida" &&
      error.details === "A chave já pertence a outra escolha ou giro."
    ) {
      return { erro: error.details, chaveRecusada: true as const };
    }
    console.error("escolher_cla falhou", {
      codigo: opcao.id,
      code: error.code,
      message: error.message,
      details: error.details,
    });
    if (error.code === "P0001") {
      return { erro: error.details || "Não foi possível salvar sua escolha." };
    }
    if (error.code === "42501") {
      return {
        erro: "Sua sessão expirou. Saia e entre de novo com o Discord para escolher. Nenhum item foi gasto.",
      };
    }
    return {
      erro: `Não foi possível confirmar a escolha (${error.code ?? "erro"}). Tente novamente; nenhum item foi gasto.`,
    };
  }

  revalidatePath("/perfil");
  revalidatePath("/admin/notas");
  return { codigo: String(data) };
}
