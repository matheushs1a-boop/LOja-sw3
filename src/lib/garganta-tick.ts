/**
 * Ponte entre o loop único da Garganta (GargantaHorrorLayer) e quem precisa de um tick
 * por frame (ex.: a fenda viva). Assim a página não abre um segundo requestAnimationFrame.
 */
type Ouvinte = (agoraMs: number) => void;

const ouvintes = new Set<Ouvinte>();

/** Ponto da fenda na tela (coordenadas do viewport) para os olhos da criatura olharem. */
export interface AlvoFenda {
  x: number;
  y: number;
  /** 0 = ignora a fenda; 1 = olha só para ela. */
  forca: number;
}

let alvoFenda: AlvoFenda | null = null;

export function assinarTickGarganta(fn: Ouvinte): () => void {
  ouvintes.add(fn);
  return () => {
    ouvintes.delete(fn);
  };
}

export function emitirTickGarganta(agoraMs: number): void {
  for (const fn of ouvintes) fn(agoraMs);
}

export function definirAlvoFenda(alvo: AlvoFenda | null): void {
  alvoFenda = alvo;
}

export function lerAlvoFenda(): AlvoFenda | null {
  return alvoFenda;
}
