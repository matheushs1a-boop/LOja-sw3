"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { notificarDiscordStaff } from "@/lib/discord-webhook";
import { formatarRyo } from "@/lib/format";
import {
  GARGANTA_CONFIG_PADRAO,
  ehTabelaOuFuncaoAusente,
  normalizarAbaGarganta,
} from "@/lib/garganta";
import type {
  GargantaConfig,
  GargantaDiscrecao,
  GargantaEfeitoTexto,
  GargantaEstadoInicial,
  GargantaIntensidade,
  GargantaItem,
  GargantaMoeda,
  Raridade,
} from "@/types";

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;

const configSchema = z
  .object({
    ativa: z.boolean(),
    abaAlvo: z.enum(["/loja", "/missoes", "/eventos", "/mural", "/perfil", "/ajustes"]),
    posX: z.number().int().min(4).max(94),
    posY: z.number().int().min(14).max(88),
    discrecao: z.enum(["sutil", "media", "visivel"]),
    intensidade: z.enum(["perturbador", "pesadelo", "abismo"]),
    titulo: z.string().trim().min(1).max(80),
    subtitulo: z.string().trim().max(220),
    expiraEm: z.string().datetime({ offset: true }).nullable().optional(),
    novoSpawn: z.boolean().optional(),
  })
  .strict();

const itemSchema = z
  .object({
    id: z.number().int().positive().safe().optional().nullable(),
    nome: z.string().trim().min(1).max(80),
    descricao: z.string().trim().max(500).default(""),
    moeda: z.enum(["sryo", "stoken"]).default("sryo"),
    preco: z.number().int().min(0).max(100_000_000),
    estoque: z.number().int().min(0).max(999_999).nullable(),
    raridade: z.enum(["comum", "raro", "epico", "lendario"]).default("epico"),
    efeitoTexto: z.enum(["normal", "borrado", "frenetico"]).default("normal"),
    imagemUrl: z.string().trim().max(400).nullable().optional(),
    ativo: z.boolean().default(true),
    ordem: z.number().int().min(0).max(9999).default(0),
  })
  .strict();

const compraSchema = z
  .object({
    itemId: z.number().int().positive().safe(),
    quantidade: z.number().int().min(1).max(10).default(1),
  })
  .strict();

function mapConfig(row: Record<string, unknown>): GargantaConfig {
  return {
    ativa: Boolean(row.ativa),
    abaAlvo: normalizarAbaGarganta(String(row.aba_alvo ?? "/mural")),
    posX: Number(row.pos_x ?? 90),
    posY: Number(row.pos_y ?? 74),
    discrecao: (row.discrecao as GargantaDiscrecao) ?? "media",
    intensidade: (row.intensidade as GargantaIntensidade) ?? "pesadelo",
    titulo: String(row.titulo ?? "A GARGANTA"),
    subtitulo: String(row.subtitulo ?? ""),
    expiraEm: row.expira_em ? String(row.expira_em) : null,
    spawnId: String(row.spawn_id ?? "00000000-0000-0000-0000-000000000001"),
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

function mapItem(row: Record<string, unknown>): GargantaItem {
  return {
    id: Number(row.id),
    nome: String(row.nome ?? ""),
    descricao: String(row.descricao ?? ""),
    moeda: (row.moeda as GargantaMoeda) === "stoken" ? "stoken" : "sryo",
    preco: Number(row.preco ?? 0),
    estoque: row.estoque === null || row.estoque === undefined ? null : Number(row.estoque),
    raridade: (row.raridade as Raridade) ?? "epico",
    efeitoTexto: (row.efeito_texto as GargantaEfeitoTexto) ?? "normal",
    imagemUrl: row.imagem_url ? String(row.imagem_url) : null,
    ativo: Boolean(row.ativo ?? true),
    ordem: Number(row.ordem ?? 0),
  };
}

const GARGANTA_CONFIG_COLS =
  "ativa, aba_alvo, pos_x, pos_y, discrecao, intensidade, titulo, subtitulo, expira_em, spawn_id, updated_at";
const GARGANTA_ITEM_COLS =
  "id, nome, descricao, moeda, preco, estoque, raridade, efeito_texto, imagem_url, ativo, ordem";

export async function carregarGargantaAction(): Promise<Resultado<GargantaEstadoInicial>> {
  const supabase = await createServerSupabase();
  const [cfgRes, itensRes] = await Promise.all([
    supabase.from("garganta_config").select(GARGANTA_CONFIG_COLS).eq("id", true).maybeSingle(),
    supabase
      .from("garganta_itens")
      .select(GARGANTA_ITEM_COLS)
      .order("ordem", { ascending: true })
      .order("id", { ascending: true }),
  ]);

  if (ehTabelaOuFuncaoAusente(cfgRes.error) || ehTabelaOuFuncaoAusente(itensRes.error)) {
    return {
      ok: true,
      data: {
        config: GARGANTA_CONFIG_PADRAO,
        itens: [],
        tabelaAusente: true,
      },
    };
  }

  const erroCarregar = cfgRes.error ?? itensRes.error;
  if (erroCarregar) {
    return {
      ok: false,
      mensagem: mensagemDoErro(erroCarregar, "Não foi possível carregar a Garganta."),
    };
  }

  return {
    ok: true,
    data: {
      config: cfgRes.data ? mapConfig(cfgRes.data as Record<string, unknown>) : GARGANTA_CONFIG_PADRAO,
      itens: (itensRes.data ?? []).map((r) => mapItem(r as Record<string, unknown>)),
      tabelaAusente: false,
    },
  };
}

export async function salvarConfigGargantaAction(
  entrada: unknown,
): Promise<Resultado<GargantaConfig> & { tabelaAusente?: boolean }> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = configSchema.safeParse(entrada);
  if (!parsed.success) return invalido;

  const d = parsed.data;
  const { data, error } = await supabase.rpc("staff_garganta_configurar", {
    p_ativa: d.ativa,
    p_aba_alvo: d.abaAlvo,
    p_pos_x: d.posX,
    p_pos_y: d.posY,
    p_discrecao: d.discrecao,
    p_intensidade: d.intensidade,
    p_titulo: d.titulo,
    p_subtitulo: d.subtitulo,
    p_expira_em: d.expiraEm ?? null,
    p_novo_spawn: Boolean(d.novoSpawn),
  });

  if (ehTabelaOuFuncaoAusente(error)) {
    return {
      ok: false,
      tabelaAusente: true,
      mensagem: "Migration 20261202000015_garganta.sql ainda não foi aplicada no Supabase.",
    };
  }
  if (error || !data) {
    return {
      ok: false,
      mensagem: error ? mensagemDoErro(error, "Não foi possível salvar a Garganta.") : "Não foi possível salvar a Garganta.",
    };
  }

  revalidatePath("/", "layout");
  revalidatePath("/loja");
  revalidatePath("/admin/garganta");
  return { ok: true, data: mapConfig(data as Record<string, unknown>) };
}

export async function salvarItemGargantaAction(
  entrada: unknown,
): Promise<Resultado<GargantaItem> & { tabelaAusente?: boolean }> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = itemSchema.safeParse(entrada);
  if (!parsed.success) return invalido;

  const d = parsed.data;
  const { data, error } = await supabase.rpc("staff_garganta_salvar_item", {
    p_id: d.id ?? null,
    p_nome: d.nome,
    p_descricao: d.descricao,
    p_moeda: d.moeda,
    p_preco: d.preco,
    p_estoque: d.estoque,
    p_raridade: d.raridade,
    p_efeito_texto: d.efeitoTexto,
    p_imagem_url: d.imagemUrl || null,
    p_ativo: d.ativo,
    p_ordem: d.ordem,
  });

  if (ehTabelaOuFuncaoAusente(error)) {
    return {
      ok: false,
      tabelaAusente: true,
      mensagem: "Migration 20261202000015_garganta.sql ainda não foi aplicada no Supabase.",
    };
  }
  if (error || !data) {
    return {
      ok: false,
      mensagem: error
        ? mensagemDoErro(error, "Não foi possível salvar o item da Garganta.")
        : "Não foi possível salvar o item da Garganta.",
    };
  }

  revalidatePath("/loja");
  revalidatePath("/admin/garganta");
  return { ok: true, data: mapItem(data as Record<string, unknown>) };
}

export async function excluirItemGargantaAction(
  id: unknown,
): Promise<Resultado<null> & { tabelaAusente?: boolean }> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = z.number().int().positive().safe().safeParse(id);
  if (!parsed.success) return invalido;

  const { error } = await supabase.rpc("staff_garganta_excluir_item", { p_id: parsed.data });

  if (ehTabelaOuFuncaoAusente(error)) {
    return {
      ok: false,
      tabelaAusente: true,
      mensagem: "Migration 20261202000015_garganta.sql ainda não foi aplicada no Supabase.",
    };
  }
  if (error) {
    return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir o item.") };
  }

  revalidatePath("/loja");
  revalidatePath("/admin/garganta");
  return { ok: true, data: null };
}

export interface CompraGargantaResultado {
  itemId: number;
  itemNome: string;
  quantidade: number;
  total: number;
  moeda: GargantaMoeda;
  saldoSryo: number;
  saldoStoken: number;
  estoqueRestante: number | null;
}

export async function comprarItemGargantaAction(
  entrada: unknown,
): Promise<Resultado<CompraGargantaResultado> & { tabelaAusente?: boolean }> {
  const parsed = compraSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados da compra inválidos." };

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, mensagem: "Entre com o Discord para comprar na Garganta." };

  const { data, error } = await supabase.rpc("garganta_comprar", {
    p_item_id: parsed.data.itemId,
    p_quantidade: parsed.data.quantidade,
  });

  if (ehTabelaOuFuncaoAusente(error)) {
    return {
      ok: false,
      tabelaAusente: true,
      mensagem: "Migration 20261202000015_garganta.sql ainda não foi aplicada no Supabase.",
    };
  }
  if (error || !data) {
    return {
      ok: false,
      mensagem: error
        ? mensagemDoErro(error, "Não foi possível selar a compra na Garganta.")
        : "Não foi possível selar a compra na Garganta.",
    };
  }

  const r = data as {
    item_id: number;
    item_nome: string;
    quantidade: number;
    total: number;
    moeda: GargantaMoeda;
    saldo_sryo: number;
    saldo_stoken: number;
    estoque_restante: number | null;
  };

  // Quem comprou: vem dos metadados do Discord já carregados com a sessão (sem nova consulta).
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const textoMeta = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const usernameDiscord = textoMeta(meta.name) ?? textoMeta(meta.preferred_username);
  const nomeExibido = textoMeta(meta.full_name);
  const idDiscord = textoMeta(meta.provider_id);
  const comprador =
    [
      nomeExibido && nomeExibido !== usernameDiscord ? nomeExibido : null,
      usernameDiscord ? `@${usernameDiscord}` : null,
      idDiscord && /^\d+$/.test(idDiscord) ? `<@${idDiscord}>` : null,
    ]
      .filter(Boolean)
      .join(" · ") || `Conta ${user.id.slice(0, 8)}`;

  notificarDiscordStaff({
    tipo: "compra",
    titulo: "👁️ Compra na GARGANTA (Mercado Negro)",
    descricao: `**${r.item_nome}** (${r.quantidade}x) adquirido na fenda da Garganta.`,
    campos: [
      { name: "Comprador", value: comprador, inline: false },
      {
        name: "Total",
        value: `${formatarRyo(r.total)} ${r.moeda === "stoken" ? "S Token" : "S Ryō"}`,
        inline: true,
      },
      {
        name: "Estoque restante",
        value: r.estoque_restante === null ? "Ilimitado" : String(r.estoque_restante),
        inline: true,
      },
    ],
  });

  revalidatePath("/loja");
  revalidatePath("/perfil");
  revalidatePath("/admin", "layout");

  return {
    ok: true,
    data: {
      itemId: Number(r.item_id),
      itemNome: String(r.item_nome),
      quantidade: Number(r.quantidade),
      total: Number(r.total),
      moeda: r.moeda === "stoken" ? "stoken" : "sryo",
      saldoSryo: Number(r.saldo_sryo),
      saldoStoken: Number(r.saldo_stoken),
      estoqueRestante: r.estoque_restante === null ? null : Number(r.estoque_restante),
    },
  };
}
