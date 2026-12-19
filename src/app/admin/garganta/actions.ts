"use server";

import { revalidatePath } from "next/cache";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { z } from "zod";
import { createServerSupabase, getSupabaseSession } from "@/lib/supabase/server";
import { getModeradorContext, getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { rpcUnica } from "@/lib/supabase/operacao-unica";
import { notificarDiscordStaff } from "@/lib/discord-webhook";
import { formatarRyo } from "@/lib/format";
import {
  GARGANTA_CONFIG_PADRAO,
  ehTabelaOuFuncaoAusente,
  mapearItemGarganta,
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
    abaAlvo: z.enum(["/loja", "/eventos", "/mural", "/perfil", "/ajustes"]),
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

const precoSchema = z.number().int().min(0).max(100_000_000).nullable();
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
    imagemUrl: z
      .string()
      .trim()
      .max(400)
      .refine((u) => u === "" || /^(https:\/\/|\/(?!\/))/.test(u), "Use um link https.")
      .nullable()
      .optional(),
    ativo: z.boolean().default(true),
    ordem: z.number().int().min(0).max(9999).default(0),
    // Campos da migration 0048 (opcionais: o painel /admin/garganta não envia)
    precoSryo: precoSchema.optional(),
    precoStoken: precoSchema.optional(),
    categoria: z.string().trim().max(40).optional(),
    limitePorPlayer: z.number().int().min(1).max(999).nullable().optional(),
    expiraEm: z.string().datetime({ offset: true }).nullable().optional(),
    recompensa: z.boolean().optional(),
    arquivado: z.boolean().optional(),
  })
  .strict()
  .refine((d) => d.precoSryo === undefined || d.precoSryo !== null || d.precoStoken !== null, {
    message: "Informe ao menos um preço.",
  });

const compraSchema = z
  .object({
    chave: z.string().uuid().optional(),
    itemId: z.number().int().positive().safe(),
    quantidade: z.number().int().min(1).max(10).default(1),
    moeda: z.enum(["sryo", "stoken"]).optional(),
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

const mapItem = mapearItemGarganta;

const GARGANTA_CONFIG_COLS =
  "ativa, aba_alvo, pos_x, pos_y, discrecao, intensidade, titulo, subtitulo, expira_em, spawn_id, updated_at";
// "*": inclui as colunas da 0048 quando aplicada, sem quebrar antes dela.
const GARGANTA_ITEM_COLS = "*";

export async function carregarGargantaConfigAction(): Promise<Resultado<GargantaEstadoInicial["config"]>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("garganta_config")
    .select(GARGANTA_CONFIG_COLS).eq("id", true).maybeSingle();
  if (error) {
    return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível carregar a configuração da Garganta.") };
  }
  return { ok: true, data: data ? mapConfig(data) : GARGANTA_CONFIG_PADRAO };
}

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

  await invalidarCachePublico(["catalogo", "garganta"]);
  revalidatePath("/", "layout");
  revalidatePath("/loja");
  revalidatePath("/admin/garganta");
  return { ok: true, data: mapConfig(data as Record<string, unknown>) };
}

const MIGRACAO_0048 =
  "Rode a migration 20261207000048_mercado_negro_itens.sql no Supabase para usar este recurso.";

export async function salvarItemGargantaAction(
  entrada: unknown,
): Promise<Resultado<GargantaItem> & { tabelaAusente?: boolean; aviso?: string }> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = itemSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;

  // Só os campos enviados entram: o painel antigo não apaga categoria, limite etc.
  const dados: Record<string, unknown> = {
    id: d.id ?? null,
    nome: d.nome,
    descricao: d.descricao,
    estoque: d.estoque,
    raridade: d.raridade,
    efeito_texto: d.efeitoTexto,
    imagem_url: d.imagemUrl || null,
    ativo: d.ativo,
    ordem: d.ordem,
  };
  const novos = d.precoSryo !== undefined || d.precoStoken !== undefined;
  if (novos) {
    dados.preco_sryo = d.precoSryo ?? null;
    dados.preco_stoken = d.precoStoken ?? null;
  } else {
    dados.moeda = d.moeda;
    dados.preco = d.preco;
  }
  if (d.categoria !== undefined) dados.categoria = d.categoria;
  if (d.limitePorPlayer !== undefined) dados.limite_por_player = d.limitePorPlayer;
  if (d.expiraEm !== undefined) dados.expira_em = d.expiraEm;
  if (d.recompensa !== undefined) dados.recompensa = d.recompensa;
  if (d.arquivado !== undefined) dados.arquivado = d.arquivado;

  let { data, error } = await supabase.rpc("staff_garganta_salvar_item_v2", { p_dados: dados });
  let aviso: string | undefined;

  if (ehTabelaOuFuncaoAusente(error)) {
    // 0048 ainda não aplicada: salva o básico pela função antiga (preço principal).
    const moeda = novos ? (d.precoSryo != null ? "sryo" : "stoken") : d.moeda;
    const preco = novos ? (d.precoSryo ?? d.precoStoken ?? 0) : d.preco;
    ({ data, error } = await supabase.rpc("staff_garganta_salvar_item", {
      p_id: d.id ?? null,
      p_nome: d.nome,
      p_descricao: d.descricao,
      p_moeda: moeda,
      p_preco: preco,
      p_estoque: d.estoque,
      p_raridade: d.raridade,
      p_efeito_texto: d.efeitoTexto,
      p_imagem_url: d.imagemUrl || null,
      p_ativo: d.ativo,
      p_ordem: d.ordem,
    }));
    if (ehTabelaOuFuncaoAusente(error)) {
      return {
        ok: false,
        tabelaAusente: true,
        mensagem: "Migration 20261202000015_garganta.sql ainda não foi aplicada no Supabase.",
      };
    }
    aviso = `Salvo só o básico (um preço). Categoria, segundo preço, limite, validade e recompensa precisam da migration 0048.`;
  }
  if (error || !data) {
    return {
      ok: false,
      mensagem: error
        ? mensagemDoErro(error, "Não foi possível salvar o item da Garganta.")
        : "Não foi possível salvar o item da Garganta.",
    };
  }
  await invalidarCachePublico(["catalogo", "garganta"]);
  revalidatePath("/loja");
  revalidatePath("/admin/garganta");
  return { ok: true, data: mapItem(data as Record<string, unknown>), aviso };
}

/** Envia a imagem do item (já convertida para WebP no navegador) para item-midia/garganta/. */
export async function enviarImagemGargantaAction(formData: FormData): Promise<Resultado<{ url: string }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, mensagem: "Selecione uma imagem." };
  if (file.type !== "image/webp") return { ok: false, mensagem: "A imagem precisa estar em WebP." };
  if (file.size > 2 * 1024 * 1024) return { ok: false, mensagem: "A imagem convertida passou de 2 MB." };
  const cabeca = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const txt = String.fromCharCode(...cabeca);
  if (!(txt.startsWith("RIFF") && txt.slice(8) === "WEBP")) {
    return { ok: false, mensagem: "Arquivo de imagem inválido." };
  }
  const path = `garganta/${crypto.randomUUID()}.webp`;
  const { error } = await supabase.storage.from("item-midia").upload(path, file, {
    contentType: "image/webp",
    cacheControl: "31536000", // nome único (UUID): o arquivo nunca muda
    upsert: false,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível enviar a imagem.") };
  const { data } = supabase.storage.from("item-midia").getPublicUrl(path);
  return { ok: true, data: { url: data.publicUrl } };
}

/** Itens do Mercado Negro marcados como recompensa (para os editores de prêmio da staff). */
export async function listarItensGargantaRecompensaAction(): Promise<Resultado<{ id: number; nome: string }[]>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: true, data: [] };
  const { data, error } = await supabase
    .from("garganta_itens")
    .select("id, nome")
    .eq("recompensa", true)
    .eq("arquivado", false)
    .order("nome", { ascending: true })
    .limit(200);
  // Antes da 0048 a coluna não existe: sem sugestões, sem erro.
  if (error) return { ok: true, data: [] };
  return { ok: true, data: (data ?? []).map((r) => ({ id: Number(r.id), nome: String(r.nome) })) };
}

export async function excluirItemGargantaAction(
  id: unknown,
): Promise<Resultado<null> & { tabelaAusente?: boolean }> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = z.number().int().positive().safe().safeParse(id);
  if (!parsed.success) return invalido;

  // Com a 0048, "excluir" arquiva. Sem ela apagaria de vez: nesse caso não deixa.
  const sonda = await supabase.from("garganta_itens").select("arquivado").eq("id", parsed.data).maybeSingle();
  if (sonda.error) {
    return { ok: false, mensagem: `${MIGRACAO_0048} Até lá, use "Ocultar".` };
  }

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

  await invalidarCachePublico(["catalogo", "garganta"]);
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

  const { supabase, user } = await getSupabaseSession();
  if (!user) return { ok: false, mensagem: "Entre com o Discord para comprar na Garganta." };

  // A 0048 (preço em duas moedas) não está na produção: o item cobra na moeda dele.
  // Ao aplicá-la, acrescente p_moeda aqui e em operacao_unica (0076).
  const { data, error } = await rpcUnica(supabase, parsed.data.chave, "garganta_comprar", {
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
    idempotente?: boolean;
  };

  // Quem comprou: vem do perfil (S7). O user_metadata é editável pelo próprio usuário
  // e permitia uma menção falsa (<@id de outra pessoa>) no aviso da staff.
  const { data: perfilComprador } = await supabase
    .from("profiles")
    .select("discord_id, discord_username, discord_global_name")
    .eq("id", user.id)
    .maybeSingle();
  const textoMeta = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const usernameDiscord = textoMeta(perfilComprador?.discord_username);
  const nomeExibido = textoMeta(perfilComprador?.discord_global_name);
  const idDiscord = textoMeta(perfilComprador?.discord_id);
  const comprador =
    [
      nomeExibido && nomeExibido !== usernameDiscord ? nomeExibido : null,
      usernameDiscord ? `@${usernameDiscord}` : null,
      idDiscord && /^\d+$/.test(idDiscord) ? `<@${idDiscord}>` : null,
    ]
      .filter(Boolean)
      .join(" · ") || `Conta ${user.id.slice(0, 8)}`;

  // Repetição da mesma compra: a staff já foi avisada na primeira.
  if (!r.idempotente) notificarDiscordStaff({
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

  await invalidarCachePublico(["catalogo", "garganta"]);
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
