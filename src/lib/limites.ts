/**
 * Fonte única dos limites de caracteres dos campos da Loja SW3.
 * Alinhada aos CHECKs das migrations SQL (supabase/migrations/*.sql).
 * Usada nas validações Zod e nos atributos minLength/maxLength do HTML.
 */
export const LIMITES = {
  NOME_NINJA: { min: 2, max: 40 },
  MOTIVO_AJUSTE_RYO: { min: 3, max: 200 },
  NOTA_STAFF: { min: 3, max: 300 },
  TITULO_MURAL: { min: 3, max: 60 },
  TEXTO_MURAL: { min: 3, max: 400 },
  RELATO_MISSAO: { min: 0, max: 600 },
  MOTIVO_REJEICAO_MISSAO: { min: 3, max: 200 },
  DESCRICAO_LONGA_ITEM: { min: 0, max: 8000 },
  QUANTIDADE_COMPRA: { min: 1, max: 99 },
  CUPOM_CODIGO: { min: 3, max: 24 },
  LIMIAR_CONTADOR: 0.8,
} as const;

export function deveExibirContador(atual: number, max: number): boolean {
  return max > 0 && atual >= Math.floor(max * LIMITES.LIMIAR_CONTADOR);
}
