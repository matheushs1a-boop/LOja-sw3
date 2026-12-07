import type { DiscordRoleCatalogItem } from "../types";
import { limparNomeCargo } from "./nomes";

// A ordem abaixo é a progressão oficial da academia até Jounnin de elite.
// Patentes especiais dependem de metadata.natural_points e, para resolver
// conflitos explicitamente, metadata.character_priority no catálogo.
const PATENTES = [
  ["1134285243331903538", 0],
  ["1134285244346929233", 1],
  ["1134285245114499073", 2],
  ["1134285247027085454", 3],
  ["1134285247962423356", 3],
] as const;

export const ESPECIALIDADES = [
  ["taijutsu", "Taijutsu", "1134285258888589323"],
  ["kenjutsu", "Kenjutsu", "1137782250818261053"],
  ["ninjutsu", "Ninjutsu", "1134285260486615050"],
  ["genjutsu", "Genjutsu", "1134285261069635605"],
  ["kinjutsu", "Kinjutsu", "1134285262726385795"],
  ["jutsu-medico", "Jutsu médico", "1134285264269881506"],
  ["marionetes", "Marionetes", "1134285265305870458"],
] as const;

export const LIMIT_BREAK = [
  { roleId: "1468270291523211365", nivel: 1, nome: "Limit Broken I" },
  { roleId: "1468270462235840635", nivel: 2, nome: "Limit Broken II" },
  { roleId: "1468270663138807838", nivel: 2, nome: "Unlimited" },
] as const;

export interface AtributoCalculado {
  id: string;
  roleId: string;
  nome: string;
  valor: number | null;
  base: number | null;
  bonus: number;
  especializado: boolean;
  definidoPorStaff?: boolean;
}

export function resolverCaracteristicaExclusiva(cargos: readonly DiscordRoleCatalogItem[]) {
  if (cargos.length <= 1) return cargos[0] ?? null;
  const prioridades = cargos.map((cargo) => {
    const configurada = cargo.metadata.character_priority;
    const indice = PATENTES.findIndex(([id]) => id === cargo.discord_role_id);
    return typeof configurada === "number" && Number.isFinite(configurada)
      ? configurada
      : indice >= 0 ? indice : null;
  });
  if (prioridades.some((prioridade) => prioridade === null)) return null;
  const maior = Math.max(...prioridades.map((prioridade) => prioridade ?? -Infinity));
  const vencedores = cargos.filter((_, indice) => prioridades[indice] === maior);
  return vencedores.length === 1 ? vencedores[0] : null;
}

export function calcularAtributo(natural: number | null, especializado: boolean, nivel: number) {
  return especializado
    ? Math.min(3 + nivel, 5)
    : natural === null ? null : Math.max(0, Math.min(natural, 3));
}

export function calcularProgressao(cargos: readonly DiscordRoleCatalogItem[]) {
  const ativos = cargos.filter((cargo) => cargo.is_active && !cargo.is_separator);
  const ids = new Set(ativos.map((cargo) => cargo.discord_role_id));
  const patentes = ativos.filter((cargo) => ["patente", "kage"].includes(cargo.functional_category));
  const patente = resolverCaracteristicaExclusiva(patentes);
  const configurada = patente?.metadata.natural_points;
  const natural = typeof configurada === "number" && Number.isInteger(configurada)
    ? configurada
    : PATENTES.find(([id]) => id === patente?.discord_role_id)?.[1] ?? (patentes.length ? null : 0);
  const limitBreak = [...LIMIT_BREAK].reverse().find(({ roleId }) => ids.has(roleId)) ?? null;
  const atributos: AtributoCalculado[] = ESPECIALIDADES.map(([id, nome, roleId]) => {
    const especializado = ids.has(roleId);
    const valor = calcularAtributo(natural, especializado, limitBreak?.nivel ?? 0);
    const base = especializado ? 3 : valor;
    return { id, nome, roleId, valor, base, bonus: especializado ? (valor ?? 3) - 3 : 0, especializado };
  });
  return {
    patente: patente ? limparNomeCargo(patente.display_name) : null,
    patentes: patentes.map(({ display_name }) => limparNomeCargo(display_name)),
    progressaoIndefinida: natural === null,
    limitBreak,
    atributos,
  };
}
