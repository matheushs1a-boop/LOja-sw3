/**
 * Frases escritas nas paredes do Mercado Negro (aparecem sob a lanterna).
 *
 * Para adicionar ou tirar frases, edite a lista abaixo: curtas, em minúsculas,
 * no tom de sussurro, ameaça ou aviso. A cada visita o site sorteia algumas,
 * evitando repetir as da visita anterior (guardadas no localStorage).
 */
export const FRASES_PAREDE: readonly string[] = [
  "ele está vendo",
  "não compre",
  "você não devia estar aqui",
  "a tinta lembra seu nome",
  "não vire para trás",
  "não fique parado no escuro",
  "ele conta seus passos",
  "o preço não é só moeda",
  "quem entrou não saiu",
  "as paredes respiram",
  "feche os olhos devagar",
  "ele já sabe o que você quer",
  "não responda se chamarem",
  "tem alguém atrás da prateleira",
  "você já pagou antes",
  "não leia em voz alta",
  "a fenda está com fome",
  "seu reflexo ficou aqui",
  "ninguém te viu entrar",
  "não toque no que sussurra",
  "ele sorri quando você compra",
  "conte os olhos. falta um",
  "a luz mente",
  "mais perto",
  "o escuro tem dentes",
  "aqui o tempo não passa",
  "devolva o que levou",
  "ele está atrás de você",
  "não pisque",
  "a saída fica mais longe",
  "você ouviu isso também?",
  "volte antes que lembre",
  "nada aqui é de graça",
  "ele gosta de você",
] as const;

export const CHAVE_FRASES_ULTIMAS = "sw3-garganta-frases-v1";

export interface FraseNaParede {
  id: string;
  txt: string;
  /** % da tela. Lado direito usa `right`, para a frase nunca vazar da borda. */
  top: number;
  left?: number;
  right?: number;
  /** índice da faixa usada (para a troca achar uma faixa livre) */
  faixa: number;
  rot: number;
  opacidade: number;
  /** atraso da tinta aparecendo (s) */
  atraso: number;
}

/**
 * Faixas onde as frases podem ficar sem cobrir a coluna central (vitrine e criatura):
 * margens esquerda e direita da tela. Cada faixa recebe no máximo uma frase.
 */
const FAIXAS: { top: [number, number]; left: [number, number] }[] = [
  { top: [10, 22], left: [2, 14] },
  { top: [28, 40], left: [1, 12] },
  { top: [46, 58], left: [3, 15] },
  { top: [64, 76], left: [1, 12] },
  { top: [80, 90], left: [4, 16] },
  { top: [12, 24], left: [76, 86] },
  { top: [30, 42], left: [78, 88] },
  { top: [48, 60], left: [75, 85] },
  { top: [66, 78], left: [77, 87] },
  { top: [82, 91], left: [74, 84] },
];

const entre = (a: number, b: number) => a + Math.random() * (b - a);

function lerUltimas(): string[] {
  try {
    const bruto = window.localStorage.getItem(CHAVE_FRASES_ULTIMAS);
    const lista = bruto ? (JSON.parse(bruto) as unknown) : [];
    return Array.isArray(lista) ? lista.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function guardarUltimas(lista: string[]) {
  try {
    window.localStorage.setItem(CHAVE_FRASES_ULTIMAS, JSON.stringify(lista));
  } catch {
    // modo privado ou armazenamento cheio: só não lembra
  }
}

/** Embaralha (Fisher–Yates) sem mexer na lista original. */
function embaralhar<T>(lista: readonly T[]): T[] {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Sorteia as frases desta visita, fora das usadas na visita anterior. */
export function sortearFrasesDaVisita(qtd: number): FraseNaParede[] {
  const ultimas = new Set(lerUltimas());
  const novas = embaralhar(FRASES_PAREDE.filter((f) => !ultimas.has(f)));
  const escolhidas = (novas.length >= qtd ? novas : [...novas, ...embaralhar([...ultimas])]).slice(0, qtd);
  guardarUltimas(escolhidas);
  const faixas = embaralhar(FAIXAS.map((_, i) => i));
  return escolhidas.map((txt, i) => posicionar(txt, faixas[i % faixas.length], i));
}

function posicionar(txt: string, idx: number, i: number): FraseNaParede {
  const faixa = FAIXAS[idx];
  const x = entre(...faixa.left);
  return {
    id: `${txt}-${Math.random().toString(36).slice(2, 7)}`,
    txt,
    faixa: idx,
    top: entre(...faixa.top),
    ...(x > 50 ? { right: 100 - x - 10 } : { left: x }),
    rot: entre(-11, 11),
    opacidade: entre(0.62, 0.95),
    atraso: 0.4 + i * 0.55 + Math.random() * 0.6,
  };
}

/** Troca uma frase: some de onde estava e surge outra, em outra faixa livre. */
export function trocarUmaFrase(atuais: FraseNaParede[]): FraseNaParede[] {
  if (atuais.length === 0) return atuais;
  const usadas = new Set(atuais.map((f) => f.txt));
  const candidatas = FRASES_PAREDE.filter((f) => !usadas.has(f));
  if (candidatas.length === 0) return atuais;
  const sai = Math.floor(Math.random() * atuais.length);
  const ocupadas = new Set(atuais.map((f) => f.faixa));
  const livres = FAIXAS.map((_, i) => i).filter((i) => !ocupadas.has(i));
  const faixa = livres[Math.floor(Math.random() * livres.length)] ?? atuais[sai].faixa;
  const nova = posicionar(candidatas[Math.floor(Math.random() * candidatas.length)], faixa, 0);
  nova.atraso = 0.2;
  return atuais.map((f, i) => (i === sai ? nova : f));
}
