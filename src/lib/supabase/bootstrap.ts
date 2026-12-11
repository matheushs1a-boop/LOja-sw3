import { inicioDoDiaBrasilia } from "@/lib/format";
import "server-only";
import { cache } from "react";
import { createPublicSupabase } from "@/lib/supabase/server";
import { comTimeout, lerOuCarregarCachePublico } from "@/lib/supabase/cache-publico";
import { getStaffContext } from "@/lib/supabase/staff";
import { urlImagemMural } from "@/lib/mural";
import type { CargoDiscordOpcao } from "@/types";
import { carregarCatalogo, normalizarIconeItem } from "@/lib/supabase/catalogo";
import { cookies, headers } from "next/headers";
import { createServerSupabase, createServiceSupabase, getSupabaseSession } from "@/lib/supabase/server";
import { lerSessaoDiscord } from "@/lib/discord/sessao";
import {
  garantirContaSupabasePorDiscord,
  parseNumeroBot,
  supabaseBridgeDisponivel,
} from "@/lib/discord/supabase-bridge";
import { normalizarCorHex, normalizarNivel } from "@/lib/tema/paleta";
import { progressoNivel } from "@/lib/nivel";
import { GARGANTA_CONFIG_PADRAO, ehTabelaOuFuncaoAusente, mapearItemGarganta, normalizarAbaGarganta } from "@/lib/garganta";
import type {
  CargoUsuario,
  GargantaDiscrecao,
  GargantaEfeitoTexto,
  GargantaEstadoInicial,
  GargantaIntensidade,
  GargantaItem,
  GargantaMoeda,
  IconeItemId,
  InitialAppData,
  ItemInventario,
  ItemLoja,
  JogadorPerfil,
  ModoTema,
  NotaJogador,
  PostMuralItem,
  PreferenciasTema,
  Raridade,
  StatusNota,
  TipoPostMural,
  TransacaoRyo,
} from "@/types";

const DATA_BR = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function formatarDataBr(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return DATA_BR.format(d);
}

function normalizarModo(m?: string | null): ModoTema {
  return m === "claro" || m === "sistema" || m === "escuro" ? m : "claro";
}

export async function lerTemaCookieServer(): Promise<PreferenciasTema | undefined> {
  try {
    const raw = (await cookies()).get("sw3-tema")?.value;
    if (!raw) return undefined;
    const parsed = JSON.parse(decodeURIComponent(raw)) as {
      modo?: string;
      mode?: string;
      cor?: string;
      kana?: boolean;
      nivel?: string;
    };
    return {
      mode: normalizarModo(parsed.modo ?? parsed.mode),
      cor: normalizarCorHex(parsed.cor),
      nivel: normalizarNivel(parsed.nivel),
      kana: parsed.kana !== false,
    };
  } catch {
    return undefined;
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

/**
 * Carrega dados reais do Supabase respeitando integralmente a RLS.
 * Retorna `null` quando as variáveis públicas do Supabase ainda não estão configuradas:
 * o site então mostra o aviso de configuração, nunca dados inventados.
 */
type SupabaseServidor = Awaited<ReturnType<typeof createServerSupabase>>;

type LinhaMural = {
  id: number;
  autor_id: string;
  tipo: TipoPostMural;
  titulo: string;
  texto: string;
  fixado: boolean;
  created_at: string;
  autor?: string | null;
  // Colunas do mural_feed_v3 (migration 0053). Ausentes no feed antigo.
  editado_em?: string | null;
  de_staff?: boolean;
  expires_at?: string | null;
  encerrado_em?: string | null;
  visibilidade?: string | null;
  interacao?: string | null;
  pode_interagir?: boolean;
  oculto?: boolean;
  status?: string | null;
  autor_nome?: string | null;
  autor_discord?: string | null;
  autor_discord_id?: string | null;
  autor_avatar?: string | null;
  autor_foto_ficha?: string | null;
  autor_cla?: string | null;
  autor_rank?: string | null;
  autor_cargo?: string | null;
  imagens?: string[] | null;
};

type SupabaseCliente = SupabaseServidor;
const TIMEOUT_CONSULTA_MS = 6_500;

async function lerMuralPublicoDoBanco(cliente: SupabaseCliente): Promise<{ data: LinhaMural[]; error: unknown }> {
  // 0053: feed com identidade do autor, prazo e visibilidade. Sem a migration, usa o antigo.
  const v3 = await cliente.rpc("mural_feed_v3", { p_so_restritos: false, p_limite: 60 });
  if (!v3.error) return { data: (v3.data ?? []) as LinhaMural[], error: null };
  if (v3.error.code !== "PGRST202") return { data: [], error: v3.error };

  const feed = await cliente.rpc("mural_feed");
  if (!feed.error) return { data: (feed.data ?? []) as LinhaMural[], error: null };

  if (feed.error.code !== "PGRST202") return { data: [], error: feed.error };
  const posts = await cliente
    .from("mural_posts")
    .select("id, autor_id, tipo, titulo, texto, fixado, created_at")
    .eq("status", "publicado")
    .order("fixado", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(40);
  const linhas = (posts.data ?? []) as LinhaMural[];
  if (linhas.length === 0) return { data: linhas, error: posts.error };

  const { data: autores } = await cliente.rpc("mural_autores_publicados", {
    p_posts: linhas.map((post) => post.id),
  });
  const logins = new Map<string, string>();
  for (const autor of autores ?? []) {
    if (autor.discord_username) logins.set(String(autor.post_id), `@${autor.discord_username}`);
  }
  return {
    data: linhas.map((linha) => ({ ...linha, autor: logins.get(String(linha.id)) ?? null })),
    error: posts.error,
  };
}

async function carregarMuralPublicoCacheado(): Promise<{ data: LinhaMural[]; falhou: boolean }> {
  const { dados } = await lerOuCarregarCachePublico<{ data: LinhaMural[]; falhou: boolean }>(
    "mural",
    async () => {
      const pub = createPublicSupabase();
      const { valor, esgotado } = await comTimeout(
        lerMuralPublicoDoBanco(pub),
        TIMEOUT_CONSULTA_MS,
        { data: [], error: "timeout" },
      );
      const falhou = esgotado || Boolean(valor.error);
      return { ok: !falhou, dados: { data: valor.data, falhou } };
    },
    { ttlMemoriaMs: 12_000, ttlEdgeSeg: 25 },
  );
  return dados;
}

/**
 * Parte do mural que depende de quem está vendo (só logados, só staff, por cargo,
 * os próprios anúncios pendentes/encerrados e, para a staff, os ocultos).
 * Lida com a sessão da pessoa, nunca do cache público. O banco filtra tudo.
 */
async function lerMuralRestrito(): Promise<LinhaMural[]> {
  try {
    const supabase = await createServerSupabase();
    const { valor } = await comTimeout(
      Promise.resolve(supabase.rpc("mural_feed_v3", { p_so_restritos: true, p_limite: 60 })),
      TIMEOUT_CONSULTA_MS,
      null,
    );
    if (!valor || valor.error) return [];
    return (valor.data ?? []) as LinhaMural[];
  } catch {
    return [];
  }
}

/** Preço e itens (com imagem) dos anúncios. Sem a 0055 no banco, volta vazio. */
async function lerExtrasMural(ids: number[]): Promise<Map<string, Partial<PostMuralItem>>> {
  const mapa = new Map<string, Partial<PostMuralItem>>();
  if (ids.length === 0) return mapa;
  try {
    const supabase = await createServerSupabase();
    const { valor } = await comTimeout(
      Promise.resolve(supabase.rpc("mural_extras", { p_posts: ids.slice(0, 100) })),
      TIMEOUT_CONSULTA_MS,
      null,
    );
    if (!valor || valor.error) return mapa;
    type ItemBruto = { item_id: number; quantidade: number; papel: "oferece" | "quer"; nome: string | null;
      slug: string | null; imagem_url: string | null; raridade: string | null };
    for (const r of (valor.data ?? []) as { post_id: number; preco_sryo: number | null; preco_stoken: number | null;
      aceita_propostas: boolean; itens: ItemBruto[] }[]) {
      mapa.set(String(r.post_id), {
        precoSryo: r.preco_sryo,
        precoStoken: r.preco_stoken,
        aceitaPropostas: Boolean(r.aceita_propostas),
        itens: (r.itens ?? []).map((i) => ({
          itemId: Number(i.item_id),
          quantidade: Number(i.quantidade),
          papel: i.papel,
          nome: i.nome ?? `Item ${i.item_id}`,
          slug: i.slug,
          imagemUrl: i.imagem_url,
          raridade: (["comum", "raro", "epico", "lendario"].includes(i.raridade ?? "") ? i.raridade : "comum") as Raridade,
        })),
      });
    }
  } catch {
    /* sem extras: o mural continua funcionando */
  }
  return mapa;
}

/** Cargos do Discord para "quem vê / quem interage" (lista pública, muda pouco). */
async function carregarCargosDiscordCacheado(): Promise<CargoDiscordOpcao[]> {
  const { dados } = await lerOuCarregarCachePublico<CargoDiscordOpcao[]>(
    "cargos-discord",
    async () => {
      const pub = createPublicSupabase();
      const { valor, esgotado } = await comTimeout(
        Promise.resolve(
          pub
            .from("discord_roles")
            .select("discord_role_id, name, display_name, category")
            .eq("is_active", true)
            .eq("is_separator", false)
            .order("source_order", { ascending: true })
            .limit(300),
        ),
        TIMEOUT_CONSULTA_MS,
        null,
      );
      if (esgotado || !valor || valor.error) return { ok: false, dados: [] };
      return {
        ok: true,
        dados: (valor.data ?? []).map((r) => ({
          id: String(r.discord_role_id),
          nome: String(r.display_name || r.name || r.discord_role_id),
          categoria: String(r.category ?? "Outros"),
        })),
      };
    },
    { ttlMemoriaMs: 300_000, ttlEdgeSeg: 600 },
  );
  return dados;
}

const CARGOS_SITE = new Set(["jogador", "staff", "admin", "dono"]);

function linhaParaPostMural(p: LinhaMural, userId: string | undefined): PostMuralItem {
  const nome = p.autor_nome || (p.autor ? String(p.autor).replace(/^@/, "") : "Ninja");
  return {
    id: String(p.id),
    tipo: (p.tipo ?? "venda") as TipoPostMural,
    titulo: String(p.titulo),
    texto: String(p.texto),
    autor: p.autor_discord ? `@${p.autor_discord}` : p.autor ?? nome,
    meu: userId === p.autor_id,
    horario: formatarDataBr(p.created_at),
    fixado: Boolean(p.fixado),
    deStaff: Boolean(p.de_staff),
    expiraEm: p.expires_at ?? null,
    visibilidade: (p.visibilidade ?? "todos") as PostMuralItem["visibilidade"],
    interacao: p.interacao === "cargos" ? "cargos" : "todos",
    podeInteragir: Boolean(p.pode_interagir),
    encerrado: Boolean(p.encerrado_em),
    oculto: Boolean(p.oculto),
    pendente: p.status === "pendente",
    editado: Boolean(p.editado_em),
    imagens: (p.imagens ?? []).map((path, i) => ({ id: `${p.id}-${i}`, nome: `Imagem ${i + 1}`, url: urlImagemMural(path), path })),
    autorInfo: {
      id: p.autor_id,
      nome,
      discord: p.autor_discord ?? null,
      discordId: p.autor_discord_id ?? null,
      foto: p.autor_foto_ficha || p.autor_avatar || null,
      cla: p.autor_cla ?? null,
      rank: p.autor_rank ?? null,
      cargo: p.autor_cargo && CARGOS_SITE.has(p.autor_cargo) ? (p.autor_cargo as CargoUsuario) : null,
    },
  };
}

const STATUS_FORA_DO_MURAL = new Set(["apagado", "removido"]);

export async function carregarMuralDaPagina(usuarioId?: string | null) {
  if (!isSupabaseConfigured()) return { posts: [], falhou: true, cargos: [] as CargoDiscordOpcao[] };
  const { data, falhou } = await carregarMuralPublicoCacheado();
  const userId = usuarioId === undefined ? (await getSupabaseSession()).user?.id : usuarioId ?? undefined;
  const [restritos, cargos] = userId
    ? await Promise.all([lerMuralRestrito(), carregarCargosDiscordCacheado()])
    : [[] as LinhaMural[], [] as CargoDiscordOpcao[]];

  // Junta o público (cache) com o que só esta pessoa pode ver, sem repetir.
  // A staff enxerga no feed também os anúncios apagados/removidos (o banco libera
  // tudo para quem modera); eles nunca entram no mural, senão "voltam" depois de
  // apagar e não dá para editar (as RPCs recusam anúncio apagado).
  const porId = new Map<string, LinhaMural>();
  for (const linha of [...data, ...restritos]) {
    if (linha.status && STATUS_FORA_DO_MURAL.has(linha.status)) porId.delete(String(linha.id));
    else porId.set(String(linha.id), linha);
  }
  const linhas = [...porId.values()].sort(
    (a, b) => Number(b.fixado) - Number(a.fixado) || b.created_at.localeCompare(a.created_at),
  );
  const comItens = linhas.filter((l) => l.tipo === "venda" || l.tipo === "troca").map((l) => Number(l.id));
  const extras = await lerExtrasMural(comItens);
  const posts = linhas.map((p) => ({ ...linhaParaPostMural(p, userId), ...extras.get(String(p.id)) }));
  return { posts, falhou, cargos };
}

export async function carregarPostsMural(_supabase: SupabaseServidor, userId?: string) {
  const resultado = await carregarMuralDaPagina(userId ?? null);
  return { posts: resultado.posts, error: resultado.falhou };
}

const INVENTARIO_SELECT = "item_id, leth_item_id, quantidade, nome, raridade, icone";
const EXTRATO_SELECT = "id, valor, moeda, motivo, created_at";

function mapearInventario(linhas: Record<string, unknown>[]): ItemInventario[] {
  return linhas.map((row) => ({
    id: `inv-${row.item_id}`,
    itemId: Number(row.item_id),
    lethItemId: typeof row.leth_item_id === "string" ? row.leth_item_id : undefined,
    nome: String(row.nome ?? "Item"),
    raridade: (row.raridade ?? "comum") as Raridade,
    icone: normalizarIconeItem((row.icone ?? "kunai") as IconeItemId),
    quantidade: Number(row.quantidade),
  }));
}

function mapearExtrato(linhas: { id: unknown; created_at: string; motivo: unknown; valor: unknown; moeda: string }[]): TransacaoRyo[] {
  return linhas.map((tx) => ({
    id: String(tx.id), data: formatarDataBr(tx.created_at), descricao: String(tx.motivo),
    valor: Number(tx.valor), moeda: tx.moeda === "s_token" ? "token" : "sryo",
  }));
}

export async function carregarFinanceiro(supabase: SupabaseServidor, userId: string, comExtrato: boolean, signal: AbortSignal) {
  const [saldos, xp, inventario, extrato] = await Promise.all([
    supabase.rpc("saldos", { p_jogadores: [userId] }).abortSignal(signal),
    supabase.rpc("xp_niveis", { p_jogadores: [userId] }).abortSignal(signal),
    supabase.from("inventario").select(INVENTARIO_SELECT).eq("jogador_id", userId).abortSignal(signal),
    comExtrato ? supabase.from("ryo_transacoes").select(EXTRATO_SELECT).eq("jogador_id", userId)
      .order("created_at", { ascending: false }).limit(40).abortSignal(signal) : null,
  ]);
  if (saldos.error || inventario.error || extrato?.error) return null;
  const saldo = saldos.data?.[0];
  if (!saldo) return null;
  const nivel = xp.data?.[0] ? progressoNivel(Number(xp.data[0].xp ?? 0)) : undefined;
  return {
    usuarioId: userId, ryo: Number(saldo.sryo), stoken: Number(saldo.s_token),
    ...(nivel ? { xp: nivel.xp, nivel: nivel.nivel } : {}),
    inventario: mapearInventario(inventario.data ?? []),
    ...(extrato ? { extrato: mapearExtrato(extrato.data ?? []) } : {}),
  };
}

export const carregarDadosIniciais = cache(async (catalogoFresco = false, staffForcado?: boolean, paginaForcada?: "perfil" | "mural" | "outra"): Promise<InitialAppData | null> => {
  if (!isSupabaseConfigured()) return null;

  try {
    const [{ supabase, user, error: authError }, temaCookie, h] = await Promise.all([
      getSupabaseSession(),
      lerTemaCookieServer(),
      headers(),
    ]);
    if (authError && authError.name !== "AuthSessionMissingError") throw authError;
    const comJogadoresStaff = staffForcado ?? h.get("x-sw3-carregar-staff") !== "0";
    const pagina = paginaForcada ?? h.get("x-sw3-pagina");
    const comExtrato = pagina === null || pagina === "perfil";
    const sessaoDiscord = user ? null : await lerSessaoDiscord();

    const PERFIL_SELECT_FULL =
      "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo, tema_modo, tema_cor, cadastro_completo";
    const PERFIL_SELECT_LEGADO =
      "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo, tema_modo, tema_cor";

    const perfilPromise = user
      ? (async () => {
          const perfil = await supabase.from("profiles").select(PERFIL_SELECT_FULL).eq("id", user.id).maybeSingle();
          return perfil.error?.code === "42703"
            ? supabase.from("profiles").select(PERFIL_SELECT_LEGADO).eq("id", user.id).maybeSingle()
            : perfil;
        })()
      : Promise.resolve(null);

    // Dispara as leituras públicas E as leituras do usuário logado na MESMA rodada paralela,
    // eliminando um round-trip completo ao Supabase em toda carga e sincronização.
    const [
      catalogo,
      postsRes,
      gargantaCfgRes,
      gargantaItensRes,
      userBundle,
    ] = await Promise.all([
      perfilPromise.then((perfil) =>
        carregarCatalogo(supabase, !user || perfil?.data?.cargo === "jogador", catalogoFresco)),
      pagina === null || pagina === "mural"
        ? carregarPostsMural(supabase, user?.id)
        : Promise.resolve({ posts: [], error: null }),
      supabase
        .from("garganta_config")
        .select("ativa, aba_alvo, pos_x, pos_y, discrecao, intensidade, titulo, subtitulo, expira_em, spawn_id, updated_at")
        .eq("id", true)
        .maybeSingle(),
      supabase
        .from("garganta_itens")
        .select("*")
        .order("ordem", { ascending: true })
        .order("id", { ascending: true }),
      user
        ? Promise.all([
            perfilPromise,
            supabase.rpc("saldos", comJogadoresStaff ? {} : { p_jogadores: [user.id] }),
            supabase
              .from("ninja_fichas")
              .select(
                "vila, kanji_vila, cla, rank, especialidade, elementos, equipe, observacao, missoes_s, missoes_a, missoes_b, missoes_c, missoes_d, retrato_path",
              )
              .eq("jogador_id", user.id)
              .maybeSingle(),
            supabase
              .from("inventario")
              .select(INVENTARIO_SELECT)
              .eq("jogador_id", user.id),
            comExtrato ? supabase
              .from("ryo_transacoes")
              .select(EXTRATO_SELECT)
              .eq("jogador_id", user.id)
              .order("created_at", { ascending: false })
              .limit(40) : Promise.resolve({ data: [], error: null }),
            supabase.rpc("xp_niveis", comJogadoresStaff ? {} : { p_jogadores: [user.id] }),
          ])
        : Promise.resolve(null),
    ]);

    // Só "migration não aplicada" quando a tabela/função não existe; qualquer outro
    // erro é temporário: devolve undefined e o cliente mantém o estado que já tinha.
    const gargantaTabelaAusente =
      ehTabelaOuFuncaoAusente(gargantaCfgRes.error) || ehTabelaOuFuncaoAusente(gargantaItensRes.error);
    const gargantaErroTemporario =
      !gargantaTabelaAusente && Boolean(gargantaCfgRes.error || gargantaItensRes.error);
    if (gargantaErroTemporario) {
      console.error("[bootstrap] falha temporária ao carregar a Garganta", gargantaCfgRes.error ?? gargantaItensRes.error);
    }
    const garganta: GargantaEstadoInicial | undefined = gargantaErroTemporario
      ? undefined
      : gargantaTabelaAusente
      ? {
          config: GARGANTA_CONFIG_PADRAO,
          itens: [],
          tabelaAusente: true,
        }
      : {
          config: gargantaCfgRes.data
            ? {
                ativa: Boolean(gargantaCfgRes.data.ativa),
                abaAlvo: normalizarAbaGarganta(String(gargantaCfgRes.data.aba_alvo ?? "/mural")),
                posX: Number(gargantaCfgRes.data.pos_x ?? 90),
                posY: Number(gargantaCfgRes.data.pos_y ?? 74),
                discrecao: (gargantaCfgRes.data.discrecao as GargantaDiscrecao) ?? "media",
                intensidade: (gargantaCfgRes.data.intensidade as GargantaIntensidade) ?? "pesadelo",
                titulo: String(gargantaCfgRes.data.titulo ?? "A GARGANTA"),
                subtitulo: String(gargantaCfgRes.data.subtitulo ?? ""),
                expiraEm: gargantaCfgRes.data.expira_em ? String(gargantaCfgRes.data.expira_em) : null,
                spawnId: String(gargantaCfgRes.data.spawn_id ?? GARGANTA_CONFIG_PADRAO.spawnId),
                updatedAt: gargantaCfgRes.data.updated_at ? String(gargantaCfgRes.data.updated_at) : null,
              }
            : GARGANTA_CONFIG_PADRAO,
          itens: (gargantaItensRes.data ?? []).map((row) => mapearItemGarganta(row as Record<string, unknown>)),
          tabelaAusente: false,
        };

    const { itens, eventos, catalogoIndisponivel } = catalogo;
    let leituraFalhou = catalogo.leituraFalhou || Boolean(postsRes.error);

    const { posts } = postsRes;

    let usuarioAtual: JogadorPerfil | null = null;
    let inventario: ItemInventario[] = [];
    let extrato: TransacaoRyo[] = [];
    let jogadores: JogadorPerfil[] = [];
    let rosterStaffCarregado = false;
    let pendenciasNotas: number | undefined;
    const lerPendencias = async (cliente: typeof supabase) => {
      const { count, error } = await cliente.from("player_notes")
        .select("id", { count: "exact", head: true }).eq("status", "pendente");
      if (error) leituraFalhou = true;
      return count ?? undefined;
    };
    let temaInicial: PreferenciasTema | undefined = temaCookie;

    if (user && userBundle) {
      const [
        perfilRes,
        { data: saldosData, error: saldosErro },
        fichaRes,
        invRes,
        txRes,
        xpRes,
      ] = userBundle;
      const meuPerfil = perfilRes?.data as (Record<string, unknown> & {
        id: string;
        nome_ninja: string;
        discord_username?: string | null;
        avatar_url?: string | null;
        vila?: string | null;
        cla?: string | null;
        rank?: string | null;
        cargo?: string | null;
        tema_modo?: string | null;
        tema_cor?: string | null;
        cadastro_completo?: boolean | null;
      }) | null;
      const perfilErro = perfilRes?.error;
      if (perfilErro || saldosErro) leituraFalhou = true;
      const saldos = new Map<string, { sryo: number; stoken: number }>();
      for (const s of (saldosData ?? []) as { jogador_id: string; sryo: number | string; s_token: number | string }[]) {
        saldos.set(String(s.jogador_id), { sryo: Number(s.sryo), stoken: Number(s.s_token) });
      }
      const xps = new Map<string, number>();
      if (!xpRes.error) {
        for (const x of (xpRes.data ?? []) as { jogador_id: string; xp: number | string | null }[]) {
          xps.set(String(x.jogador_id), Number(x.xp ?? 0));
        }
      }
      const comXp = (id: string): Pick<JogadorPerfil, "xp" | "nivel"> => {
        if (xpRes.error) return {};
        const p = progressoNivel(xps.get(id) ?? 0);
        return { xp: p.xp, nivel: p.nivel };
      };

      if (meuPerfil) {
        const cargo = (meuPerfil.cargo ?? "jogador") as CargoUsuario;
        usuarioAtual = {
          id: String(meuPerfil.id),
          nome: String(meuPerfil.nome_ninja),
          usuario: meuPerfil.discord_username
            ? `@${meuPerfil.discord_username}`
            : "@ninja",
          avatarUrl: meuPerfil.avatar_url ?? null,
          vila: String(meuPerfil.vila ?? "—"),
          cla: meuPerfil.cla ?? null,
          rank: String(meuPerfil.rank ?? "Genin"),
          cargo,
          ryo: saldos.get(String(meuPerfil.id))?.sryo ?? 0,
          stoken: saldos.get(String(meuPerfil.id))?.stoken ?? 0,
          ...comXp(String(meuPerfil.id)),
          notas: [],
        };

        const ficha = fichaRes.data;
        if (ficha) {
          usuarioAtual.vila = String(ficha.vila ?? usuarioAtual.vila);
          usuarioAtual.vilaKanji = ficha.kanji_vila ?? null;
          usuarioAtual.cla = ficha.cla ?? usuarioAtual.cla;
          usuarioAtual.rank = String(ficha.rank ?? usuarioAtual.rank);
          usuarioAtual.equipe = ficha.equipe ?? null;
          usuarioAtual.especialidades = ficha.especialidade ? [String(ficha.especialidade)] : [];
          usuarioAtual.observacao = ficha.observacao ?? null;
          usuarioAtual.elementos = Array.isArray(ficha.elementos) ? (ficha.elementos as string[]) : [];
          const ms = {
            S: Number(ficha.missoes_s ?? 0),
            A: Number(ficha.missoes_a ?? 0),
            B: Number(ficha.missoes_b ?? 0),
            C: Number(ficha.missoes_c ?? 0),
            D: Number(ficha.missoes_d ?? 0),
          };
          usuarioAtual.missoes = ms;
          usuarioAtual.missoesTotal = ms.S + ms.A + ms.B + ms.C + ms.D;
          if (ficha.retrato_path && process.env.NEXT_PUBLIC_SUPABASE_URL) {
            usuarioAtual.retratoUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/retratos/${ficha.retrato_path}`;
          }
        }
        usuarioAtual.cadastroCompleto = meuPerfil.cadastro_completo !== false;

        temaInicial = {
          mode: normalizarModo(meuPerfil.tema_modo),
          cor: normalizarCorHex(meuPerfil.tema_cor),
          nivel: temaCookie?.nivel,
          kana: temaCookie?.kana,
        };

        if (invRes.error || txRes.error) leituraFalhou = true;

        inventario = mapearInventario(invRes.data ?? []);
        extrato = mapearExtrato(txRes.data ?? []);

        if (comJogadoresStaff && (cargo === "admin" || cargo === "dono")) {
          const [perfisRes, notasRes] = await Promise.all([
            supabase
              .from("profiles")
              .select(
                "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo",
              )
              .order("nome_ninja", { ascending: true }),
            supabase
              .from("player_notes")
              .select(
                "id, jogador_id, texto, tipo, status, autor_id, status_por, status_em, created_at",
              )
              .order("created_at", { ascending: false })
              .limit(120),
          ]);

          if (perfisRes.error || notasRes.error) leituraFalhou = true;
          else rosterStaffCarregado = true;

          const nomesStaff = new Map<string, string>();
          for (const pf of perfisRes.data ?? []) {
            nomesStaff.set(String(pf.id), String(pf.nome_ninja));
          }

          const notasPorJogador = new Map<string, NotaJogador[]>();
          for (const n of notasRes.data ?? []) {
            const jid = String(n.jogador_id);
            const atorId = n.status_por ?? n.autor_id;
            const lista = notasPorJogador.get(jid) ?? [];
            lista.push({
              id: String(n.id),
              notaDbId: Number(n.id),
              texto: String(n.texto),
              tipo: n.tipo ?? null,
              status: (n.status ?? "pendente") as StatusNota,
              alteradoPor: atorId
                ? (nomesStaff.get(String(atorId)) ?? "Staff")
                : "Sistema",
              alteradoEm: formatarDataBr(n.status_em ?? n.created_at),
            });
            notasPorJogador.set(jid, lista);
          }

          jogadores = (perfisRes.data ?? []).map((pf) => ({
            id: String(pf.id),
            nome: String(pf.nome_ninja),
            usuario: pf.discord_username
              ? `@${pf.discord_username}`
              : "@ninja",
            avatarUrl: pf.avatar_url ?? null,
            vila: String(pf.vila ?? "—"),
            cla: pf.cla ?? null,
            rank: String(pf.rank ?? "Genin"),
            cargo: (pf.cargo ?? "jogador") as CargoUsuario,
            ryo: saldos.get(String(pf.id))?.sryo ?? 0,
            stoken: saldos.get(String(pf.id))?.stoken ?? 0,
            ...comXp(String(pf.id)),
            notas: notasPorJogador.get(String(pf.id)) ?? [],
          }));
        } else if (cargo === "admin" || cargo === "dono" || cargo === "staff") {
          pendenciasNotas = await lerPendencias(supabase);
        }
      }
    } else if (sessaoDiscord) {
      const discordUser = sessaoDiscord.user;

      if (supabaseBridgeDisponivel()) {
        const conta = await garantirContaSupabasePorDiscord(discordUser);
        if (conta) {
          const service = createServiceSupabase();
          const [
            meuPerfilResInicial,
            psRes,
            pvRes,
            fichaRes,
            txRes,
          ] = await Promise.all([
            service
              .from("profiles")
              .select(PERFIL_SELECT_FULL)
              .eq("id", conta.userId)
              .maybeSingle(),
            service
              .from("player_status")
              .select("sryo, s_token, xp")
              .eq("user_id", discordUser.id)
              .maybeSingle(),
            service
              .from("player_vars")
              .select("vars")
              .eq("user_id", discordUser.id)
              .maybeSingle(),
            service
              .from("ninja_fichas")
              .select(
                "vila, kanji_vila, cla, rank, especialidade, elementos, equipe, observacao, missoes_s, missoes_a, missoes_b, missoes_c, missoes_d, retrato_path",
              )
              .eq("jogador_id", conta.userId)
              .maybeSingle(),
            comExtrato ? service
              .from("ryo_transacoes")
              .select("id, valor, motivo, moeda, created_at")
              .eq("jogador_id", conta.userId)
              .is("ocultada_em", null)
              .order("created_at", { ascending: false })
              .limit(40) : Promise.resolve({ data: [], error: null }),
          ]);
          const meuPerfilRes =
            meuPerfilResInicial.error?.code === "42703"
              ? await service.from("profiles").select(PERFIL_SELECT_LEGADO).eq("id", conta.userId).maybeSingle()
              : meuPerfilResInicial;

          const meuPerfil = meuPerfilRes.data as (Record<string, unknown> & {
            id: string;
            nome_ninja: string;
            discord_username?: string | null;
            avatar_url?: string | null;
            vila?: string | null;
            cla?: string | null;
            rank?: string | null;
            cargo?: string | null;
            tema_modo?: string | null;
            tema_cor?: string | null;
            cadastro_completo?: boolean | null;
          }) | null;
          if (meuPerfil) {
            const cargo = (meuPerfil.cargo ?? "jogador") as CargoUsuario;
            usuarioAtual = {
              id: String(meuPerfil.id),
              nome: String(meuPerfil.nome_ninja || discordUser.displayName),
              usuario: meuPerfil.discord_username
                ? `@${meuPerfil.discord_username}`
                : `@${discordUser.username}`,
              avatarUrl: meuPerfil.avatar_url ?? discordUser.avatarUrl,
              vila: String(meuPerfil.vila ?? "—"),
              cla: meuPerfil.cla ?? null,
              rank: String(meuPerfil.rank ?? "Genin"),
              cargo,
              ryo: parseNumeroBot(psRes.data?.sryo),
              stoken: parseNumeroBot(psRes.data?.s_token),
              ...(psRes.error
                ? {}
                : (() => {
                    const p = progressoNivel(parseNumeroBot(psRes.data?.xp));
                    return { xp: p.xp, nivel: p.nivel };
                  })()),
              notas: [],
            };

            const ficha = fichaRes.data;
            if (ficha) {
              usuarioAtual.vila = String(ficha.vila ?? usuarioAtual.vila);
              usuarioAtual.vilaKanji = ficha.kanji_vila ?? null;
              usuarioAtual.cla = ficha.cla ?? usuarioAtual.cla;
              usuarioAtual.rank = String(ficha.rank ?? usuarioAtual.rank);
              usuarioAtual.equipe = ficha.equipe ?? null;
              usuarioAtual.especialidades = ficha.especialidade
                ? [String(ficha.especialidade)]
                : [];
              usuarioAtual.observacao = ficha.observacao ?? null;
              usuarioAtual.elementos = Array.isArray(ficha.elementos)
                ? (ficha.elementos as string[])
                : [];
              const ms = {
                S: Number(ficha.missoes_s ?? 0),
                A: Number(ficha.missoes_a ?? 0),
                B: Number(ficha.missoes_b ?? 0),
                C: Number(ficha.missoes_c ?? 0),
                D: Number(ficha.missoes_d ?? 0),
              };
              usuarioAtual.missoes = ms;
              usuarioAtual.missoesTotal = ms.S + ms.A + ms.B + ms.C + ms.D;
              if (ficha.retrato_path && process.env.NEXT_PUBLIC_SUPABASE_URL) {
                usuarioAtual.retratoUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/retratos/${ficha.retrato_path}`;
              }
            }

            usuarioAtual.cadastroCompleto = meuPerfil.cadastro_completo !== false;

            temaInicial = {
              mode: normalizarModo(meuPerfil.tema_modo),
              cor: normalizarCorHex(meuPerfil.tema_cor),
              nivel: temaCookie?.nivel,
              kana: temaCookie?.kana,
            };

            // Inventário lido diretamente de player_vars.vars ('leth_shop_<id>') igual à view public.inventario
            const vars =
              pvRes.data?.vars &&
              typeof pvRes.data.vars === "object" &&
              !Array.isArray(pvRes.data.vars)
                ? (pvRes.data.vars as Record<string, unknown>)
                : {};
            const itemPorLethId = new Map<string, ItemLoja>();
            for (const it of itens) {
              if (it.lethItemId) itemPorLethId.set(it.lethItemId, it);
            }
            for (const [chave, valor] of Object.entries(vars)) {
              const m = /^leth_shop_([0-9]{3})$/.exec(chave);
              if (!m) continue;
              const qtd = Math.floor(parseNumeroBot(valor));
              if (qtd < 1) continue;
              const itemCat = itemPorLethId.get(m[1]);
              if (!itemCat) continue;
              inventario.push({
                id: `inv-${itemCat.id}`,
                itemId: itemCat.id,
                lethItemId: itemCat.lethItemId ?? undefined,
                nome: itemCat.nome,
                raridade: itemCat.raridade,
                icone: itemCat.icone,
                quantidade: qtd,
              });
            }

            extrato = (txRes.data ?? []).map((tx) => ({
              id: String(tx.id),
              data: formatarDataBr(tx.created_at),
              descricao: String(tx.motivo),
              valor: Number(tx.valor),
              moeda: tx.moeda === "s_token" ? "token" : "sryo",
            }));

            if (comJogadoresStaff && (cargo === "admin" || cargo === "dono")) {
              const [perfisRes, statusTodosRes, notasRes] =
                await Promise.all([
                  service
                    .from("profiles")
                    .select(
                      "id, discord_id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo",
                    )
                    .order("nome_ninja", { ascending: true }),
                  service.from("player_status").select("user_id, sryo, s_token, xp"),
                  service
                    .from("player_notes")
                    .select(
                      "id, jogador_id, texto, tipo, status, autor_id, status_por, status_em, created_at",
                    )
                    .order("created_at", { ascending: false })
                    .limit(120),
                ]);
              if (perfisRes.error || statusTodosRes.error || notasRes.error) leituraFalhou = true;
              else rosterStaffCarregado = true;

              const saldosPorDiscord = new Map<string, { sryo: number; stoken: number; xp: number }>();
              for (const st of statusTodosRes.data ?? []) {
                saldosPorDiscord.set(String(st.user_id), {
                  sryo: parseNumeroBot(st.sryo),
                  stoken: parseNumeroBot(st.s_token),
                  xp: parseNumeroBot(st.xp),
                });
              }

              const nomesStaff = new Map<string, string>();
              for (const pf of perfisRes.data ?? []) {
                nomesStaff.set(String(pf.id), String(pf.nome_ninja));
              }

              const notasPorJogador = new Map<string, NotaJogador[]>();
              for (const n of notasRes.data ?? []) {
                const jid = String(n.jogador_id);
                const atorId = n.status_por ?? n.autor_id;
                const lista = notasPorJogador.get(jid) ?? [];
                lista.push({
                  id: String(n.id),
                  notaDbId: Number(n.id),
                  texto: String(n.texto),
                  tipo: n.tipo ?? null,
                  status: (n.status ?? "pendente") as StatusNota,
                  alteradoPor: atorId
                    ? (nomesStaff.get(String(atorId)) ?? "Staff")
                    : "Sistema",
                  alteradoEm: formatarDataBr(n.status_em ?? n.created_at),
                });
                notasPorJogador.set(jid, lista);
              }

              jogadores = (perfisRes.data ?? []).map((pf) => {
                const saldoJog = pf.discord_id
                  ? saldosPorDiscord.get(String(pf.discord_id))
                  : undefined;
                return {
                  id: String(pf.id),
                  nome: String(pf.nome_ninja),
                  usuario: pf.discord_username
                    ? `@${pf.discord_username}`
                    : "@ninja",
                  avatarUrl: pf.avatar_url ?? null,
                  vila: String(pf.vila ?? "—"),
                  cla: pf.cla ?? null,
                  rank: String(pf.rank ?? "Genin"),
                  cargo: (pf.cargo ?? "jogador") as CargoUsuario,
                  ryo: saldoJog?.sryo ?? 0,
                  stoken: saldoJog?.stoken ?? 0,
                  ...(() => {
                    const p = progressoNivel(saldoJog?.xp ?? 0);
                    return { xp: p.xp, nivel: p.nivel };
                  })(),
                  notas: notasPorJogador.get(String(pf.id)) ?? [],
                };
              });

            }
          }
        }
      }

      // Mesmo antes de SUPABASE_SERVICE_ROLE_KEY estar configurada, mantém o usuário Discord reconhecido no sistema.
      if (!usuarioAtual) {
        usuarioAtual = {
          id: `discord:${discordUser.id}`,
          nome: discordUser.displayName,
          usuario: `@${discordUser.username}`,
          avatarUrl: discordUser.avatarUrl,
          vila: "—",
          cla: null,
          rank: "Genin",
          cargo: "jogador",
          ryo: 0,
          stoken: 0,
          notas: [],
          cadastroCompleto: true,
        };
      }
    }

    return {
      autenticado: Boolean((user || sessaoDiscord) && usuarioAtual),
      sessaoSupabaseId: user?.id ?? null,
      usuarioAtual,
      itens,
      catalogoIndisponivel,
      leituraFalhou,
      inventario,
      extrato,
      posts,
      jogadores,
      rosterStaffCarregado,
      pendenciasNotas,
      eventos,
      temaInicial,
      garganta,
    };
  } catch {
    return {
      autenticado: false,
      usuarioAtual: null,
      itens: [],
      catalogoIndisponivel: true,
      leituraFalhou: true,
      inventario: [],
      extrato: [],
      posts: [],
      jogadores: [],
      eventos: [],
      temaInicial: await lerTemaCookieServer(),
    };
  }
});

export async function carregarDadosStaffAdmin(): Promise<{
  ok: boolean;
  jogadores: JogadorPerfil[];
  vendasHoje: number;
}> {
  const { supabase } = await getStaffContext();
  if (!supabase) return { ok: false, jogadores: [], vendasHoje: 0 };

  const inicioHoje = inicioDoDiaBrasilia();
  const { valor, esgotado } = await comTimeout(
    Promise.all([
      supabase
        .from("profiles")
        .select("id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo")
        .order("nome_ninja", { ascending: true })
        .limit(500),
      supabase.rpc("saldos"),
      supabase.rpc("xp_niveis"),
      supabase
        .from("player_notes")
        .select(
          "id, jogador_id, texto, tipo, status, autor_id, status_por, status_em, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(150),
      supabase
        .from("compras")
        .select("id", { count: "exact", head: true })
        .gte("created_at", inicioHoje.toISOString()),
    ]),
    TIMEOUT_CONSULTA_MS,
    null,
  );
  if (esgotado || !valor) return { ok: false, jogadores: [], vendasHoje: 0 };

  const [perfisRes, saldosRes, xpRes, notasRes, vendasRes] = valor;
  if (perfisRes.error) return { ok: false, jogadores: [], vendasHoje: 0 };

  const saldos = new Map<string, { sryo: number; stoken: number }>();
  for (const s of (saldosRes.data ?? []) as {
    jogador_id: string;
    sryo: number | string;
    s_token: number | string;
  }[]) {
    saldos.set(String(s.jogador_id), { sryo: Number(s.sryo), stoken: Number(s.s_token) });
  }
  const xps = new Map<string, number>();
  if (!xpRes.error) {
    for (const x of (xpRes.data ?? []) as { jogador_id: string; xp: number | string | null }[]) {
      xps.set(String(x.jogador_id), Number(x.xp ?? 0));
    }
  }

  const nomesStaff = new Map<string, string>();
  for (const pf of perfisRes.data ?? []) {
    nomesStaff.set(String(pf.id), String(pf.nome_ninja));
  }

  const notasPorJogador = new Map<string, NotaJogador[]>();
  for (const n of notasRes.data ?? []) {
    const jid = String(n.jogador_id);
    const atorId = n.status_por ?? n.autor_id;
    const lista = notasPorJogador.get(jid) ?? [];
    lista.push({
      id: String(n.id),
      notaDbId: Number(n.id),
      texto: String(n.texto),
      tipo: n.tipo ?? null,
      status: (n.status ?? "pendente") as StatusNota,
      alteradoPor: atorId ? (nomesStaff.get(String(atorId)) ?? "Staff") : "Sistema",
      alteradoEm: formatarDataBr(n.status_em ?? n.created_at),
    });
    notasPorJogador.set(jid, lista);
  }

  const jogadores: JogadorPerfil[] = (perfisRes.data ?? []).map((pf) => {
    const id = String(pf.id);
    const pXp = xpRes.error ? null : progressoNivel(xps.get(id) ?? 0);
    return {
      id,
      nome: String(pf.nome_ninja),
      usuario: pf.discord_username ? `@${pf.discord_username}` : "@ninja",
      avatarUrl: pf.avatar_url ?? null,
      vila: String(pf.vila ?? "—"),
      cla: pf.cla ?? null,
      rank: String(pf.rank ?? "Genin"),
      cargo: (pf.cargo ?? "jogador") as CargoUsuario,
      ryo: saldos.get(id)?.sryo ?? 0,
      stoken: saldos.get(id)?.stoken ?? 0,
      ...(pXp ? { xp: pXp.xp, nivel: pXp.nivel } : {}),
      notas: notasPorJogador.get(id) ?? [],
    };
  });

  return { ok: true, jogadores, vendasHoje: vendasRes.count ?? 0 };
}
