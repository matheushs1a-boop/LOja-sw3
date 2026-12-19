import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { dadosVitrine, type LinhaVitrine } from "@/lib/sincronizacao";
import { invalidarCachePublico, lerOuCarregarCachePublico } from "@/lib/supabase/cache-publico";
import { CATEGORIAS } from "@/lib/format";
import { CATALOGO_ESTILOS } from "@/lib/catalogo-estilos";
import complementosIro from "@/data/golpes/complementos-iro.json";
import type {
  AbaTecnica,
  Categoria,
  CorNotaItem,
  EventoAgenda,
  IconeItemId,
  ItemLoja,
  NotaItem,
  Raridade,
  StatTecnica,
  TecnicaItem,
  TipoTecnica,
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

export function normalizarIconeItem(icone: IconeItemId): IconeItemId {
  return VALID_ICONS.has(icone) ? icone : "kunai";
}

const ITENS_RESUMO = `id, slug, nome, descricao, raridade, desconto_pct, leth_item_id,
       evento_id, limite_por_jogador, icone, imagem_url, ativo,
       categorias ( nome ), eventos ( nome, ativo, desconto_pct, inicio, fim )`;
const NOTAS_SELECT = "item_notas ( id, rotulo, valor, cor, ordem, updated_at )";
const TECNICAS_SELECT =
  "item_tecnicas ( id, aba, aba_rotulo, nome, tipo, descricao, comando, condicoes, requisitos, detalhes, midia_path, midia_url, midia_tipo, tags, stats, ordem, updated_at )";
const TECNICAS_LEGADO =
  "item_tecnicas ( id, aba, nome, tipo, descricao, midia_path, midia_tipo, tags, stats, ordem, updated_at )";

const EVENTOS_SELECT_FULL =
  "id, nome, descricao, inicio, fim, desconto_pct, ativo, recompensa, kanji, thumb, thumb_img";
const EVENTOS_SELECT_LEGADO =
  "id, nome, descricao, inicio, fim, desconto_pct, ativo";


async function lerMetadados(supabase: SupabaseClient) {
  const [itensInicial, eventosInicial] = await Promise.all([
    supabase.from("itens").select(`${ITENS_RESUMO}, tecnicas_gerenciadas, negociavel, resumo_catalogo`).order("id", { ascending: true }),
    supabase.from("eventos").select(EVENTOS_SELECT_FULL).order("inicio", { ascending: true }),
  ]);

  // A 0062 projeta o resumo legado no banco. Durante a publicação, a
  // descrição longa ainda serve como fallback, sem trazer notas ou técnicas.
  const colunaAusente = (erro: { code?: string } | null) => erro?.code === "42703" || erro?.code === "PGRST204" || erro?.code === "PGRST200";
  async function lerItensLegados() {
    const atual = await supabase.from("itens").select(`${ITENS_RESUMO}, tecnicas_gerenciadas, negociavel, descricao_longa`).order("id");
    return colunaAusente(atual.error)
      ? supabase.from("itens").select(`${ITENS_RESUMO}, descricao_longa`).order("id")
      : atual;
  }
  const [itensRes, eventosRes] = await Promise.all([
    colunaAusente(itensInicial.error)
      ? lerItensLegados()
      : itensInicial,
    eventosInicial.error?.code === "42703"
      ? supabase.from("eventos").select(EVENTOS_SELECT_LEGADO).order("inicio", { ascending: true })
      : eventosInicial,
  ]);
  return { itensRes, eventosRes };
}

function clienteAnonimo() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
}

export type PacoteCatalogo = Awaited<ReturnType<typeof montarCatalogo>>;

/** Invalida o catálogo público (memória do isolate + Cache API da Cloudflare). */
export async function invalidarCatalogoPublico() {
  await invalidarCachePublico(["catalogo"]);
}

/**
 * Catálogo da loja. Visitante e jogador comum (publico = true) leem o pacote pronto
 * do cache compartilhado (memória 18 s + Cache API 45 s, como na main), com a vitrine
 * do bot incluída. A staff lê ao vivo com a própria sessão, para ver itens ocultos e as
 * próprias edições na hora. `fresco` pula o cache (uso pontual).
 */
export async function carregarCatalogo(supabase: SupabaseClient, publico: boolean, fresco = false): Promise<PacoteCatalogo> {
  if (!publico) return montarCatalogo(supabase);
  if (fresco) return montarCatalogo(clienteAnonimo());
  const { dados } = await lerOuCarregarCachePublico<PacoteCatalogo>(
    "catalogo",
    async () => {
      const pacote = await montarCatalogo(clienteAnonimo());
      return { ok: !pacote.catalogoIndisponivel && !pacote.leituraFalhou, dados: pacote };
    },
    { ttlMemoriaMs: 18_000, ttlEdgeSeg: 45 },
  );
  return dados;
}

/**
 * Tira do item os campos opcionais vazios ou iguais ao padrão. O catálogo inteiro vai no HTML de
 * toda página, e as telas já tratam "ausente" como o padrão. `estoque: null` fica (= ilimitado).
 */
function enxugarItem(item: ItemLoja): ItemLoja {
  if (item.descricaoCatalogo === item.descricao) delete item.descricaoCatalogo;
  if (item.negociavel) delete item.negociavel;
  const saida: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(item)) {
    const vazio = valor === undefined || valor === null || (Array.isArray(valor) && valor.length === 0)
      || (valor === false && (chave === "falhando" || chave === "foraDeVenda" || chave === "tecnicasGerenciadas"))
      || (valor === 0 && (chave === "descontoPct" || chave === "gifsFalhando"));
    if (!vazio || chave === "estoque") saida[chave] = valor;
  }
  return saida as unknown as ItemLoja;
}

async function montarCatalogo(supabase: SupabaseClient) {
  const [{ itensRes, eventosRes }, vitrineRes, configRes] = await Promise.all([
    lerMetadados(supabase),
    supabase.rpc("vitrine_iro"),
    // Só enfeite: se falhar (ou sem a 0083), a moeda Ryō usa a imagem padrão.
    supabase.from("loja_config").select("ryo_imagem_url").limit(1).maybeSingle(),
  ]);
  const ryoImagemUrl = (configRes.data?.ryo_imagem_url as string | null | undefined) ?? null;
  const catalogoIndisponivel = Boolean(itensRes.error || vitrineRes.error);
  const leituraFalhou = Boolean(catalogoIndisponivel || eventosRes.error);
  const nowMs = Date.now();
  const vitrine = new Map(((vitrineRes.data ?? []) as LinhaVitrine[]).map((linha) => [Number(linha.item_id), linha]));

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
    const icone = normalizarIconeItem(iconeRaw);

    const eventoAtivoAgora =
      evRel &&
      evRel.ativo &&
      new Date(evRel.inicio).getTime() <= nowMs &&
      new Date(evRel.fim).getTime() > nowMs;

    const descontoEvento = Math.max(
      Number(row.desconto_pct ?? 0),
      eventoAtivoAgora ? Number(evRel?.desconto_pct ?? 0) : 0,
    );

    // Item sem linha no estoque do bot não pode ser vendido.
    const { preco, estoque, aVenda } = dadosVitrine(vitrine.get(Number(row.id)));
    const complemento = COMPLEMENTOS_IRO[String(row.leth_item_id)];
    const zipMatch =
      ESTILOS_POR_ID.get(complemento?.estiloId) ??
      ESTILOS_POR_CHAVE.get(normNome(String(row.nome))) ??
      ESTILOS_POR_CHAVE.get(normNome(String(row.slug).replace(/^\d+-/, ""))) ??
      null;
    const imagemUrl = row.imagem_url?.trim() || complemento?.imagemUrl || zipMatch?.imagemUrl || null;
    const rowExtra = row as Record<string, unknown>;
    const descricao = String(row.descricao ?? "").trim() ||
      String(rowExtra.resumo_catalogo ?? rowExtra.descricao_longa ?? "").trim() ||
      complemento?.descricao || zipMatch?.descricao || "";
    return enxugarItem({
      id: Number(row.id),
      slug: String(row.slug),
      lethItemId: row.leth_item_id ?? undefined,
      estiloId: zipMatch?.estiloId ?? null,
      nome: String(row.nome),
      categoria,
      raridade: (row.raridade ?? "comum") as Raridade,
      preco,
      estoque,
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
      descontoPct: Number(row.desconto_pct ?? 0),
      descontoEvento: descontoEvento > 0 ? descontoEvento : undefined,
      ativoCatalogo: Boolean(row.ativo),
      foraDeVenda: !aVenda,
      ativo: Boolean(row.ativo && aVenda && (!row.evento_id || eventoAtivoAgora)),
      tecnicasGerenciadas: Boolean(rowExtra.tecnicas_gerenciadas),
      // Pode ir para troca/venda entre players (flag da staff, migration 0053); sem a coluna, libera.
      negociavel: rowExtra.negociavel !== false,
      aspecto: zipMatch?.aspecto ?? null,
      gatilhos: zipMatch?.gatilhos,
      rank: zipMatch?.rank ?? null,
      requisito: zipMatch?.requisito ?? null,
      cor: zipMatch?.cor ?? null,
      totalGolpes: zipMatch?.totalGolpes,
      falhando: zipMatch?.falhando,
      falhas: zipMatch?.falhas,
      gifsFalhando: zipMatch?.gifsFalhando,
    });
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
      kanji: typeof ev.kanji === "string" ? ev.kanji : null,
      thumb: typeof ev.thumb === "string" ? ev.thumb : null,
      thumbImg: typeof ev.thumb_img === "string" ? ev.thumb_img : null,
    };
  });

  return { itens: itensBrutos, eventos, catalogoIndisponivel, leituraFalhou, ryoImagemUrl };
}


export type DetalhesItemLoja = Pick<ItemLoja, "id" | "descricaoLonga" | "notas" | "tecnicas">;

export async function carregarDetalhesItem(supabase: SupabaseClient, id: number, estiloId?: string | null): Promise<DetalhesItemLoja | null> {
  const colunas = `descricao_longa, ${NOTAS_SELECT}`;
  const atual = await supabase.from("itens").select(`${colunas}, ${TECNICAS_SELECT}`).eq("id", id).maybeSingle();
  const res = atual.error?.code === "42703"
    ? await supabase.from("itens").select(`${colunas}, ${TECNICAS_LEGADO}`).eq("id", id).maybeSingle()
    : atual;
  if (res.error || !res.data) return null;
  const row = res.data;
  const baseMidiaItem = process.env.NEXT_PUBLIC_SUPABASE_URL
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/item-midia/`
    : null;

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

  return { id, descricaoLonga: row.descricao_longa ?? (estiloId ? ESTILOS_POR_ID.get(estiloId)?.descricaoLonga : null), notas, tecnicas };
}
