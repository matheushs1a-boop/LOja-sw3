import { getStaffContext } from "@/lib/supabase/staff";
import { raridadeValida, type LootboxTipo, type PremioLootbox, type TipoPremioLootbox } from "@/lib/lootbox";
import { normalizarExtras } from "@/lib/recompensas";
import { PainelRecompensas, type Abertura, type Entrega, type GrupoParticipantes, type LootboxComPremios } from "./PainelRecompensas";

export const dynamic = "force-dynamic";

const NAO_ATIVADO = ["42P01", "PGRST205", "PGRST202"];

export default async function RecompensasPage() {
  const { supabase } = await getStaffContext();
  if (!supabase) return null; // o layout já redireciona

  const [tipos, premios, entregas, aberturas, combates, missoes] = await Promise.all([
    supabase
      .from("lootbox_tipos")
      .select("id, nome, descricao, cor, raridade, esferas, limite_por_jogador, limite_global, ativa, valida_ate")
      .order("id"),
    supabase
      .from("lootbox_premios")
      .select("lootbox_id, tipo, item_id, nome, qtd_min, qtd_max, raridade, peso")
      .order("ordem"),
    supabase.from("recompensas_entregas").select("id, jogador_id, autor_id, origem, motivo, recompensas, resultado, criado_em").order("criado_em", { ascending: false }).limit(400),
    supabase.from("lootbox_jogador").select("id, jogador_id, lootbox_id, origem, aberta_em, resultado").not("aberta_em", "is", null).order("aberta_em", { ascending: false }).limit(300),
    supabase.from("combates").select("id, boss_nome, status, aberto_em, missoes(titulo), combate_participantes(jogador_id)").order("aberto_em", { ascending: false }).limit(20),
    supabase.from("missoes_jogador").select("missao_id, jogador_id, status, missoes(titulo)").in("status", ["concluida", "aguardando", "em_andamento"]).order("missao_id", { ascending: false }).limit(2000),
  ]);
  const erroLoot = tipos.error ?? premios.error ?? entregas.error ?? aberturas.error;
  const naoAtivado = Boolean(erroLoot && NAO_ATIVADO.includes(erroLoot.code ?? ""));

  const premiosPorTipo = new Map<number, PremioLootbox[]>();
  for (const p of premios.data ?? []) {
    const lista = premiosPorTipo.get(Number(p.lootbox_id)) ?? [];
    lista.push({
      tipo: p.tipo as TipoPremioLootbox,
      itemId: p.item_id == null ? null : Number(p.item_id),
      nome: String(p.nome ?? ""),
      qtdMin: Number(p.qtd_min),
      qtdMax: Number(p.qtd_max),
      raridade: raridadeValida(p.raridade),
      peso: Number(p.peso),
    });
    premiosPorTipo.set(Number(p.lootbox_id), lista);
  }
  const lootboxes: LootboxComPremios[] = (tipos.data ?? []).map((t) => ({
    id: Number(t.id),
    nome: String(t.nome),
    descricao: String(t.descricao ?? ""),
    cor: String(t.cor),
    raridade: raridadeValida(t.raridade),
    esferas: Number(t.esferas),
    limitePorJogador: t.limite_por_jogador == null ? null : Number(t.limite_por_jogador),
    limiteGlobal: t.limite_global == null ? null : Number(t.limite_global),
    ativa: Boolean(t.ativa),
    validaAte: (t.valida_ate as string | null) ?? null,
    premios: premiosPorTipo.get(Number(t.id)) ?? [],
  })) satisfies (LootboxTipo & { premios: PremioLootbox[] })[];

  const titulo = (rel: unknown) => {
    const r = (Array.isArray(rel) ? rel[0] : rel) as { titulo?: string } | null;
    return r?.titulo ?? "Missão";
  };

  const grupos: GrupoParticipantes[] = [];
  for (const c of combates.data ?? []) {
    const ids = ((c.combate_participantes ?? []) as { jogador_id: string }[]).map((p) => p.jogador_id);
    if (!ids.length) continue;
    grupos.push({
      chave: `c${c.id}`,
      rotulo: `Combate: ${titulo(c.missoes)} — ${c.boss_nome}${c.status === "encerrado" ? "" : " (em andamento)"}`,
      jogadores: ids,
    });
  }
  const porMissao = new Map<number, { rotulo: string; jogadores: Set<string> }>();
  for (const m of missoes.data ?? []) {
    const id = Number(m.missao_id);
    if (!porMissao.has(id)) porMissao.set(id, { rotulo: `Missão: ${titulo(m.missoes)}`, jogadores: new Set() });
    porMissao.get(id)!.jogadores.add(String(m.jogador_id));
  }
  for (const [id, g] of [...porMissao].slice(0, 30)) {
    grupos.push({ chave: `m${id}`, rotulo: g.rotulo, jogadores: [...g.jogadores] });
  }

  const nomeLootbox = new Map(lootboxes.map((l) => [l.id, l.nome]));

  return (
    <PainelRecompensas
      erro={erroLoot ? (naoAtivado ? "nao_ativado" : "falha") : null}
      lootboxes={lootboxes}
      grupos={grupos}
      entregas={(entregas.data ?? []).map((e) => ({
        id: Number(e.id),
        jogadorId: String(e.jogador_id),
        autorId: (e.autor_id as string | null) ?? null,
        origem: String(e.origem),
        motivo: String(e.motivo),
        recompensas: normalizarExtras(e.recompensas, 20),
        pendentes: Array.isArray((e.resultado as { pendentes?: unknown[] } | null)?.pendentes)
          ? ((e.resultado as { pendentes: unknown[] }).pendentes.length)
          : 0,
        em: String(e.criado_em),
      })) satisfies Entrega[]}
      aberturas={(aberturas.data ?? []).map((a) => {
        const r = (a.resultado ?? {}) as { esferas?: unknown[] };
        return {
          id: Number(a.id),
          jogadorId: String(a.jogador_id),
          lootbox: nomeLootbox.get(Number(a.lootbox_id)) ?? "Lootbox",
          origem: String(a.origem),
          em: String(a.aberta_em),
          premios: (Array.isArray(r.esferas) ? r.esferas : []).map((p) => {
            const x = (p ?? {}) as Record<string, unknown>;
            return {
              tipo: String(x.tipo) as TipoPremioLootbox,
              valor: Number(x.valor) || 1,
              nome: String(x.nome ?? x.tipo),
              raridade: raridadeValida(x.raridade),
            };
          }),
        };
      }) satisfies Abertura[]}
    />
  );
}
