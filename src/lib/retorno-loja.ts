let destinoAbertoPelaVitrine: string | undefined;

export function registrarAberturaNaLoja(destino: string) {
  destinoAbertoPelaVitrine = destino;
}

export function podeVoltarPeloHistoricoDaLoja(): boolean {
  // Só marcamos navegações iniciadas por um card da vitrine na aba atual.
  return destinoAbertoPelaVitrine === window.location.pathname + window.location.search;
}
