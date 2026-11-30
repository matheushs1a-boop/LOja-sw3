// Catálogo de golpes do bot (gerado por scripts/golpes/publicar.mjs). Leitura pública, sem Supabase.

export type AspectoGolpe =
  | "taijutsu"
  | "ninjutsu"
  | "kekkei_genkai"
  | "kenjutsu"
  | "modo"
  | "kinjutsu"
  | "outros";

export type TipoGolpe = "Golpe" | "Modo" | "Finalizador" | "Passiva";

export interface SecaoGolpe {
  titulo: string;
  itens: string[];
}

export interface Golpe {
  numero: number | string | null;
  comando: string;
  nome: string;
  emoji: string[];
  tipo: TipoGolpe;
  rank: string | null;
  cor: string | null;
  /** HTML já escapado pelo extrator (só tags de formatação simples). */
  html: string;
  secoes: SecaoGolpe[];
  dano: number | null;
  danoTexto: string | null;
  danoNota: string | null;
  gasto: { chakra: number | null; hp: number | null; outro: string | null };
  cooldown: string | null;
  /** null quando o link expirou (Discord) ou foi bloqueado: o card mostra "Falhando". */
  gif: string | null;
  gifFalhando?: boolean;
  descFalhando?: boolean;
  falhas?: string[];
  tags: string[];
  requisitos: string[];
  condicoes: string | null;
  aspecto: AspectoGolpe | null;
  icone: string | null;
  aba?: string;
  abaLabel?: string;
}

export interface EstiloResumo {
  id: string;
  nome: string;
  gatilhos: string[];
  aspecto: AspectoGolpe;
  subAspecto: string | null;
  rank: string | null;
  requisito: string | null;
  cor: string | null;
  icone: string | null;
  falhando?: boolean;
  falhas?: string[];
  gifsFalhando?: number;
  resumo?: string | null;
  totalGolpes: number;
  tipos: TipoGolpe[];
  busca: string;
}

export interface Estilo extends Omit<EstiloResumo, "totalGolpes" | "tipos" | "busca"> {
  golpes: Golpe[];
}

export const ASPECTO_LABEL: Record<AspectoGolpe, string> = {
  taijutsu: "Taijutsu",
  ninjutsu: "Ninjutsu",
  kekkei_genkai: "Kekkei Genkai e clãs",
  kenjutsu: "Kenjutsu e itens",
  modo: "Modos e transformações",
  kinjutsu: "Kinjutsu e Shinjutsu",
  outros: "Outros",
};

export const ASPECTO_ORDEM: AspectoGolpe[] = ["taijutsu", "ninjutsu", "kekkei_genkai", "kenjutsu", "modo", "kinjutsu", "outros"];

const RANKS = ["E", "D", "C", "B", "A", "S", "SS", "SSS"];
/** "SSryo" → "SS", "S+" → "S". Ranks fora da escala ficam como estão. */
export function rankBase(rank: string | null): string | null {
  if (!rank) return null;
  const b = rank.toUpperCase().replace(/RYO$/, "").replace(/\+$/, "");
  return RANKS.includes(b) ? b : rank;
}
export function valorRank(rank: string | null): number {
  const b = rankBase(rank);
  return b ? RANKS.indexOf(b) : -1;
}

export const fmtNum = (n: number) => n.toLocaleString("pt-BR");

export function textoDano(g: Golpe): string {
  if (g.dano !== null) return `${fmtNum(g.dano)}${g.danoNota ? ` ${g.danoNota}` : ""}`;
  return g.danoTexto ?? "—";
}

export function textoGasto(g: Golpe): string {
  const partes: string[] = [];
  if (g.gasto.chakra !== null) partes.push(`${fmtNum(g.gasto.chakra)} de chakra`);
  if (g.gasto.hp !== null) partes.push(`${fmtNum(g.gasto.hp)} de HP`);
  if (g.gasto.outro) partes.push(g.gasto.outro);
  return partes.join(" · ") || "—";
}

/** Aba da wiki em que o golpe aparece. */
export function abaDoGolpe(g: Golpe): string {
  if (g.aba) return g.aba;
  if (g.tipo === "Finalizador") return "finalizadores";
  if (g.tipo === "Modo") return "modos";
  return "base";
}

export interface AbaEstiloGrupo {
  id: string;
  rotulo: string;
  golpes: Golpe[];
}

/** Constrói abas dinâmicas (Base → variações como Água/Fogo/Lava/Terra/Argila → Modos → Finalizadores). */
export function abasDoEstilo(golpes: Golpe[]): AbaEstiloGrupo[] {
  const mapa = new Map<string, AbaEstiloGrupo>();
  for (const g of golpes) {
    const id = abaDoGolpe(g);
    const rotulo =
      g.abaLabel ??
      (id === "finalizadores" ? "Finalizadores" : id === "modos" ? "Modos" : "Base");
    let grupo = mapa.get(id);
    if (!grupo) {
      grupo = { id, rotulo, golpes: [] };
      mapa.set(id, grupo);
    }
    grupo.golpes.push(g);
  }
  const ordemPeso = (id: string) => {
    if (id === "base" || id === "golpes") return 0;
    if (id === "modos") return 90;
    if (id === "finalizadores") return 100;
    return 50;
  };
  return Array.from(mapa.values()).sort((a, b) => {
    const pa = ordemPeso(a.id);
    const pb = ordemPeso(b.id);
    if (pa !== pb) return pa - pb;
    return a.rotulo.localeCompare(b.rotulo, "pt-BR");
  });
}

const RE_LINHA_REDUNDANTE = /^(?:\[[^\]]+\]\s*)?(?:dano\s+dado|chakra\s+gasto|gasto\s+de\s+chakra|hp\s+gasto|vida\s+gasta)\s*:/i;

/** Texto principal legível do golpe (evita repetir só dano/chakra que já estão no rodapé). */
export function resumoDoGolpe(g: Golpe): string[] {
  const abertura = g.secoes.find((s) => s.titulo === "Descrição");
  const candidatos: string[] = [];
  if (abertura?.itens.length) {
    candidatos.push(...abertura.itens);
  }
  for (const s of g.secoes) {
    if (s.titulo === "Descrição") continue;
    for (const item of s.itens) {
      if (!RE_LINHA_REDUNDANTE.test(item.trim())) {
        candidatos.push(item);
      }
    }
  }
  const unicos = Array.from(new Set(candidatos.map((t) => t.trim()).filter(Boolean)));
  if (unicos.length) return unicos.slice(0, 4);
  return (g.secoes[0]?.itens ?? []).filter(Boolean).slice(0, 3);
}

/** Traduz condições cruas do bot ($message[2]==argila, $getuservar[modo2]==1) para português limpo. */
export function formatarCondicao(cond: string | null | undefined): string | null {
  if (!cond || !cond.trim()) return null;
  const partes = cond
    .split(/&&|\|\|/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const mMsg = p.match(/\$message\[\d+\]\s*==\s*(.+)/i);
      if (mMsg) return `Variante: ${mMsg[1].trim()}`;
      const mVarEq = p.match(/\$getuservar\[([^\]]+)\]\s*==\s*(.+)/i);
      if (mVarEq) {
        const nome = mVarEq[1].replace(/modo(\d)/i, "Modo $1");
        const val = mVarEq[2].trim();
        return val === "1" || val === "true" ? `Requer ${nome}` : `${nome}: ${val}`;
      }
      const mVarNe = p.match(/\$getuservar\[([^\]]+)\]\s*!=\s*(.+)/i);
      if (mVarNe) {
        const nome = mVarNe[1].replace(/modo(\d)/i, "Modo $1");
        const val = mVarNe[2].trim();
        return val === "1" || val === "true" ? `Fora de ${nome}` : `${nome} diferente de ${val}`;
      }
      return p;
    });
  return partes.join(" · ") || null;
}
