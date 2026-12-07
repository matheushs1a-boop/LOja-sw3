import type {
  GargantaAbaAlvo,
  GargantaConfig,
  GargantaDiscrecao,
  GargantaEfeitoTexto,
  GargantaIntensidade,
  GargantaItem,
  GargantaMoeda,
  Raridade,
} from "@/types";

export const CHAVE_GARGANTA_DENTRO = "sw3-garganta-dentro-v1";

/**
 * True só quando o erro do Supabase indica tabela/função inexistente
 * (migration da Garganta não aplicada). Outros erros são temporários.
 */
export function ehTabelaOuFuncaoAusente(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function")
  );
}

export const ABAS_GARGANTA: { valor: GargantaAbaAlvo; rotulo: string; dica: string }[] = [
  { valor: "/loja", rotulo: "Loja", dica: "Escondida entre as prateleiras da vitrine" },
  { valor: "/eventos", rotulo: "Eventos", dica: "Escondida no calendário de festivais" },
  { valor: "/mural", rotulo: "Mural", dica: "Rasgada atrás dos avisos dos shinobis" },
  { valor: "/perfil", rotulo: "Meu ninja", dica: "Observando silenciosamente na ficha ninja" },
  { valor: "/ajustes", rotulo: "Ajustes", dica: "Escondida nas sombras das preferências" },
];

export const ABAS_GARGANTA_SET = new Set<string>(ABAS_GARGANTA.map((a) => a.valor));

export const DISCRECAO_META: Record<
  GargantaDiscrecao,
  { rotulo: string; descricao: string }
> = {
  sutil: {
    rotulo: "Sutil (Bem escondida)",
    descricao: "Fenda estreita e discreta — só quem procura com atenção acha.",
  },
  media: {
    rotulo: "Média (Padrão)",
    descricao: "Rachadura visível nas bordas com leve pulsação sombria.",
  },
  visivel: {
    rotulo: "Visível (Aberta)",
    descricao: "Rasgo grande e agitado no espaço, fácil de notar na aba.",
  },
};

export const INTENSIDADE_META: Record<
  GargantaIntensidade,
  { rotulo: string; descricao: string }
> = {
  perturbador: {
    rotulo: "Perturbador",
    descricao: "Preto e branco frio, poucos olhos e tremor suave.",
  },
  pesadelo: {
    rotulo: "Pesadelo",
    descricao: "Olhos perseguindo o cursor, sombras espreitando e falhas constantes.",
  },
  abismo: {
    rotulo: "Abismo Total",
    descricao: "Caos máximo: múltiplos olhos, flashes invertidos, manchas e ruído intenso.",
  },
};

export const EFEITO_TEXTO_META: Record<
  GargantaEfeitoTexto,
  { rotulo: string; descricao: string }
> = {
  normal: {
    rotulo: "Normal (P&B)",
    descricao: "Texto legível na estética sombria em preto e branco.",
  },
  borrado: {
    rotulo: "Borrado / Falhando",
    descricao: "Texto desfocado, trêmulo e piscando como transmissão corrompida.",
  },
  frenetico: {
    rotulo: "Frenético (Pão → pA0 → B4O)",
    descricao: "Letras invertendo, trocando de lugar e mutando freneticamente.",
  },
};

export const RARIDADE_GARGANTA_LABEL: Record<Raridade, string> = {
  comum: "常 FENDA",
  raro: "稀 SOMBRA",
  epico: "極 ABISMO",
  lendario: "伝 PROIBIDO",
};

export const GARGANTA_CONFIG_PADRAO: GargantaConfig = {
  ativa: false,
  abaAlvo: "/mural",
  posX: 90,
  posY: 74,
  discrecao: "media",
  intensidade: "pesadelo",
  titulo: "A GARGANTA · SW3",
  subtitulo: "algo rasgou o céu de Shinobi World 3. não encare os olhos por tempo demais.",
  expiraEm: null,
  spawnId: "00000000-0000-0000-0000-000000000001",
  updatedAt: null,
};

/** Locais escondidos pré-equilibrados nas bordas/cantos para não cobrir botões críticos. */
const PONTOS_ESCONDIDOS: { x: number; y: number; local: string }[] = [
  { x: 93, y: 78, local: "Canto inferior direito" },
  { x: 6, y: 76, local: "Canto inferior esquerdo" },
  { x: 94, y: 34, local: "Borda direita superior" },
  { x: 5, y: 42, local: "Borda esquerda mediana" },
  { x: 88, y: 20, local: "Topo direito escondido" },
  { x: 11, y: 22, local: "Topo esquerdo escondido" },
  { x: 91, y: 58, local: "Lateral direita" },
  { x: 8, y: 60, local: "Lateral esquerda" },
  { x: 52, y: 84, local: "Fenda próxima ao rodapé" },
];

export function descreverPosicaoGarganta(posX: number, posY: number): string {
  const horiz = posX < 25 ? "Esquerda" : posX > 75 ? "Direita" : "Centro";
  const vert = posY < 32 ? "Topo" : posY > 68 ? "Base" : "Meio";
  return `${vert} · ${horiz} (${posX}%, ${posY}%)`;
}

export function rotuloAbaGarganta(aba: string): string {
  return ABAS_GARGANTA.find((a) => a.valor === aba)?.rotulo ?? aba;
}

export function sortearLocalGarganta(abaForcada?: GargantaAbaAlvo | null): {
  abaAlvo: GargantaAbaAlvo;
  posX: number;
  posY: number;
  spawnId: string;
} {
  const abaAlvo =
    abaForcada && ABAS_GARGANTA_SET.has(abaForcada)
      ? abaForcada
      : ABAS_GARGANTA[Math.floor(Math.random() * ABAS_GARGANTA.length)].valor;

  const base = PONTOS_ESCONDIDOS[Math.floor(Math.random() * PONTOS_ESCONDIDOS.length)];
  const jitterX = Math.floor(Math.random() * 5) - 2;
  const jitterY = Math.floor(Math.random() * 7) - 3;
  const posX = Math.max(4, Math.min(94, base.x + jitterX));
  const posY = Math.max(16, Math.min(86, base.y + jitterY));

  const spawnId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `garganta-${Date.now()}-${Math.floor(Math.random() * 99999)}`;

  return { abaAlvo, posX, posY, spawnId };
}

export function estaGargantaAtiva(config: GargantaConfig, agoraMs = Date.now()): boolean {
  if (!config.ativa) return false;
  if (!config.expiraEm) return true;
  const fim = new Date(config.expiraEm).getTime();
  if (Number.isNaN(fim)) return true;
  return fim > agoraMs;
}

export function normalizarAbaGarganta(valor?: string | null): GargantaAbaAlvo {
  if (valor && ABAS_GARGANTA_SET.has(valor)) return valor as GargantaAbaAlvo;
  return "/loja";
}

/* ===================== Motor de Corrupção de Texto (Glitch) ===================== */

const MAPA_GLITCH: Record<string, string[]> = {
  a: ["4", "A", "a", "@", "ã", "Δ", "ɐ"],
  á: ["4", "Á", "a", "A", "@"],
  à: ["4", "A", "a", "À"],
  â: ["4", "Â", "A", "ʌ"],
  ã: ["4", "A", "ã", "Ã", "a", "@", "ø"],
  b: ["8", "B", "b", "P", "6"],
  c: ["C", "c", "(", "Ç", "k"],
  ç: ["C", "c", "5", "Ç"],
  d: ["D", "d", "Ð", "b", "0"],
  e: ["3", "E", "e", "€", "ǝ"],
  é: ["3", "É", "E", "e"],
  ê: ["3", "Ê", "E", "e"],
  f: ["F", "f", "7", "ƒ"],
  g: ["9", "G", "g", "6", "q"],
  h: ["H", "h", "#", "4"],
  i: ["1", "I", "i", "!", "l"],
  í: ["1", "Í", "I", "!"],
  j: ["J", "j", "1", "]"],
  k: ["K", "k", "X", "<"],
  l: ["1", "L", "l", "|", "I"],
  m: ["M", "m", "W", "И"],
  n: ["N", "n", "И", "u", "ñ"],
  o: ["0", "O", "o", "Ø", "ø", "Q"],
  ó: ["0", "Ó", "O", "o"],
  ô: ["0", "Ô", "O", "o"],
  õ: ["0", "Õ", "O", "Ø"],
  p: ["P", "p", "B", "q", "þ", "9"],
  q: ["Q", "q", "9", "p", "0"],
  r: ["R", "r", "Я", "2"],
  s: ["5", "S", "s", "$", "Z"],
  t: ["7", "T", "t", "+", "†"],
  u: ["U", "u", "v", "n", "µ"],
  ú: ["U", "Ú", "v", "u"],
  v: ["V", "v", "Λ", "u"],
  w: ["W", "w", "M", "Ш"],
  x: ["X", "x", "×", "K"],
  y: ["Y", "y", "¥", "j"],
  z: ["2", "Z", "z", "5"],
  "0": ["O", "0", "Ø", "o"],
  "1": ["I", "1", "!", "l"],
  "2": ["Z", "2", "R"],
  "3": ["E", "3", "B"],
  "4": ["A", "4", "H"],
  "5": ["S", "5", "$"],
  "6": ["G", "6", "b"],
  "7": ["T", "7", "F"],
  "8": ["B", "8", "0"],
  "9": ["g", "9", "P"],
};

export interface CaractereCorrompido {
  ch: string;
  flipX: boolean;
  flipY: boolean;
  shiftY: number;
  blur: boolean;
  dim: boolean;
}

/**
 * Gera uma mutação frenética de texto: troca letras por números/parecidas,
 * inverte maiúsculas/minúsculas, permuta letras adjacentes e aplica inversões.
 * Ex.: "Pão" -> "pA0", "B4O", "ãPo", "P4Ø"
 */
export function gerarFrameFrenetico(texto: string): CaractereCorrompido[] {
  const chars = Array.from(texto);
  const roll = Math.random();

  // Em ~22% dos frames mostra quase intacto (com leve tremor) para continuar legível
  if (roll < 0.22) {
    return chars.map((ch) => ({
      ch,
      flipX: false,
      flipY: false,
      shiftY: ch === " " ? 0 : (Math.random() - 0.5) * 2,
      blur: Math.random() < 0.1,
      dim: false,
    }));
  }

  // Troca de posição entre letras adjacentes dentro da mesma palavra (~38% dos frames)
  const mutado = [...chars];
  if (roll > 0.62 && mutado.length >= 2) {
    const trocas = Math.max(1, Math.min(3, Math.floor(mutado.length / 4)));
    for (let t = 0; t < trocas; t++) {
      const idx = Math.floor(Math.random() * (mutado.length - 1));
      if (mutado[idx] !== " " && mutado[idx + 1] !== " ") {
        const tmp = mutado[idx];
        mutado[idx] = mutado[idx + 1];
        mutado[idx + 1] = tmp;
      }
    }
  }

  return mutado.map((orig) => {
    if (orig === " " || orig === "\n") {
      return { ch: orig, flipX: false, flipY: false, shiftY: 0, blur: false, dim: false };
    }

    const low = orig.toLowerCase();
    const candidatos = MAPA_GLITCH[low];
    let ch = orig;

    if (candidatos && Math.random() < 0.68) {
      ch = candidatos[Math.floor(Math.random() * candidatos.length)];
    } else if (Math.random() < 0.45) {
      ch = orig === low ? orig.toUpperCase() : low;
    }

    return {
      ch,
      flipX: Math.random() < 0.22,
      flipY: Math.random() < 0.12,
      shiftY: (Math.random() - 0.5) * 4.5,
      blur: Math.random() < 0.18,
      dim: Math.random() < 0.14,
    };
  });
}


/** Linha de garganta_itens (antes ou depois da migration 0048) para o tipo do site. */
export function mapearItemGarganta(row: Record<string, unknown>): GargantaItem {
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const moeda: GargantaMoeda = row.moeda === "stoken" ? "stoken" : "sryo";
  const preco = Number(row.preco ?? 0);
  const temNovos = "preco_sryo" in row || "preco_stoken" in row;
  const precoSryo = temNovos ? num(row.preco_sryo) : moeda === "sryo" ? preco : null;
  const precoStoken = temNovos ? num(row.preco_stoken) : moeda === "stoken" ? preco : null;
  return {
    id: Number(row.id),
    nome: String(row.nome ?? ""),
    descricao: String(row.descricao ?? ""),
    moeda,
    preco,
    estoque: num(row.estoque),
    raridade: (row.raridade as Raridade) ?? "epico",
    efeitoTexto: (row.efeito_texto as GargantaEfeitoTexto) ?? "normal",
    imagemUrl: row.imagem_url ? String(row.imagem_url) : null,
    ativo: Boolean(row.ativo ?? true),
    ordem: Number(row.ordem ?? 0),
    precoSryo: precoSryo ?? (precoStoken === null ? preco : null),
    precoStoken,
    categoria: String(row.categoria ?? ""),
    limitePorPlayer: num(row.limite_por_player),
    expiraEm: row.expira_em ? String(row.expira_em) : null,
    recompensa: Boolean(row.recompensa ?? false),
    arquivado: Boolean(row.arquivado ?? false),
  };
}

/** Item à venda agora para o player (ativo, não arquivado, dentro da validade). */
export function itemGargantaVisivel(item: GargantaItem, agoraMs = Date.now()): boolean {
  if (!item.ativo || item.arquivado) return false;
  if (item.expiraEm && new Date(item.expiraEm).getTime() <= agoraMs) return false;
  return true;
}

/** Moedas que o item aceita, na ordem de exibição. */
export function moedasDoItem(item: Pick<GargantaItem, "precoSryo" | "precoStoken">): GargantaMoeda[] {
  const m: GargantaMoeda[] = [];
  if (item.precoSryo !== null) m.push("sryo");
  if (item.precoStoken !== null) m.push("stoken");
  return m;
}

export function precoNaMoeda(item: Pick<GargantaItem, "precoSryo" | "precoStoken">, moeda: GargantaMoeda): number | null {
  return moeda === "stoken" ? item.precoStoken : item.precoSryo;
}
