/**
 * Contrato de erro do banco (supabase/README.md, "Erros"):
 * as RPCs fazem `raise exception '<codigo>' using detail = '<frase em pt-BR>'`.
 * Para o PostgREST isso chega como error.message = código, error.details = frase.
 */
export type Resultado<T> = { ok: true; data: T } | { ok: false; campo?: string; mensagem: string };

interface ErroPostgrest {
  code?: string;
  message?: string;
  details?: string | null;
}

export function mensagemDoErro(error: ErroPostgrest, padrao: string): string {
  if (error.code === "23503") return "Há registros ligados a isto. Desative em vez de excluir.";
  if (error.code === "23514") return "Valor fora do permitido.";
  if (error.code === "42501") return "Você não tem permissão para fazer isso.";
  if (error.code === "P0001" && error.details) return error.details;
  return padrao;
}
