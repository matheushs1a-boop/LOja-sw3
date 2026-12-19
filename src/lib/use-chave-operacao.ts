import { useMemo, useRef } from "react";
import { criarChaveIdempotencia } from "@/lib/idempotencia";

/**
 * Chave única por operação (regra S4): repetir o MESMO envio depois de uma falha reaproveita
 * a chave, e o banco devolve o resultado já gravado. Depois do sucesso, chame `concluir()`.
 */
export function useChaveOperacao() {
  const atual = useRef<{ conteudo: string; chave: string } | null>(null);
  return useMemo(
    () => ({
      para(...dados: unknown[]): string {
        const conteudo = JSON.stringify(dados);
        if (atual.current?.conteudo !== conteudo) atual.current = { conteudo, chave: criarChaveIdempotencia() };
        return atual.current.chave;
      },
      concluir() {
        atual.current = null;
      },
    }),
    [],
  );
}
