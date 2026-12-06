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
  kekkei_genkai: "Kekkei Genkai / Clã",
  kenjutsu: "Kenjutsu / Itens",
  modo: "Modos / Transformações",
  kinjutsu: "Kinjutsu / Shinjutsu",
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
        return val === "1" || val === "true" ? `Fora de ${nome}` : `${nome} ≠ ${val}`;
      }
      return p;
    });
  return partes.join(" · ") || null;
}

/** Remove tags HTML do extrator preservando quebras de linha para edição em texto limpo. */
function htmlParaTextoLimpo(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|li|div)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface TecnicaImportavel {
  aba: string;
  abaRotulo: string | null;
  nome: string;
  tipo: "basico" | "especial" | "variante" | "passiva" | "combo" | "ultimate";
  descricao: string;
  comando: string | null;
  condicoes: string | null;
  requisitos: string[];
  detalhes: string | null;
  midiaUrl: string | null;
  tags: string[];
  stats: { rotulo: string; valor: string }[];
}

/** Converte um golpe do JSON estático para o formato editável em item_tecnicas. */
export function golpeParaTecnicaImportavel(g: Golpe): TecnicaImportavel {
  const aba = abaDoGolpe(g).slice(0, 32);
  const abaRotulo =
    g.abaLabel ??
    (aba === "finalizadores"
      ? "Finalizações"
      : aba === "modos"
        ? "Modos"
        : aba === "base"
          ? "Base"
          : aba);
  const tipo: TecnicaImportavel["tipo"] =
    g.tipo === "Finalizador"
      ? "ultimate"
      : g.tipo === "Modo"
        ? "especial"
        : g.tipo === "Passiva"
          ? "passiva"
          : "basico";
  const resumo = resumoDoGolpe(g);
  const descricao = (resumo.join("\n\n").trim() || g.nome || "Sem descrição.").slice(0, 4000);
  const detalhesBruto = g.html ? htmlParaTextoLimpo(g.html) : "";
  const detalhes =
    detalhesBruto && detalhesBruto !== descricao ? detalhesBruto.slice(0, 8000) : null;

  const stats: { rotulo: string; valor: string }[] = [];
  const dano = textoDano(g);
  if (dano && dano !== "—") stats.push({ rotulo: "Dano", valor: dano.slice(0, 80) });
  const gasto = textoGasto(g);
  if (gasto && gasto !== "—") stats.push({ rotulo: "Gasto", valor: gasto.slice(0, 80) });
  if (g.cooldown && g.cooldown.trim() && g.cooldown.trim() !== "—") {
    stats.push({ rotulo: "Cooldown", valor: g.cooldown.trim().slice(0, 80) });
  }

  const tagsVistas = new Set<string>();
  const tags: string[] = [];
  for (const t of g.tags ?? []) {
    const limpo = t.trim().slice(0, 40);
    if (!limpo) continue;
    const k = limpo.toLowerCase();
    if (tagsVistas.has(k)) continue;
    tagsVistas.add(k);
    tags.push(limpo);
    if (tags.length >= 12) break;
  }

  const midiaUrl =
    g.gif && /^https:\/\/.+/.test(g.gif.trim()) ? g.gif.trim() : null;

  return {
    aba,
    abaRotulo: abaRotulo ? abaRotulo.slice(0, 40) : null,
    nome: (g.nome || "Técnica").trim().slice(0, 100),
    tipo,
    descricao,
    comando: g.comando?.trim() ? g.comando.trim().slice(0, 60) : null,
    condicoes: formatarCondicao(g.condicoes)?.slice(0, 300) ?? null,
    requisitos: (g.requisitos ?? []).map((r) => r.trim().slice(0, 80)).filter(Boolean).slice(0, 8),
    detalhes,
    midiaUrl,
    tags,
    stats,
  };
}
