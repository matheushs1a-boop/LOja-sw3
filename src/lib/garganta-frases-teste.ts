/**
 * Banco de frases nas paredes do Mercado Negro ("A Garganta · SW3") — MODO TESTE.
 *
 * - 36 frases originais em minúsculas no mesmo tom (sussurros, ameaças, avisos).
 * - Sorteia frases diferentes a cada visita evitando repetir a seleção anterior (localStorage com try/catch).
 * - Zonas periféricas seguras para nunca sobrepor o conteúdo central nem perder legibilidade.
 */

export const FRASES_PAREDES_PADRAO: readonly string[] = [
  "ele está vendo",
  "não vire para trás",
  "não compre",
  "a tinta lembra seu nome",
  "não fique parado no escuro",
  "você não devia estar aqui",
  "os olhos contam quantas vezes você pisca",
  "algo respirou perto da sua tela",
  "o preço nunca é só moeda",
  "a fenda já fechou atrás de você",
  "ninguém sai daqui igual entrou",
  "não encare o centro por muito tempo",
  "eles ouviram o seu clique",
  "a sombra atrás do card se mexeu",
  "seu saldo também tem dono",
  "não leia o que está borrado",
  "ele conhece a sua voz",
  "a parede estava vazia há um segundo",
  "fica mais um pouco no escuro",
  "o abismo guarda recibo de tudo",
  "há mais olhos do que itens",
  "você voltou por vontade própria?",
  "não toque no que ainda respira",
  "a rachadura lembra o caminho de volta",
  "algo sorriu quando você abriu a loja",
  "as bordas estão mais perto agora",
  "não confie no número do estoque",
  "ele espera você soltar o mouse",
  "o silêncio aqui tem peso",
  "ninguém viu você entrar",
  "a tinta escorre para cima",
  "feche os olhos antes que ele chegue",
  "este item escolheu você primeiro",
  "não responda se ouvir seu nome",
  "o último cliente ainda está aqui",
  "a escuridão não pisca",
];

const CHAVE_ULTIMA_SELECAO = "sw3-garganta-paredes-ultimas-v1";
const CHAVE_FRASES_STAFF_TESTE = "sw3-garganta-frases-staff-teste-v1";

export interface ZonaParede {
  id: string;
  topPct: number;
  leftPct?: number;
  rightPct?: number;
  alinhar: "left" | "right";
}

/** Zonas seguras nas margens/cantos (longe da coluna central de cards e do título). */
export const ZONAS_PAREDE_SEGURAS: readonly ZonaParede[] = [
  { id: "z1", topPct: 12, leftPct: 2, alinhar: "left" },
  { id: "z2", topPct: 14, rightPct: 2, alinhar: "right" },
  { id: "z3", topPct: 29, leftPct: 1.5, alinhar: "left" },
  { id: "z4", topPct: 33, rightPct: 1.5, alinhar: "right" },
  { id: "z5", topPct: 50, leftPct: 1.5, alinhar: "left" },
  { id: "z6", topPct: 54, rightPct: 1.5, alinhar: "right" },
  { id: "z7", topPct: 71, leftPct: 2, alinhar: "left" },
  { id: "z8", topPct: 75, rightPct: 2, alinhar: "right" },
  { id: "z9", topPct: 87, leftPct: 3, alinhar: "left" },
  { id: "z10", topPct: 88, rightPct: 3, alinhar: "right" },
];

export interface FraseParedeAtiva {
  chave: string;
  zonaId: string;
  texto: string;
  topPct: number;
  leftPct?: number;
  rightPct?: number;
  alinhar: "left" | "right";
  rotDeg: number;
  opacidade: number;
  atrasoMs: number;
  saindo?: boolean;
}

function embaralhar<T>(arr: readonly T[]): T[] {
  const copia = [...arr];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

export function carregarFrasesCustomTeste(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CHAVE_FRASES_STAFF_TESTE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string" && x.trim().length >= 3)
      .map((x) => x.trim().toLowerCase().slice(0, 90));
  } catch {
    return [];
  }
}

export function salvarFrasesCustomTeste(lista: string[]): void {
  if (typeof window === "undefined") return;
  try {
    const limpas = [...new Set(lista.map((x) => x.trim().toLowerCase().slice(0, 90)).filter((x) => x.length >= 3))];
    window.localStorage.setItem(CHAVE_FRASES_STAFF_TESTE, JSON.stringify(limpas));
  } catch {
    // ignore storage errors
  }
}

export function montarPoolFrases(extrasStaff: readonly string[] = []): string[] {
  const unicas = new Set<string>();
  for (const f of extrasStaff) {
    const limpa = f.trim().toLowerCase();
    if (limpa.length >= 3) unicas.add(limpa);
  }
  for (const f of FRASES_PAREDES_PADRAO) {
    unicas.add(f);
  }
  return Array.from(unicas);
}

function lerUltimaSelecao(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(CHAVE_ULTIMA_SELECAO);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === "string"));
  } catch {
    return new Set();
  }
}

function guardarUltimaSelecao(frases: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHAVE_ULTIMA_SELECAO, JSON.stringify(frases));
  } catch {
    // ignore storage errors
  }
}

export function criarFraseEmZona(
  zona: ZonaParede,
  texto: string,
  seq: number,
  atrasoMs: number,
): FraseParedeAtiva {
  const jitterTop = (Math.random() - 0.5) * 4.5;
  const jitterSide = Math.random() * 2.2;
  const rotDeg = Number(((Math.random() - 0.5) * 20).toFixed(1));
  const opacidade = Number((0.32 + Math.random() * 0.28).toFixed(2));
  return {
    chave: `fp-${seq}-${zona.id}`,
    zonaId: zona.id,
    texto,
    topPct: Math.max(8, Math.min(91, Number((zona.topPct + jitterTop).toFixed(1)))),
    leftPct: zona.leftPct !== undefined ? Number((zona.leftPct + jitterSide).toFixed(1)) : undefined,
    rightPct: zona.rightPct !== undefined ? Number((zona.rightPct + jitterSide).toFixed(1)) : undefined,
    alinhar: zona.alinhar,
    rotDeg,
    opacidade,
    atrasoMs,
  };
}

/**
 * Sorteia `qtd` frases para a visita atual, evitando repetir a seleção anterior.
 */
export function sortearFrasesVisita(pool: readonly string[], qtd: number): FraseParedeAtiva[] {
  const anteriores = lerUltimaSelecao();
  const frescas = embaralhar(pool.filter((f) => !anteriores.has(f)));
  const reserva = embaralhar(pool.filter((f) => anteriores.has(f)));
  const escolhidas = [...frescas, ...reserva].slice(0, Math.max(1, Math.min(qtd, ZONAS_PAREDE_SEGURAS.length)));

  guardarUltimaSelecao(escolhidas);

  const zonas = embaralhar(ZONAS_PAREDE_SEGURAS).slice(0, escolhidas.length);
  return escolhidas.map((texto, idx) => criarFraseEmZona(zonas[idx], texto, idx + 1, idx * 240));
}
