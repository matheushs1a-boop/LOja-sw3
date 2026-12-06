import type { RecompensaExtra } from "@/types";

// Recompensas extras de missão (migration 0035: missoes.recompensas_extras).

export const ROTULO_MOEDA = { sryo: "S Ryō", stoken: "S Token", xp: "XP" } as const;

const formato = new Intl.NumberFormat("pt-BR");

/** JSON do banco → lista segura (ignora o que não tiver formato válido). */
export function normalizarExtras(bruto: unknown): RecompensaExtra[] {
  if (!Array.isArray(bruto)) return [];
  const lista: RecompensaExtra[] = [];
  for (const e of bruto.slice(0, 8)) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    const valor = Math.trunc(Number(o.valor));
    if (!Number.isFinite(valor) || valor <= 0) continue;
    if (o.tipo === "sryo" || o.tipo === "stoken" || o.tipo === "xp") {
      lista.push({ tipo: o.tipo, valor });
    } else if (o.tipo === "item") {
      const itemId = Math.trunc(Number(o.item_id ?? o.itemId));
      if (!Number.isFinite(itemId) || itemId <= 0) continue;
      lista.push({ tipo: "item", valor, itemId, nome: typeof o.nome === "string" ? o.nome : undefined });
    }
  }
  return lista;
}

/** Lista do site → JSON gravado no banco. */
export function extrasParaBanco(extras: RecompensaExtra[]) {
  return extras.map((e) =>
    e.tipo === "item"
      ? { tipo: "item", item_id: e.itemId, valor: e.valor, nome: e.nome ?? null }
      : { tipo: e.tipo, valor: e.valor },
  );
}

export function textoExtra(e: RecompensaExtra): string {
  if (e.tipo === "item") return `${e.valor}× ${e.nome ?? "item"}`;
  return `${formato.format(e.valor)} ${ROTULO_MOEDA[e.tipo]}`;
}

/** "500 S Ryō + 100 XP + 2× Kunai" (principal + extras). */
export function textoRecompensasMissao(m: {
  recompensaTipo: "xp" | "sryo" | "stoken";
  recompensaValor: number;
  recompensasExtras?: RecompensaExtra[];
}): string {
  const partes: string[] = [];
  if (m.recompensaValor > 0) partes.push(`${formato.format(m.recompensaValor)} ${ROTULO_MOEDA[m.recompensaTipo]}`);
  for (const e of m.recompensasExtras ?? []) partes.push(textoExtra(e));
  return partes.join(" + ") || "Sem recompensa";
}

/** Só as extras, já com " + " na frente (para colar depois da principal). */
export function sufixoExtras(extras: RecompensaExtra[] | undefined): string {
  return extras?.length ? ` + ${extras.map(textoExtra).join(" + ")}` : "";
}
