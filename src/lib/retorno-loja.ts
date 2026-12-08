let ultimaNavegacao: { destino: string; tamanhoHistorico: number } | undefined;

export function registrarAberturaNaLoja(destino: string) {
  ultimaNavegacao = { destino, tamanhoHistorico: window.history.length };
}

export function podeVoltarPeloHistoricoDaLoja(): boolean {
  const atual = window.location.pathname + window.location.search;
  return ultimaNavegacao?.destino === atual
    && window.history.length === ultimaNavegacao.tamanhoHistorico + 1;
}
