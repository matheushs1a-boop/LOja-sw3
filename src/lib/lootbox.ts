/** Lootbox (migration 0046). O sorteio é feito no banco (abrir_lootbox); aqui só tipos e formatação. */
import type { Raridade } from "@/types";

export const RARIDADES: Raridade[] = ["comum", "raro", "epico", "lendario"];

export interface LootboxTipo {
  id: number;
  nome: string;
  descricao: string;
  cor: string;
  raridade: Raridade;
  esferas: number;
  limitePorJogador: number | null;
  limiteGlobal: number | null;
  ativa: boolean;
  validaAte: string | null;
}

export type TipoPremioLootbox = "sryo" | "stoken" | "xp" | "item" | "rp";

export interface PremioLootbox {
  tipo: TipoPremioLootbox;
  itemId: number | null;
  nome: string;
  qtdMin: number;
  qtdMax: number;
  raridade: Raridade;
  peso: number;
}

/** Prêmio que saiu numa esfera (lootbox_jogador.resultado.esferas). */
export interface PremioSorteado {
  esfera: number;
  tipo: TipoPremioLootbox;
  valor: number;
  nome: string;
  raridade: Raridade;
}

export interface ResultadoAbertura {
  id: number;
  lootbox: { id: number; nome: string; cor: string; raridade: Raridade; esferas: number };
  premios: PremioSorteado[];
  pendentes: unknown[];
  restantes: number;
}

/** Lootboxes fechadas do jogador, agrupadas por tipo. */
export interface GrupoLootbox {
  tipo: Pick<LootboxTipo, "id" | "nome" | "cor" | "raridade" | "esferas" | "descricao">;
  ids: number[];
}

const formato = new Intl.NumberFormat("pt-BR");
const ROTULO: Record<TipoPremioLootbox, string> = { sryo: "S Ryō", stoken: "S Token", xp: "XP", item: "Item", rp: "Prêmio de RP" };
export const ROTULO_TIPO_PREMIO = ROTULO;

export function textoPremio(p: Pick<PremioSorteado, "tipo" | "valor" | "nome">): string {
  if (p.tipo === "sryo" || p.tipo === "stoken" || p.tipo === "xp") return `${formato.format(p.valor)} ${ROTULO[p.tipo]}`;
  return p.valor > 1 ? `${p.valor}× ${p.nome}` : p.nome;
}

export function raridadeValida(r: unknown): Raridade {
  return RARIDADES.includes(r as Raridade) ? (r as Raridade) : "comum";
}

/** Raridade "forte" (revelação com brilho maior e tremida). */
export function ehRaro(r: Raridade): boolean {
  return r === "epico" || r === "lendario";
}

export function lerResultadoAbertura(bruto: unknown): ResultadoAbertura | null {
  if (!bruto || typeof bruto !== "object") return null;
  const o = bruto as Record<string, unknown>;
  const lb = (o.lootbox ?? {}) as Record<string, unknown>;
  const premios = Array.isArray(o.premios) ? o.premios : [];
  return {
    id: Number(o.id),
    lootbox: {
      id: Number(lb.id),
      nome: String(lb.nome ?? "Lootbox"),
      cor: /^#[0-9a-fA-F]{6}$/.test(String(lb.cor)) ? String(lb.cor) : "#f4641e",
      raridade: raridadeValida(lb.raridade),
      esferas: Math.max(1, Math.min(8, Number(lb.esferas) || premios.length || 1)),
    },
    premios: premios.map((p, i) => {
      const x = (p ?? {}) as Record<string, unknown>;
      const tipo = (["sryo", "stoken", "xp", "item", "rp"].includes(String(x.tipo)) ? x.tipo : "rp") as TipoPremioLootbox;
      return {
        esfera: Number(x.esfera) || i + 1,
        tipo,
        valor: Math.max(1, Math.trunc(Number(x.valor)) || 1),
        nome: String(x.nome ?? ROTULO[tipo]),
        raridade: raridadeValida(x.raridade),
      };
    }),
    pendentes: Array.isArray(o.pendentes) ? o.pendentes : [],
    restantes: Math.max(0, Number(o.restantes) || 0),
  };
}
