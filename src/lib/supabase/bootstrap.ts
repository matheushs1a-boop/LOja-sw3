import "server-only";
import { cookies } from "next/headers";
import { createServerSupabase } from "@/lib/supabase/server";
import { normalizarCorHex } from "@/lib/tema/paleta";
import type {
  AbaTecnica,
  CargoUsuario,
  Categoria,
  CorNotaItem,
  EventoAgenda,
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
  StatTecnica,
  StatusNota,
  TecnicaItem,
  TipoPostMural,
  TipoTecnica,
  TransacaoRyo,
} from "@/types";

const VALID_CATS = new Set<Categoria>([
  "Armas",
  "Pergaminhos",
  "Jutsus",
  "Equipamentos",
  "Consumíveis",
]);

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
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function normalizarModo(m?: string | null): ModoTema {
  return m === "claro" || m === "sistema" || m === "escuro" ? m : "claro";
}

export function lerTemaCookieServer(): PreferenciasTema | undefined {
  try {
    const raw = cookies().get("sw3-tema")?.value;
    if (!raw) return undefined;
    const parsed = JSON.parse(decodeURIComponent(raw)) as {
      modo?: string;
      mode?: string;
      cor?: string;
      kana?: boolean;
    };
    return {
      mode: normalizarModo(parsed.modo ?? parsed.mode),
      cor: normalizarCorHex(parsed.cor),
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
 * Retorna `null` quando as variáveis públicas do Supabase ainda não estão configuradas
 * (permitindo prévia local com mocks sem quebrar o build).
 */
export async function carregarDadosIniciais(): Promise<InitialAppData | null> {
  if (!isSupabaseConfigured()) return null;

  try {
    const supabase = createServerSupabase();
    const temaCookie = lerTemaCookieServer();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const [itensRes, eventosRes, postsRes] = await Promise.all([
      supabase
        .from("itens")
        .select(
          `id, slug, nome, descricao, descricao_longa, raridade, preco, desconto_pct,
           estoque, limite_por_jogador, icone, imagem_url, ativo,
           categorias ( nome ),
           eventos ( nome, ativo, desconto_pct, inicio, fim ),
           item_notas ( id, rotulo, valor, cor, ordem, updated_at ),
           item_tecnicas ( id, aba, nome, tipo, descricao, midia_path, midia_tipo, tags, stats, ordem, updated_at )`,
        )
        .order("id", { ascending: true }),
      supabase
        .from("eventos")
        .select("id, nome, descricao, inicio, fim, desconto_pct, ativo")
        .order("inicio", { ascending: true }),
      supabase
        .from("mural_posts")
        .select("id, autor_id, tipo, titulo, texto, fixado, created_at")
        .eq("status", "publicado")
        .order("fixado", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

    const nowMs = Date.now();

    const itens: ItemLoja[] = (itensRes.data ?? []).map((row) => {
      const catRel = Array.isArray(row.categorias)
        ? row.categorias[0]
        : row.categorias;
      const evRel = Array.isArray(row.eventos) ? row.eventos[0] : row.eventos;

      const catNome = (catRel?.nome ?? "Armas") as Categoria;
      const categoria: Categoria = VALID_CATS.has(catNome) ? catNome : "Armas";
      const iconeRaw = (row.icone ?? "kunai") as IconeItemId;
      const icone: IconeItemId = VALID_ICONS.has(iconeRaw) ? iconeRaw : "kunai";

      const eventoAtivoAgora =
        evRel &&
        evRel.ativo &&
        new Date(evRel.inicio).getTime() <= nowMs &&
        new Date(evRel.fim).getTime() >= nowMs;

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

      const tecnicas: TecnicaItem[] = (row.item_tecnicas ?? [])
        .map((t) => {
          const midiaUrl = t.midia_path
            ? supabase.storage.from("item-midia").getPublicUrl(t.midia_path)
                .data.publicUrl
            : null;
          return {
            id: Number(t.id),
            aba: (t.aba ?? "base") as AbaTecnica,
            nome: String(t.nome),
            tipo: (t.tipo ?? "especial") as TipoTecnica,
            descricao: String(t.descricao),
            midiaUrl,
            midiaTipo: (t.midia_tipo as "imagem" | "video" | null) ?? null,
            tags: Array.isArray(t.tags) ? (t.tags as string[]) : [],
            stats: Array.isArray(t.stats) ? (t.stats as StatTecnica[]) : [],
            ordem: Number(t.ordem ?? 0),
            updatedAt: t.updated_at ?? undefined,
          };
        })
        .sort((a, b) => a.ordem - b.ordem || a.id - b.id);

      return {
        id: Number(row.id),
        slug: String(row.slug),
        nome: String(row.nome),
        categoria,
        raridade: (row.raridade ?? "comum") as Raridade,
        preco: Number(row.preco),
        estoque: row.estoque === null ? null : Number(row.estoque),
        limitePorJogador:
          row.limite_por_jogador === null
            ? null
            : Number(row.limite_por_jogador),
        eventoNome: evRel?.nome ?? null,
        icone,
        imagemUrl: row.imagem_url ?? null,
        descricao: String(row.descricao ?? ""),
        descricaoLonga: row.descricao_longa ?? null,
        descontoEvento: descontoEvento > 0 ? descontoEvento : undefined,
        ativo: Boolean(row.ativo),
        notas,
        tecnicas,
      };
    });

    const eventos: EventoAgenda[] = (eventosRes.data ?? []).map((ev) => {
      const inicioMs = new Date(ev.inicio).getTime();
      const fimMs = new Date(ev.fim).getTime();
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
        fimIso: ev.fim ?? null,
      };
    });

    // Mapa público de autores (via view perfis_publicos)
    const autorIds = Array.from(
      new Set((postsRes.data ?? []).map((p) => p.autor_id).filter(Boolean)),
    );
    const autoresMap = new Map<string, string>();
    if (autorIds.length > 0) {
      const { data: pubPerfis } = await supabase
        .from("perfis_publicos")
        .select("id, nome_ninja, discord_username")
        .in("id", autorIds);
      for (const pf of pubPerfis ?? []) {
        autoresMap.set(
          String(pf.id),
          pf.discord_username ? `@${pf.discord_username}` : String(pf.nome_ninja),
        );
      }
    }

    const posts: PostMuralItem[] = (postsRes.data ?? []).map((p) => ({
      id: String(p.id),
      tipo: (p.tipo ?? "venda") as TipoPostMural,
      titulo: String(p.titulo),
      texto: String(p.texto),
      autor: autoresMap.get(String(p.autor_id)) ?? "Ninja",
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

    if (user) {
      const { data: meuPerfil } = await supabase
        .from("profiles")
        .select(
          "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, ryo, cargo, tema_modo, tema_cor",
        )
        .eq("id", user.id)
        .maybeSingle();

      if (meuPerfil) {
        const cargo = (meuPerfil.cargo ?? "jogador") as CargoUsuario;
        usuarioAtual = {
          id: String(meuPerfil.id),
          nome: String(meuPerfil.nome_ninja),
          usuario: meuPerfil.discord_username
            ? `@${meuPerfil.discord_username}`
            : "@ninja",
          avatarUrl: meuPerfil.avatar_url ?? null,
          vila: String(meuPerfil.vila ?? "Aldeia da Folha Oculta"),
          cla: meuPerfil.cla ?? null,
          rank: String(meuPerfil.rank ?? "Genin"),
          cargo,
          ryo: Number(meuPerfil.ryo ?? 0),
          notas: [],
        };

        temaInicial = {
          mode: normalizarModo(meuPerfil.tema_modo),
          cor: normalizarCorHex(meuPerfil.tema_cor),
        };

        const [invRes, txRes] = await Promise.all([
          supabase
            .from("inventario")
            .select("item_id, quantidade, itens ( nome, raridade, icone )")
            .eq("jogador_id", user.id),
          supabase
            .from("ryo_transacoes")
            .select("id, valor, motivo, created_at")
            .eq("jogador_id", user.id)
            .order("created_at", { ascending: false })
            .limit(40),
        ]);

        inventario = (invRes.data ?? []).map((row) => {
          const it = Array.isArray(row.itens) ? row.itens[0] : row.itens;
          const ic = (it?.icone ?? "kunai") as IconeItemId;
          return {
            id: `inv-${row.item_id}`,
            nome: String(it?.nome ?? "Item"),
            raridade: (it?.raridade ?? "comum") as Raridade,
            icone: VALID_ICONS.has(ic) ? ic : "kunai",
            quantidade: Number(row.quantidade),
          };
        });

        extrato = (txRes.data ?? []).map((tx) => ({
          id: String(tx.id),
          data: formatarDataBr(tx.created_at),
          descricao: String(tx.motivo),
          valor: Number(tx.valor),
        }));

        if (cargo === "admin" || cargo === "dono") {
          const inicioHoje = new Date();
          inicioHoje.setHours(0, 0, 0, 0);

          const [perfisRes, notasRes, logRes, vendasRes] = await Promise.all([
            supabase
              .from("profiles")
              .select(
                "id, nome_ninja, discord_username, avatar_url, vila, cla, rank, ryo, cargo",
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
              .limit(50),
            supabase
              .from("compras")
              .select("id", { count: "exact", head: true })
              .gte("created_at", inicioHoje.toISOString()),
          ]);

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
            ryo: Number(pf.ryo ?? 0),
            notas: notasPorJogador.get(String(pf.id)) ?? [],
          }));

          auditoria = (logRes.data ?? []).map((l) => ({
            id: String(l.id),
            horario: formatarDataBr(l.created_at),
            staff: l.ator_id
              ? (nomesStaff.get(String(l.ator_id)) ?? "Staff")
              : "Sistema",
            acao: `${l.acao}${l.alvo_tabela ? ` em ${l.alvo_tabela}` : ""}${l.alvo_id ? ` #${l.alvo_id}` : ""}`,
            valorAnterior: l.dados_antes ? JSON.stringify(l.dados_antes) : "—",
            valorNovo: l.dados_depois ? JSON.stringify(l.dados_depois) : "—",
          }));
        }
      }
    }

    return {
      modoSupabase: true,
      autenticado: Boolean(user && usuarioAtual),
      usuarioAtual,
      itens,
      inventario,
      extrato,
      posts,
      jogadores,
      auditoria,
      eventos,
      vendasHoje,
      temaInicial,
    };
  } catch {
    return null;
  }
}
