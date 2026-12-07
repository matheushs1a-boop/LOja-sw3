import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createServerSupabase, createServiceSupabase } from "@/lib/supabase/server";
import { lerSessaoDiscord } from "@/lib/discord/sessao";
import {
  garantirContaSupabasePorDiscord,
  parseNumeroBot,
  supabaseBridgeDisponivel,
} from "@/lib/discord/supabase-bridge";
import { normalizarCorHex, normalizarNivel } from "@/lib/tema/paleta";
import { CATEGORIAS } from "@/lib/format";
import { progressoNivel } from "@/lib/nivel";
import { CATALOGO_ESTILOS } from "@/lib/catalogo-estilos";
import { GARGANTA_CONFIG_PADRAO, ehTabelaOuFuncaoAusente, normalizarAbaGarganta } from "@/lib/garganta";
import complementosIro from "@/data/golpes/complementos-iro.json";
import type {
  AbaTecnica,
  CargoUsuario,
  Categoria,
  CorNotaItem,
  EventoAgenda,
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
  NotaItem,
  NotaJogador,
  PostMuralItem,
  PreferenciasTema,
  Raridade,
  RegistroAuditoria,
  RegistroAuditoriaDetalhe,
  StatTecnica,
  StatusNota,
  TecnicaItem,
  TipoPostMural,
  TipoTecnica,
  TransacaoRyo,
} from "@/types";

const COMPLEMENTOS_IRO: Record<string, {
  estiloId?: string;
  imagemUrl?: string;
  descricao?: string;
}> = complementosIro;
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
};

async function carregarMural(supabase: SupabaseServidor, userId?: string) {
  const feed = await supabase.rpc("mural_feed");
  if (!feed.error) return { data: (feed.data ?? []) as LinhaMural[], error: null };

  // Fallback automático enquanto a migration 0028 (mural_feed) não estiver aplicada no banco.
  if (feed.error.code !== "PGRST202") return { data: [] as LinhaMural[], error: feed.error };
  const posts = await supabase
    .from("mural_posts")
    .select("id, autor_id, tipo, titulo, texto, fixado, created_at")
    .eq("status", "publicado")
    .order("fixado", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(40);
  const linhas = (posts.data ?? []) as LinhaMural[];
  if (linhas.length === 0) return { data: linhas, error: posts.error };

  const { data: autores } = await supabase.rpc("mural_autores_publicados", {
    p_posts: linhas.map((post) => post.id),
  });
  const logins = new Map<string, string>();
  for (const autor of autores ?? []) {
    if (autor.discord_username) logins.set(String(autor.post_id), `@${autor.discord_username}`);
  }
  const perfis = new Map<string, string>();
  const semLogin = [...new Set(linhas.filter((post) => !logins.has(String(post.id))).map((post) => post.autor_id))];
  if (userId && semLogin.length > 0) {
    const { data } = await supabase.from("perfis_publicos").select("id, nome_ninja, discord_username").in("id", semLogin);
    for (const perfil of data ?? []) {
      perfis.set(String(perfil.id), perfil.discord_username ? `@${perfil.discord_username}` : String(perfil.nome_ninja));
    }
  }
  return {
    data: linhas.map((linha) => ({ ...linha, autor: logins.get(String(linha.id)) ?? perfis.get(linha.autor_id) })),
    error: posts.error,
  };
}

export const carregarDadosIniciais = cache(async (): Promise<InitialAppData | null> => {
  if (!isSupabaseConfigured()) return null;

  try {
    const [supabase, temaCookie] = await Promise.all([
      createServerSupabase(),
      lerTemaCookieServer(),
    ]);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    const sessaoDiscord = user ? null : await lerSessaoDiscord();

    const ITENS_SELECT_FULL = `id, slug, nome, descricao, descricao_longa, raridade, desconto_pct, leth_item_id,
           evento_id, limite_por_jogador, icone, imagem_url, ativo, tecnicas_gerenciadas,
           categorias ( nome ),
           eventos ( nome, ativo, desconto_pct, inicio, fim ),
           item_notas ( id, rotulo, valor, cor, ordem, updated_at ),
           item_tecnicas ( id, aba, aba_rotulo, nome, tipo, descricao, comando, condicoes, requisitos, detalhes, midia_path, midia_url, midia_tipo, tags, stats, ordem, updated_at )`;
    const ITENS_SELECT_LEGADO = `id, slug, nome, descricao, descricao_longa, raridade, desconto_pct, leth_item_id,
           evento_id, limite_por_jogador, icone, imagem_url, ativo,
           categorias ( nome ),
           eventos ( nome, ativo, desconto_pct, inicio, fim ),
           item_notas ( id, rotulo, valor, cor, ordem, updated_at ),
           item_tecnicas ( id, aba, nome, tipo, descricao, midia_path, midia_tipo, tags, stats, ordem, updated_at )`;
    const EVENTOS_SELECT_FULL =
      "id, nome, descricao, inicio, fim, desconto_pct, ativo, recompensa, requisito, local_rp, detalhes, kanji, thumb, thumb_img";
    const EVENTOS_SELECT_LEGADO =
      "id, nome, descricao, inicio, fim, desconto_pct, ativo";
    const PERFIL_SELECT_FULL =
      "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo, tema_modo, tema_cor, cadastro_completo";
    const PERFIL_SELECT_LEGADO =
      "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, cargo, tema_modo, tema_cor";

    // Dispara as leituras públicas E as leituras do usuário logado na MESMA rodada paralela,
    // eliminando um round-trip completo ao Supabase em toda carga e sincronização.
    const [
      itensResInicial,
      eventosResInicial,
      postsRes,
      vitrineRes,
      gargantaCfgRes,
      gargantaItensRes,
      userBundle,
    ] = await Promise.all([
      supabase
        .from("itens")
        .select(ITENS_SELECT_FULL)
        .order("id", { ascending: true }),
      supabase
        .from("eventos")
        .select(EVENTOS_SELECT_FULL)
        .order("inicio", { ascending: true }),
      carregarMural(supabase, user?.id),
      // Preço, estoque e disponibilidade ao vivo do bot Iro (leth_shop_stock).
      supabase.rpc("vitrine_iro"),
      supabase
        .from("garganta_config")
        .select("ativa, aba_alvo, pos_x, pos_y, discrecao, intensidade, titulo, subtitulo, expira_em, spawn_id, updated_at")
        .eq("id", true)
        .maybeSingle(),
      supabase
        .from("garganta_itens")
        .select("id, nome, descricao, moeda, preco, estoque, raridade, efeito_texto, imagem_url, ativo, ordem")
        .order("ordem", { ascending: true })
        .order("id", { ascending: true }),
      user
        ? Promise.all([
            supabase.from("profiles").select(PERFIL_SELECT_FULL).eq("id", user.id).maybeSingle(),
            supabase.rpc("saldos"),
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
              .eq("jogador_id", user.id),
            supabase
              .from("ryo_transacoes")
              .select("id, valor, moeda, motivo, created_at")
              .eq("jogador_id", user.id)
              .order("created_at", { ascending: false })
              .limit(40),
            supabase.rpc("xp_niveis"),
          ])
        : Promise.resolve(null),
    ]);

    // Fallback automático caso a migration 0027 ainda não tenha sido aplicada no banco.
    const itensRes =
      itensResInicial.error?.code === "42703"
        ? await supabase.from("itens").select(ITENS_SELECT_LEGADO).order("id", { ascending: true })
        : itensResInicial;
    const eventosRes =
      eventosResInicial.error?.code === "42703"
        ? await supabase.from("eventos").select(EVENTOS_SELECT_LEGADO).order("inicio", { ascending: true })
        : eventosResInicial;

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
          itens: (gargantaItensRes.data ?? []).map((row): GargantaItem => ({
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
          })),
          tabelaAusente: false,
        };

    const catalogoIndisponivel = Boolean(itensRes.error || vitrineRes.error);
    let leituraFalhou = Boolean(catalogoIndisponivel || eventosRes.error || postsRes.error);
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

    const baseMidiaItem = process.env.NEXT_PUBLIC_SUPABASE_URL
      ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/item-midia/`
      : null;

    const itensBrutos: ItemLoja[] = (itensRes.data ?? []).map((row) => {
      const catRel = Array.isArray(row.categorias)
        ? row.categorias[0]
        : row.categorias;
      const evRel = Array.isArray(row.eventos) ? row.eventos[0] : row.eventos;

      // "Taijutsu" era o nome antigo (antes da migration 0019) de "Estilo de Luta".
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

      const notas: NotaItem[] = (row.item_notas ?? [])
        .map((n) => ({
          id: Number(n.id),
          rotulo: String(n.rotulo),
          valor: String(n.valor),
          cor: (n.cor ?? "verde") as CorNotaItem,
          ordem: Number(n.ordem ?? 0),
          updatedAt: n.updated_at ?? undefined,
        }))
        .sort((a, b) => a.ordem - b.ordem || a.id - b.id);

      const tecnicas: TecnicaItem[] = ((row.item_tecnicas ?? []) as Record<string, unknown>[])
        .map((t) => {
          const midiaPath = typeof t.midia_path === "string" ? t.midia_path : null;
          const midiaUrlExterna = typeof t.midia_url === "string" ? t.midia_url : null;
          const midiaUrl = midiaPath
            ? (baseMidiaItem
                ? `${baseMidiaItem}${midiaPath.replace(/^\/+/, "")}`
                : supabase.storage.from("item-midia").getPublicUrl(midiaPath).data.publicUrl)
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
        })
        .sort((a, b) => a.ordem - b.ordem || a.id - b.id);

      // Item sem linha no estoque do bot não pode ser vendido.
      const bot = vitrine.get(Number(row.id));
      const complemento = COMPLEMENTOS_IRO[String(row.leth_item_id)];
      const zipMatch =
        ESTILOS_POR_ID.get(complemento?.estiloId) ??
        ESTILOS_POR_CHAVE.get(normNome(String(row.nome))) ??
        ESTILOS_POR_CHAVE.get(normNome(String(row.slug).replace(/^\d+-/, ""))) ??
        null;
      const imagemUrl = row.imagem_url?.trim() || complemento?.imagemUrl || zipMatch?.imagemUrl || null;
      const descricao = String(row.descricao ?? "").trim() ||
        String(row.descricao_longa ?? "").trim() || complemento?.descricao || zipMatch?.descricao || "";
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
        limitePorJogador:
          row.limite_por_jogador === null
            ? null
            : Number(row.limite_por_jogador),
        eventoId: row.evento_id === null || row.evento_id === undefined ? null : Number(row.evento_id),
        eventoNome: evRel?.nome ?? null,
        icone,
        imagemUrl,
        descricao,
        descricaoCatalogo: row.descricao ?? undefined,
        descricaoLonga: row.descricao_longa ?? zipMatch?.descricaoLonga ?? null,
        descontoPct: Number(row.desconto_pct ?? 0),
        descontoEvento: descontoEvento > 0 ? descontoEvento : undefined,
        ativo: Boolean(row.ativo && bot?.aVenda && (!row.evento_id || eventoAtivoAgora)),
        tecnicasGerenciadas: Boolean(rowExtra.tecnicas_gerenciadas),
        notas,
        tecnicas,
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
      const diasAteInicio = Math.max(
        1,
        Math.ceil((inicioMs - nowMs) / 86400000),
      );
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

    const posts: PostMuralItem[] = postsRes.data.map((p) => ({
      id: String(p.id),
      tipo: (p.tipo ?? "venda") as TipoPostMural,
      titulo: String(p.titulo),
      texto: String(p.texto),
      autor: p.autor ?? "Ninja",
      meu: user?.id === p.autor_id,
      horario: formatarDataBr(p.created_at),
      fixado: Boolean(p.fixado),
    }));

    let usuarioAtual: JogadorPerfil | null = null;
    let inventario: ItemInventario[] = [];
    let extrato: TransacaoRyo[] = [];
    let jogadores: JogadorPerfil[] = [];
    let auditoria: RegistroAuditoria[] = [];
    let vendasHoje = 0;
    let temaInicial: PreferenciasTema | undefined = temaCookie;

    if (user && userBundle) {
      const [
        perfilResInicial,
        { data: saldosData, error: saldosErro },
        fichaRes,
        invRes,
        txRes,
        xpRes,
      ] = userBundle;
      const perfilRes =
        perfilResInicial.error?.code === "42703"
          ? await supabase.from("profiles").select(PERFIL_SELECT_LEGADO).eq("id", user.id).maybeSingle()
          : perfilResInicial;
      const meuPerfil = perfilRes.data as (Record<string, unknown> & {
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
      const perfilErro = perfilRes.error;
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

        inventario = (invRes.data ?? []).map((row) => {
          const ic = (row.icone ?? "kunai") as IconeItemId;
          return {
            id: `inv-${row.item_id}`,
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

        if (cargo === "admin" || cargo === "dono" || cargo === "staff") {
          const inicioHoje = new Date();
          inicioHoje.setHours(0, 0, 0, 0);

          const [perfisRes, notasRes, logRes, vendasRes] = await Promise.all([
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
            supabase
              .from("audit_log")
              .select(
                "id, ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois, created_at",
              )
              .order("created_at", { ascending: false })
              .limit(300),
            supabase
              .from("compras")
              .select("id", { count: "exact", head: true })
              .gte("created_at", inicioHoje.toISOString()),
          ]);

          if (perfisRes.error || notasRes.error || logRes.error || vendasRes.error) leituraFalhou = true;
          vendasHoje = vendasRes.count ?? 0;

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

          auditoria = (logRes.data ?? []).map((l): RegistroAuditoriaDetalhe => ({
            id: String(l.id),
            horario: formatarDataBr(l.created_at),
            staff: l.ator_id
              ? (nomesStaff.get(String(l.ator_id)) ?? "Staff")
              : "Sistema",
            acao: `${l.acao}${l.alvo_tabela ? ` em ${l.alvo_tabela}` : ""}${l.alvo_id ? ` #${l.alvo_id}` : ""}`,
            valorAnterior: l.dados_antes ? JSON.stringify(l.dados_antes) : "—",
            valorNovo: l.dados_depois ? JSON.stringify(l.dados_depois) : "—",
            tipo: String(l.acao),
            staffId: l.ator_id ? String(l.ator_id) : null,
            jogadorId: jogadorDoLog(l),
            criadoEmIso: l.created_at ?? undefined,
          }));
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
            service
              .from("ryo_transacoes")
              .select("id, valor, motivo, moeda, created_at")
              .eq("jogador_id", conta.userId)
              .is("ocultada_em", null)
              .order("created_at", { ascending: false })
              .limit(40),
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
            for (const it of itensBrutos) {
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

            if (cargo === "admin" || cargo === "dono" || cargo === "staff") {
              const inicioHoje = new Date();
              inicioHoje.setHours(0, 0, 0, 0);

              const [perfisRes, statusTodosRes, notasRes, logRes, vendasRes] =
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
                  service
                    .from("audit_log")
                    .select(
                      "id, ator_id, acao, alvo_tabela, alvo_id, dados_antes, dados_depois, created_at",
                    )
                    .order("created_at", { ascending: false })
                    .limit(300),
                  service
                    .from("compras")
                    .select("id", { count: "exact", head: true })
                    .gte("created_at", inicioHoje.toISOString()),
                ]);

              vendasHoje = vendasRes.count ?? 0;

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

              auditoria = (logRes.data ?? []).map(
                (l): RegistroAuditoriaDetalhe => ({
                  id: String(l.id),
                  horario: formatarDataBr(l.created_at),
                  staff: l.ator_id
                    ? (nomesStaff.get(String(l.ator_id)) ?? "Staff")
                    : "Sistema",
                  acao: `${l.acao}${l.alvo_tabela ? ` em ${l.alvo_tabela}` : ""}${l.alvo_id ? ` #${l.alvo_id}` : ""}`,
                  valorAnterior: l.dados_antes ? JSON.stringify(l.dados_antes) : "—",
                  valorNovo: l.dados_depois ? JSON.stringify(l.dados_depois) : "—",
                  tipo: String(l.acao),
                  staffId: l.ator_id ? String(l.ator_id) : null,
                  jogadorId: jogadorDoLog(l),
                  criadoEmIso: l.created_at ?? undefined,
                }),
              );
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
      usuarioAtual,
      itens: itensBrutos,
      catalogoIndisponivel,
      leituraFalhou,
      inventario,
      extrato,
      posts,
      jogadores,
      auditoria,
      eventos,
      vendasHoje,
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
      auditoria: [],
      eventos: [],
      vendasHoje: 0,
      temaInicial: await lerTemaCookieServer(),
    };
  }
});
