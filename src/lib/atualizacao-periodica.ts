/**
 * Atualização automática que respeita o orçamento de consumo (REGRAS §3 / E7 do CONTEXTO):
 * - intervalo de no mínimo 60 s;
 * - nada roda com a aba oculta;
 * - ao voltar para a aba, só atualiza se a última leitura já passou do intervalo.
 * Devolve a função que desliga tudo (use no retorno do useEffect).
 */
export const INTERVALO_MINIMO_MS = 60_000;

export function atualizarPeriodicamente(
  atualizar: () => void | Promise<unknown>,
  intervaloMs: number,
  { imediato = true }: { imediato?: boolean } = {},
): () => void {
  const intervalo = Math.max(INTERVALO_MINIMO_MS, intervaloMs);
  let ultima = 0;
  const rodar = () => {
    if (document.visibilityState !== "visible") return;
    ultima = Date.now();
    try {
      const r = atualizar();
      if (r && typeof (r as Promise<unknown>).catch === "function") (r as Promise<unknown>).catch(() => {});
    } catch {
      // Falha numa leitura não pode derrubar o ciclo: a próxima tenta de novo.
    }
  };
  const aoVoltar = () => {
    if (document.visibilityState === "visible" && Date.now() - ultima >= intervalo) rodar();
  };
  if (imediato) rodar();
  else ultima = Date.now();
  const timer = window.setInterval(() => {
    if (Date.now() - ultima >= intervalo - 1_000) rodar();
  }, intervalo);
  document.addEventListener("visibilitychange", aoVoltar);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", aoVoltar);
  };
}
