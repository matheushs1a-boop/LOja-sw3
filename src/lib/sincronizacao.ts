import type { InitialAppData, ItemLoja } from "@/types";

export const INTERVALO_SYNC_MS = 60_000;
/** Menor intervalo entre duas leituras disparadas por avisos do Realtime. */
export const PAUSA_MINIMA_SYNC_MS = 2_000;

/**
 * Junta os dados novos aos que já estão na tela, mantendo a MESMA referência do que não mudou
 * (efeitos e formulários que dependem dela não são reiniciados à toa).
 * O tema fica de fora: é escolhido na tela e salvo com atraso.
 */
export function mesclarDados(atual: InitialAppData, novo: InitialAppData): InitialAppData {
  // Sessão caiu ou trocou: não mistura contas; a próxima navegação completa resolve.
  if (
    atual.autenticado !== novo.autenticado ||
    atual.usuarioAtual?.id !== novo.usuarioAtual?.id
  ) {
    return atual;
  }
  const saida: Record<string, unknown> = { ...novo, temaInicial: atual.temaInicial };
  const antes = atual as unknown as Record<string, unknown>;
  let mudou = false;
  for (const chave of Object.keys(saida)) {
    if (antes[chave] === saida[chave]) continue;
    const iguais = JSON.stringify(antes[chave]) === JSON.stringify(saida[chave]);
    if (iguais) saida[chave] = antes[chave];
    else mudou = true;
  }
  // `garganta` agrupa duas partes independentes.
  const g = novo.garganta;
  const gAntes = atual.garganta;
  if (g && gAntes && saida.garganta !== gAntes) {
    saida.garganta = {
      ...g,
      config: JSON.stringify(g.config) === JSON.stringify(gAntes.config) ? gAntes.config : g.config,
      itens: JSON.stringify(g.itens) === JSON.stringify(gAntes.itens) ? gAntes.itens : g.itens,
    };
  }
  return mudou ? (saida as unknown as InitialAppData) : atual;
}

/** Quanto tempo uma página já vista volta na hora pelo cache do navegador (igual a
 *  experimental.staleTimes.dynamic no next.config.mjs). Depois disso ela é buscada de novo. */
export const CACHE_PAGINA_MS = 30_000;
export interface LinhaVitrine {
  item_id: number;
  valor: number | string;
  quantidade: number;
  a_venda: boolean;
}

export function dadosVitrine(linha?: LinhaVitrine) {
  const valor = Number(linha?.valor ?? 0);
  return {
    preco: Number.isFinite(valor) ? Math.max(0, valor) : 0,
    estoque: linha ? Math.max(0, Number(linha.quantidade)) : 0,
    aVenda: Boolean(linha?.a_venda),
  };
}

export function idsEstoque(valor: unknown): number[] | null {
  if (!Array.isArray(valor) || !valor.length || valor.length > 64
    || !valor.every((id) => Number.isSafeInteger(id) && id > 0)) return null;
  return [...new Set<number>(valor)].sort((a, b) => a - b);
}

export function atualizarVitrine(atual: InitialAppData, linhas: LinhaVitrine[], somente?: readonly number[]): ItemLoja[] {
  const selecionados = somente && new Set(somente);
  const estoquePorItem = new Map(linhas.map((linha) => [Number(linha.item_id), linha]));
  const eventosPorId = new Map(atual.eventos.map((evento) => [Number(evento.id), evento]));
  const agora = Date.now();

  return atual.itens.map((item) => {
    if (item.ativoCatalogo === undefined || (selecionados && !selecionados.has(item.id))) return item;
    const { preco, estoque, aVenda } = dadosVitrine(estoquePorItem.get(item.id));
    const evento = item.eventoId ? eventosPorId.get(item.eventoId) : undefined;
    const eventoAtivo = Boolean(evento?.habilitado)
      && Date.parse(evento?.inicioIso ?? "") <= agora
      && Date.parse(evento?.fimIso ?? "") > agora;
    const ativo = item.ativoCatalogo && aVenda && (!item.eventoId || eventoAtivo);
    const desconto = Math.max(item.descontoPct ?? 0, eventoAtivo ? (evento?.descontoPct ?? 0) : 0);
    const descontoEvento = desconto > 0 ? desconto : undefined;
    if (item.preco === preco && item.estoque === estoque && item.ativo === ativo && Boolean(item.foraDeVenda) === !aVenda && item.descontoEvento === descontoEvento) return item;
    return { ...item, preco, estoque, ativo, foraDeVenda: !aVenda, descontoEvento };
  });
}
