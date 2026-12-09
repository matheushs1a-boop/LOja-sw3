import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import {
  createPublicSupabase,
  createServerSupabase,
  createServiceSupabase,
} from "@/lib/supabase/server";
import {
  comTimeout,
  lerOuCarregarCachePublico,
} from "@/lib/supabase/cache-publico";
import { getStaffContext } from "@/lib/supabase/staff";
import { lerSessaoDiscord } from "@/lib/discord/sessao";
import {
  buscarContaExistentePorDiscord,
  garantirContaSupabasePorDiscord,
  parseNumeroBot,
  supabaseBridgeDisponivel,
} from "@/lib/discord/supabase-bridge";
import { normalizarCorHex, normalizarNivel } from "@/lib/tema/paleta";
import { CATEGORIAS, inicioDoDiaBrasilia } from "@/lib/format";
import { urlImagemMural } from "@/lib/mural";
import { progressoNivel } from "@/lib/nivel";
import { CATALOGO_ESTILOS } from "@/lib/catalogo-estilos";
import {
  GARGANTA_CONFIG_PADRAO,
  ehTabelaOuFuncaoAusente,
  mapearItemGarganta,
  normalizarAbaGarganta,
} from "@/lib/garganta";
import complementosIro from "@/data/golpes/complementos-iro.json";
import type {
  AbaTecnica,
  CargoUsuario,
  CargoDiscordOpcao,
  Categoria,
  CorNotaItem,
  EventoAgenda,
  GargantaDiscrecao,
  GargantaEstadoInicial,
  GargantaIntensidade,
  IconeItemId,
  InitialAppData,
  ItemInventario,
  ItemLoja,
  JogadorPerfil,
  ModoTema,
  NotaItem,
  NotaJogador,
  PostMuralItem,
  PreferenciasTema,
  Raridade,
  RegistroAuditoriaDetalhe,
  StatTecnica,
  StatusNota,
  TecnicaItem,
  TipoPostMural,
  TipoTecnica,
  TransacaoRyo,
} from "@/types";

const COMPLEMENTOS_IRO: Record<
  string,
  { estiloId?: string; imagemUrl?: string; descricao?: string }
> = complementosIro;
const ESTILOS_POR_ID = new Map(CATALOGO_ESTILOS.map((item) => [item.estiloId, item]));
const ESTILOS_POR_CHAVE = new Map<string, ItemLoja>();

function normNome(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

for (const estilo of CATALOGO_ESTILOS) {
  ESTILOS_POR_CHAVE.set(normNome(estilo.nome), estilo);
  ESTILOS_POR_CHAVE.set(normNome(estilo.slug), estilo);
}

const DATA_BR = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

const VALID_CATS = new Set<Categoria>(CATEGORIAS);
const VALID_ICONS = new Set<IconeItemId>([
  "kunai",
  "shuriken",
  "scroll",
  "flame",
  "mask",
  "flask",
  "vest",
  "pill",
  "spiral",
  "sword",
]);

/** Prazo para apresentar o estado de indisponibilidade em uma leitura lenta. */
const TIMEOUT_CONSULTA_MS = 6500;

function formatarDataBr(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return DATA_BR.format(d);
}

/** Descobre o jogador afetado por um registro de auditoria (para o filtro "por jogador"). */
function jogadorDoLog(l: {
  alvo_tabela?: string | null;
  alvo_id?: string | null;
  dados_antes?: unknown;
  dados_depois?: unknown;
}): string | null {
  if (l.alvo_tabela === "profiles" || l.alvo_tabela === "ninja_fichas") return l.alvo_id ?? null;
  for (const dados of [l.dados_depois, l.dados_antes]) {
    if (dados && typeof dados === "object") {
      const d = dados as Record<string, unknown>;
      const v = d.jogador ?? d.jogador_id;
      if (typeof v === "string") return v;
    }
  }
  return null;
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

type SupabaseCliente =
  | ReturnType<typeof createPublicSupabase>
  | Awaited<ReturnType<typeof createServerSupabase>>;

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

// Queries enxutas: sem item_notas nem item_tecnicas no carregamento global
// (notas e técnicas são carregadas sob demanda apenas na página /loja/[slug]).
const ITENS_SELECT_SLIM = `id, slug, nome, descricao, descricao_longa, raridade, desconto_pct, leth_item_id,
  evento_id, limite_por_jogador, icone, imagem_url, ativo, tecnicas_gerenciadas, negociavel,
  categorias ( nome ),
  eventos ( nome, ativo, desconto_pct, inicio, fim )`;

const ITENS_SELECT_SLIM_LEGADO = `id, slug, nome, descricao, descricao_longa, raridade, desconto_pct, leth_item_id,
  evento_id, limite_por_jogador, icone, imagem_url, ativo,
  categorias ( nome ),
  eventos ( nome, ativo, desconto_pct, inicio, fim )`;

const EVENTOS_SELECT_FULL =
  "id, nome, descricao, inicio, fim, desconto_pct, ativo, recompensa, requisito, local_rp, detalhes, kanji, thumb, thumb_img";
const EVENTOS_SELECT_LEGADO =
  "id, nome, descricao, inicio, fim, desconto_pct, ativo";
const GARGANTA_ITENS_FULL =
  "id, nome, descricao, moeda, preco, estoque, raridade, efeito_texto, imagem_url, ativo, ordem, preco_sryo, preco_stoken, categoria, limite_por_player, expira_em, recompensa, arquivado";
const GARGANTA_ITENS_LEGADO =
  "id, nome, descricao, moeda, preco, estoque, raridade, efeito_texto, imagem_url, ativo, ordem";
const PERFIL_SELECT_FULL =
  "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo, tema_modo, tema_cor, cadastro_completo";
const PERFIL_SELECT_LEGADO =
  "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo, tema_modo, tema_cor";

interface PacoteCatalogo {
  itens: ItemLoja[];
  eventos: EventoAgenda[];
  garganta?: GargantaEstadoInicial;
  catalogoIndisponivel: boolean;
  eventosFalhou: boolean;
}

async function lerCatalogoDoBanco(cliente: SupabaseCliente): Promise<PacoteCatalogo> {
  const [
    itensResInicial,
    eventosResInicial,
    vitrineRes,
    gargantaCfgRes,
    gargantaItensResInicial,
  ] = await Promise.all([
    cliente
      .from("itens")
      .select(ITENS_SELECT_SLIM)
      .order("id", { ascending: true })
      .limit(300),
    cliente
      .from("eventos")
      .select(EVENTOS_SELECT_FULL)
      .order("inicio", { ascending: true })
      .limit(60),
    cliente.rpc("vitrine_iro"),
    cliente
      .from("garganta_config")
      .select(
        "ativa, aba_alvo, pos_x, pos_y, discrecao, intensidade, titulo, subtitulo, expira_em, spawn_id, updated_at",
      )
      .eq("id", true)
      .maybeSingle(),
    cliente
      .from("garganta_itens")
      .select(GARGANTA_ITENS_FULL)
      .order("ordem", { ascending: true })
      .order("id", { ascending: true })
      .limit(120),
  ]);

  const itensRes =
    itensResInicial.error?.code === "42703"
      ? await cliente
          .from("itens")
          .select(ITENS_SELECT_SLIM_LEGADO)
          .order("id", { ascending: true })
          .limit(300)
      : itensResInicial;
  const eventosRes =
    eventosResInicial.error?.code === "42703"
      ? await cliente
          .from("eventos")
          .select(EVENTOS_SELECT_LEGADO)
          .order("inicio", { ascending: true })
          .limit(60)
      : eventosResInicial;
  const gargantaItensRes =
    gargantaItensResInicial.error?.code === "42703"
      ? await cliente
          .from("garganta_itens")
          .select(GARGANTA_ITENS_LEGADO)
          .order("ordem", { ascending: true })
          .order("id", { ascending: true })
          .limit(120)
      : gargantaItensResInicial;

  const gargantaTabelaAusente =
    ehTabelaOuFuncaoAusente(gargantaCfgRes.error) ||
    ehTabelaOuFuncaoAusente(gargantaItensRes.error);
  const gargantaErroTemporario =
    !gargantaTabelaAusente && Boolean(gargantaCfgRes.error || gargantaItensRes.error);
  if (gargantaErroTemporario) {
    console.error(
      "[bootstrap] falha temporária ao carregar a Garganta",
      gargantaCfgRes.error ?? gargantaItensRes.error,
    );
  }

  const garganta: GargantaEstadoInicial | undefined = gargantaErroTemporario
    ? undefined
    : gargantaTabelaAusente
      ? { config: GARGANTA_CONFIG_PADRAO, itens: [], tabelaAusente: true }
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
          itens: (gargantaItensRes.data ?? []).map((row) =>
            mapearItemGarganta(row as Record<string, unknown>),
          ),
          tabelaAusente: false,
        };

  const catalogoIndisponivel = Boolean(itensRes.error || vitrineRes.error);
  const eventosFalhou = Boolean(eventosRes.error);
  const nowMs = Date.now();

  const vitrine = new Map<number, { valor: number; quantidade: number; aVenda: boolean }>();
  for (const v of (vitrineRes.data ?? []) as {
    item_id: number;
    valor: number | string;
    quantidade: number;
    a_venda: boolean;
  }[]) {
    vitrine.set(Number(v.item_id), {
      valor: Number(v.valor),
      quantidade: Number(v.quantidade),
      aVenda: Boolean(v.a_venda),
    });
  }

  const itens: ItemLoja[] = (itensRes.data ?? []).map((row) => {
    const catRel = Array.isArray(row.categorias) ? row.categorias[0] : row.categorias;
    const evRel = Array.isArray(row.eventos) ? row.eventos[0] : row.eventos;

    const catBruta = String(catRel?.nome ?? "Upgrades");
    const catNome = (catBruta === "Taijutsu" ? "Estilo de Luta" : catBruta) as Categoria;
    const categoria: Categoria = VALID_CATS.has(catNome) ? catNome : "Upgrades";
    const iconeRaw = (row.icone ?? "kunai") as IconeItemId;
    const icone: IconeItemId = VALID_ICONS.has(iconeRaw) ? iconeRaw : "kunai";

    const eventoAtivoAgora =
      evRel &&
      evRel.ativo &&
      new Date(evRel.inicio).getTime() <= nowMs &&
      new Date(evRel.fim).getTime() > nowMs;

    const descontoEvento = Math.max(
      Number(row.desconto_pct ?? 0),
      eventoAtivoAgora ? Number(evRel?.desconto_pct ?? 0) : 0,
    );

    const bot = vitrine.get(Number(row.id));
    const complemento = COMPLEMENTOS_IRO[String(row.leth_item_id)];
    const zipMatch =
      ESTILOS_POR_ID.get(complemento?.estiloId) ??
      ESTILOS_POR_CHAVE.get(normNome(String(row.nome))) ??
      ESTILOS_POR_CHAVE.get(normNome(String(row.slug).replace(/^\d+-/, ""))) ??
      null;
    const imagemUrl = row.imagem_url?.trim() || complemento?.imagemUrl || zipMatch?.imagemUrl || null;
    const descricao =
      String(row.descricao ?? "").trim() ||
      String(row.descricao_longa ?? "").trim() ||
      complemento?.descricao ||
      zipMatch?.descricao ||
      "";
    const rowExtra = row as Record<string, unknown>;

    return {
      id: Number(row.id),
      slug: String(row.slug),
      lethItemId: row.leth_item_id ?? undefined,
      estiloId: zipMatch?.estiloId ?? null,
      nome: String(row.nome),
      categoria,
      raridade: (row.raridade ?? "comum") as Raridade,
      preco: bot && Number.isFinite(bot.valor) ? Math.max(0, bot.valor) : 0,
      estoque: bot ? Math.max(0, bot.quantidade) : 0,
      limitePorJogador: row.limite_por_jogador === null ? null : Number(row.limite_por_jogador),
      eventoId:
        row.evento_id === null || row.evento_id === undefined ? null : Number(row.evento_id),
      eventoNome: evRel?.nome ?? null,
      icone,
      imagemUrl,
      descricao,
      descricaoCatalogo: row.descricao ?? undefined,
      descontoPct: Number(row.desconto_pct ?? 0),
      descontoEvento: descontoEvento > 0 ? descontoEvento : undefined,
      ativo: Boolean(row.ativo && bot?.aVenda && (!row.evento_id || eventoAtivoAgora)),
      tecnicasGerenciadas: Boolean(rowExtra.tecnicas_gerenciadas),
      // Migration 0053: troca/venda entre players. Ausente = negociável.
      negociavel: rowExtra.negociavel !== false,
      notas: [],
      tecnicas: [],
      aspecto: zipMatch?.aspecto ?? null,
      gatilhos: zipMatch?.gatilhos,
      rank: zipMatch?.rank ?? null,
      requisito: zipMatch?.requisito ?? null,
      cor: zipMatch?.cor ?? null,
      totalGolpes: zipMatch?.totalGolpes,
      falhando: zipMatch?.falhando,
      falhas: zipMatch?.falhas,
      gifsFalhando: zipMatch?.gifsFalhando,
    };
  });

  const eventos: EventoAgenda[] = ((eventosRes.data ?? []) as Record<string, unknown>[]).map((ev) => {
    const inicioIso = String(ev.inicio ?? "");
    const fimIso = String(ev.fim ?? "");
    const inicioMs = new Date(inicioIso).getTime();
    const fimMs = new Date(fimIso).getTime();
    const acontecendo = Boolean(ev.ativo) && inicioMs <= nowMs && fimMs >= nowMs;
    const diasAteInicio = Math.max(1, Math.ceil((inicioMs - nowMs) / 86400000));
    return {
      id: String(ev.id),
      nome: String(ev.nome),
      descricao: String(ev.descricao ?? ""),
      faixa: acontecendo
        ? "Termina em "
        : inicioMs > nowMs
          ? `Começa em ${diasAteInicio} ${diasAteInicio === 1 ? "dia" : "dias"}`
          : "Encerrado",
      ativo: acontecendo,
      fimIso: fimIso || null,
      inicioIso: inicioIso || null,
      descontoPct: Number(ev.desconto_pct ?? 0),
      habilitado: Boolean(ev.ativo),
      recompensa: typeof ev.recompensa === "string" ? ev.recompensa : null,
      requisito: typeof ev.requisito === "string" ? ev.requisito : null,
      localRp: typeof ev.local_rp === "string" ? ev.local_rp : null,
      detalhes: typeof ev.detalhes === "string" ? ev.detalhes : null,
      kanji: typeof ev.kanji === "string" ? ev.kanji : null,
      thumb: typeof ev.thumb === "string" ? ev.thumb : null,
      thumbImg: typeof ev.thumb_img === "string" ? ev.thumb_img : null,
    };
  });

  return { itens, eventos, garganta, catalogoIndisponivel, eventosFalhou };
}

async function carregarCatalogoPublicoCacheado(): Promise<PacoteCatalogo> {
  const vazio: PacoteCatalogo = {
    itens: [],
    eventos: [],
    catalogoIndisponivel: true,
    eventosFalhou: true,
  };
  const { dados } = await lerOuCarregarCachePublico<PacoteCatalogo>(
    "catalogo",
    async () => {
      const pub = createPublicSupabase();
      const { valor, esgotado } = await comTimeout(lerCatalogoDoBanco(pub), TIMEOUT_CONSULTA_MS, vazio);
      const ok = !esgotado && !valor.catalogoIndisponivel && !valor.eventosFalhou;
      return { ok, dados: valor };
    },
    { ttlMemoriaMs: 18_000, ttlEdgeSeg: 45 },
  );
  return dados;
}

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

export async function carregarMuralDaPagina() {
  if (!isSupabaseConfigured()) return { posts: [], falhou: true, cargos: [] as CargoDiscordOpcao[] };
  const [{ data, falhou }, dados] = await Promise.all([
    carregarMuralPublicoCacheado(),
    carregarDadosIniciais(),
  ]);
  const userId = dados?.usuarioAtual?.id;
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

/**
 * Carregamento inicial enxuto do app (usado pelo RootLayout e por `/api/sincronizar`).
 * - Visitantes e jogadores comuns aproveitam o cache público de catálogo/eventos/Garganta.
 * - Notas/técnicas detalhadas dos itens ficam sob demanda em `/loja/[slug]`.
 * - Listas pesadas da staff (todos os jogadores, notas e 300 logs de auditoria) ficam sob demanda em `/admin/*`.
 */
export const carregarDadosIniciais = cache(async (): Promise<InitialAppData | null> => {
  if (!isSupabaseConfigured()) return null;

  try {
    const supabase = await createServerSupabase();
    const [{ valor: auth, esgotado: authIndisponivel }, catalogoPublico, temaCookie] =
      await Promise.all([
        comTimeout(supabase.auth.getUser(), TIMEOUT_CONSULTA_MS, null),
        carregarCatalogoPublicoCacheado(),
        lerTemaCookieServer(),
      ]);
    if (authIndisponivel || (auth?.error && (auth.error.status === 0 || (auth.error.status ?? 0) >= 500))) {
      throw new Error("Autenticação do Supabase indisponível");
    }
    const user = auth?.data.user ?? null;

    const [sessaoDiscord, userBundle] = await Promise.all([
      user ? Promise.resolve(null) : lerSessaoDiscord(),
      user
        ? comTimeout(
            Promise.all([
              supabase.from("profiles").select(PERFIL_SELECT_FULL).eq("id", user.id).maybeSingle(),
              supabase.rpc("saldos", { p_jogadores: [user.id] }),
              supabase
                .from("ninja_fichas")
                .select(
                  "vila, kanji_vila, cla, rank, especialidade, elementos, equipe, observacao, missoes_s, missoes_a, missoes_b, missoes_c, missoes_d, retrato_path",
                )
                .eq("jogador_id", user.id)
                .maybeSingle(),
              supabase
                .from("inventario")
                .select("item_id, leth_item_id, quantidade, nome, raridade, icone")
                .eq("jogador_id", user.id)
                .limit(200),
              supabase
                .from("ryo_transacoes")
                .select("id, valor, moeda, motivo, created_at")
                .eq("jogador_id", user.id)
                .order("created_at", { ascending: false })
                .limit(40),
              supabase.rpc("xp_niveis", { p_jogadores: [user.id] }),
            ]),
            TIMEOUT_CONSULTA_MS,
            null,
          )
        : Promise.resolve({ valor: null, esgotado: false }),
    ]);

    let catalogoFinal = catalogoPublico;
    let leituraFalhou = Boolean(
      catalogoFinal.catalogoIndisponivel || catalogoFinal.eventosFalhou,
    );

    let usuarioAtual: JogadorPerfil | null = null;
    let inventario: ItemInventario[] = [];
    let extrato: TransacaoRyo[] = [];
    let notasPendentesCount = 0;
    let temaInicial: PreferenciasTema | undefined = temaCookie;

    if (user && userBundle.valor) {
      const [
        perfilResInicial,
        { data: saldosData, error: saldosErro },
        fichaRes,
        invRes,
        txRes,
        xpRes,
      ] = userBundle.valor;

      const perfilRes =
        perfilResInicial.error?.code === "42703"
          ? await supabase
              .from("profiles")
              .select(PERFIL_SELECT_LEGADO)
              .eq("id", user.id)
              .maybeSingle()
          : perfilResInicial;

      const meuPerfil = perfilRes.data as
        | (Record<string, unknown> & {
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
          })
        | null;

      if (perfilRes.error || saldosErro || invRes.error || txRes.error) {
        leituraFalhou = true;
      }

      if (meuPerfil) {
        const cargo = (meuPerfil.cargo ?? "jogador") as CargoUsuario;
        const saldo = saldosData?.[0];
        const pXp = xpRes.error ? null : progressoNivel(Number(xpRes.data?.[0]?.xp ?? 0));
        usuarioAtual = {
          id: String(meuPerfil.id),
          nome: String(meuPerfil.nome_ninja),
          usuario: meuPerfil.discord_username ? `@${meuPerfil.discord_username}` : "@ninja",
          avatarUrl: meuPerfil.avatar_url ?? null,
          vila: String(meuPerfil.vila ?? "—"),
          cla: meuPerfil.cla ?? null,
          rank: String(meuPerfil.rank ?? "Genin"),
          cargo,
          ryo: Number(saldo?.sryo ?? 0),
          stoken: Number(saldo?.s_token ?? 0),
          ...(pXp ? { xp: pXp.xp, nivel: pXp.nivel } : {}),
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

        inventario = (invRes.data ?? []).map((row) => {
          const ic = (row.icone ?? "kunai") as IconeItemId;
          return {
            id: `inv-${row.item_id}`,
            itemId: Number(row.item_id),
            lethItemId: row.leth_item_id ?? undefined,
            nome: String(row.nome ?? "Item"),
            raridade: (row.raridade ?? "comum") as Raridade,
            icone: VALID_ICONS.has(ic) ? ic : "kunai",
            quantidade: Number(row.quantidade),
          };
        });

        extrato = (txRes.data ?? []).map((tx) => ({
          id: String(tx.id),
          data: formatarDataBr(tx.created_at),
          descricao: String(tx.motivo),
          valor: Number(tx.valor),
          moeda: tx.moeda === "s_token" ? "token" : "sryo",
        }));

        // Staff precisa enxergar itens ocultos e o contador de pendências no menu,
        // mas NÃO carrega todos os jogadores nem 300 logs de auditoria em toda página.
        if (cargo === "admin" || cargo === "dono" || cargo === "staff") {
          const [catStaff, pendRes] = await Promise.all([
            comTimeout(lerCatalogoDoBanco(supabase), TIMEOUT_CONSULTA_MS, catalogoFinal),
            comTimeout(
              supabase
                .from("player_notes")
                .select("id", { count: "exact", head: true })
                .eq("status", "pendente"),
              TIMEOUT_CONSULTA_MS,
              null,
            ),
          ]);
          if (!catStaff.esgotado && !catStaff.valor.catalogoIndisponivel) {
            catalogoFinal = catStaff.valor;
          }
          notasPendentesCount = pendRes.valor?.count ?? 0;
        }
      }
    } else if (user && userBundle.esgotado) {
      leituraFalhou = true;
    } else if (sessaoDiscord) {
      const discordUser = sessaoDiscord.user;

      if (supabaseBridgeDisponivel()) {
        // Caminho rápido (1 SELECT) sem reescrever perfil/auth a cada página;
        // só chama `garantirContaSupabasePorDiscord` se o perfil ainda não existir.
        const existente = await buscarContaExistentePorDiscord(discordUser.id);
        const conta = existente ?? (await garantirContaSupabasePorDiscord(discordUser));

        if (conta) {
          const service = createServiceSupabase();
          const leituraDiscord = await comTimeout(
            Promise.all([
              service.from("profiles").select(PERFIL_SELECT_FULL).eq("id", conta.userId).maybeSingle(),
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
              service
                .from("ryo_transacoes")
                .select("id, valor, motivo, moeda, created_at")
                .eq("jogador_id", conta.userId)
                .is("ocultada_em", null)
                .order("created_at", { ascending: false })
                .limit(40),
            ]),
            TIMEOUT_CONSULTA_MS,
            null,
          );

          if (leituraDiscord.valor) {
            const [meuPerfilResInicial, psRes, pvRes, fichaRes, txRes] = leituraDiscord.valor;
            const meuPerfilRes =
              meuPerfilResInicial.error?.code === "42703"
                ? await service
                    .from("profiles")
                    .select(PERFIL_SELECT_LEGADO)
                    .eq("id", conta.userId)
                    .maybeSingle()
                : meuPerfilResInicial;

            const meuPerfil = meuPerfilRes.data as
              | (Record<string, unknown> & {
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
                })
              | null;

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

              if (cargo === "admin" || cargo === "dono" || cargo === "staff") {
                const [catStaff, pendRes] = await Promise.all([
                  comTimeout(lerCatalogoDoBanco(service), TIMEOUT_CONSULTA_MS, catalogoFinal),
                  comTimeout(
                    service
                      .from("player_notes")
                      .select("id", { count: "exact", head: true })
                      .eq("status", "pendente"),
                    TIMEOUT_CONSULTA_MS,
                    null,
                  ),
                ]);
                if (!catStaff.esgotado && !catStaff.valor.catalogoIndisponivel) {
                  catalogoFinal = catStaff.valor;
                }
                notasPendentesCount = pendRes.valor?.count ?? 0;
              }

              const vars =
                pvRes.data?.vars &&
                typeof pvRes.data.vars === "object" &&
                !Array.isArray(pvRes.data.vars)
                  ? (pvRes.data.vars as Record<string, unknown>)
                  : {};
              const itemPorLethId = new Map<string, ItemLoja>();
              for (const it of catalogoFinal.itens) {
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
            }
          } else if (leituraDiscord.esgotado) {
            leituraFalhou = true;
          }
        }
      }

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
      usuarioAtual,
      itens: catalogoFinal.itens,
      catalogoIndisponivel: catalogoFinal.catalogoIndisponivel,
      leituraFalhou,
      inventario,
      extrato,
      jogadores: [],
      auditoria: [],
      eventos: catalogoFinal.eventos,
      vendasHoje: 0,
      notasPendentesCount,
      temaInicial,
      garganta: catalogoFinal.garganta,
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
      jogadores: [],
      auditoria: [],
      eventos: [],
      vendasHoje: 0,
      notasPendentesCount: 0,
      temaInicial: await lerTemaCookieServer(),
    };
  }
});

/**
 * Carrega notas e técnicas de UM único item (chamado apenas em `/loja/[slug]`),
 * em vez de puxar as técnicas de todos os ~93 itens em toda página do site.
 */
export async function carregarDetalhesItem(
  itemId: number,
  estiloId?: string | null,
): Promise<{ notas: NotaItem[]; tecnicas: TecnicaItem[]; descricaoLonga?: string | null }> {
  if (!isSupabaseConfigured() || !Number.isFinite(itemId) || itemId <= 0) {
    return { notas: [], tecnicas: [] };
  }
  try {
    const supabase = await createServerSupabase();
    const descricaoEstilo = estiloId ? ESTILOS_POR_ID.get(estiloId)?.descricaoLonga : null;
    const baseMidiaItem = process.env.NEXT_PUBLIC_SUPABASE_URL
      ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/item-midia/`
      : null;

    const { valor, esgotado } = await comTimeout(
      Promise.all([
        supabase.from("itens").select("descricao_longa").eq("id", itemId).maybeSingle(),
        supabase
          .from("item_notas")
          .select("id, rotulo, valor, cor, ordem, updated_at")
          .eq("item_id", itemId)
          .order("ordem", { ascending: true })
          .order("id", { ascending: true })
          .limit(60),
        supabase
          .from("item_tecnicas")
          .select(
            "id, aba, aba_rotulo, nome, tipo, descricao, comando, condicoes, requisitos, detalhes, midia_path, midia_url, midia_tipo, tags, stats, ordem, updated_at",
          )
          .eq("item_id", itemId)
          .order("ordem", { ascending: true })
          .order("id", { ascending: true })
          .limit(120),
      ]),
      TIMEOUT_CONSULTA_MS,
      null,
    );
    if (esgotado || !valor) return { notas: [], tecnicas: [] };

    const [itemRes, notasRes, tecnicasResInicial] = valor;
    const tecnicasRes =
      tecnicasResInicial.error?.code === "42703"
        ? await supabase
            .from("item_tecnicas")
            .select(
              "id, aba, nome, tipo, descricao, midia_path, midia_tipo, tags, stats, ordem, updated_at",
            )
            .eq("item_id", itemId)
            .order("ordem", { ascending: true })
            .order("id", { ascending: true })
            .limit(120)
        : tecnicasResInicial;

    const notas: NotaItem[] = (notasRes.data ?? []).map((n) => ({
      id: Number(n.id),
      rotulo: String(n.rotulo),
      valor: String(n.valor),
      cor: (n.cor ?? "verde") as CorNotaItem,
      ordem: Number(n.ordem ?? 0),
      updatedAt: n.updated_at ?? undefined,
    }));

    const tecnicas: TecnicaItem[] = ((tecnicasRes.data ?? []) as Record<string, unknown>[]).map(
      (t) => {
        const midiaPath = typeof t.midia_path === "string" ? t.midia_path : null;
        const midiaUrlExterna = typeof t.midia_url === "string" ? t.midia_url : null;
        const midiaUrl = midiaPath
          ? baseMidiaItem
            ? `${baseMidiaItem}${midiaPath.replace(/^\/+/, "")}`
            : supabase.storage.from("item-midia").getPublicUrl(midiaPath).data.publicUrl
          : midiaUrlExterna;
        return {
          id: Number(t.id),
          aba: String(t.aba ?? "base") as AbaTecnica,
          abaRotulo: typeof t.aba_rotulo === "string" ? t.aba_rotulo : null,
          nome: String(t.nome),
          tipo: (t.tipo ?? "especial") as TipoTecnica,
          descricao: String(t.descricao),
          comando: typeof t.comando === "string" ? t.comando : null,
          condicoes: typeof t.condicoes === "string" ? t.condicoes : null,
          requisitos: Array.isArray(t.requisitos) ? (t.requisitos as string[]) : [],
          detalhes: typeof t.detalhes === "string" ? t.detalhes : null,
          midiaUrl,
          midiaPath,
          midiaTipo: (t.midia_tipo as "imagem" | "video" | null) ?? null,
          tags: Array.isArray(t.tags) ? (t.tags as string[]) : [],
          stats: Array.isArray(t.stats) ? (t.stats as StatTecnica[]) : [],
          ordem: Number(t.ordem ?? 0),
          updatedAt: typeof t.updated_at === "string" ? t.updated_at : undefined,
        };
      },
    );

    return { notas, tecnicas, descricaoLonga: itemRes.data?.descricao_longa ?? descricaoEstilo ?? null };
  } catch {
    return { notas: [], tecnicas: [] };
  }
}

/**
 * Carrega lista de jogadores + notas + vendas de hoje sob demanda (apenas na área `/admin/*`).
 * Valida permissão de staff no servidor (RLS via `getStaffContext()`).
 */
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

/**
 * Carrega registros de auditoria paginados (30 por página) apenas quando a staff abre `/admin/auditoria`.
 */
export async function carregarAuditoriaPaginada(
  pagina = 1,
  porPagina = 30,
): Promise<{
  ok: boolean;
  itens: RegistroAuditoriaDetalhe[];
  temMais: boolean;
  pagina: number;
}> {
  const { supabase } = await getStaffContext();
  if (!supabase) return { ok: false, itens: [], temMais: false, pagina: 1 };

  const p = Math.max(1, Math.min(50, Math.trunc(pagina)));
  const tam = Math.max(10, Math.min(60, Math.trunc(porPagina)));
  const inicio = (p - 1) * tam;
  const fim = inicio + tam; // pede 1 a mais para saber se há próxima página sem COUNT(*) pesado

  const { valor, esgotado } = await comTimeout(
    supabase
      .from("audit_log")
      .select("id, ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois, created_at")
      .order("created_at", { ascending: false })
      .range(inicio, fim),
    TIMEOUT_CONSULTA_MS,
    null,
  );
  if (esgotado || !valor || valor.error) {
    return { ok: false, itens: [], temMais: false, pagina: p };
  }

  const linhasBrutas = valor.data ?? [];
  const temMais = linhasBrutas.length > tam;
  const fatia = temMais ? linhasBrutas.slice(0, tam) : linhasBrutas;

  const atorIds = [...new Set(fatia.map((l) => l.ator_id).filter(Boolean) as string[])];
  const nomesStaff = new Map<string, string>();
  if (atorIds.length > 0) {
    const { data: atores } = await supabase
      .from("profiles")
      .select("id, nome_ninja")
      .in("id", atorIds);
    for (const a of atores ?? []) {
      nomesStaff.set(String(a.id), String(a.nome_ninja));
    }
  }

  const itens: RegistroAuditoriaDetalhe[] = fatia.map((l) => ({
    id: String(l.id),
    horario: formatarDataBr(l.created_at),
    staff: l.ator_id ? (nomesStaff.get(String(l.ator_id)) ?? "Staff") : "Sistema",
    acao: `${l.acao}${l.alvo_tabela ? ` em ${l.alvo_tabela}` : ""}${l.alvo_id ? ` #${l.alvo_id}` : ""}`,
    valorAnterior: l.dados_antes ? JSON.stringify(l.dados_antes) : "—",
    valorNovo: l.dados_depois ? JSON.stringify(l.dados_depois) : "—",
    tipo: String(l.acao),
    staffId: l.ator_id ? String(l.ator_id) : null,
    jogadorId: jogadorDoLog(l),
    criadoEmIso: l.created_at ?? undefined,
  }));

  return { ok: true, itens, temMais, pagina: p };
}
