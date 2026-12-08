import type { InitialAppData } from "@/types";

export const INTERVALO_SYNC_MS = 30_000;
/** Menor intervalo entre duas leituras disparadas por avisos do Realtime. */
export const PAUSA_MINIMA_SYNC_MS = 1_000;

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
