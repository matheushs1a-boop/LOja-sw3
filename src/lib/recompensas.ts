import type { RecompensaExtra } from "@/types";

// Recompensas extras de missão (migration 0035: missoes.recompensas_extras).

export const ROTULO_MOEDA = { sryo: "S Ryō", stoken: "S Token", xp: "XP" } as const;

const formato = new Intl.NumberFormat("pt-BR");

/** JSON do banco → lista segura (ignora o que não tiver formato válido). */
export function normalizarExtras(bruto: unknown, max = 10): RecompensaExtra[] {
  if (!Array.isArray(bruto)) return [];
  const lista: RecompensaExtra[] = [];
  for (const e of bruto.slice(0, max)) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    const valor = Math.trunc(Number(o.valor));
    if (!Number.isFinite(valor) || valor <= 0) continue;
    const nome = typeof o.nome === "string" ? o.nome : undefined;
    if (o.tipo === "sryo" || o.tipo === "stoken" || o.tipo === "xp") {
      lista.push({ tipo: o.tipo, valor });
    } else if (o.tipo === "item") {
      const itemId = Math.trunc(Number(o.item_id ?? o.itemId));
      if (!Number.isFinite(itemId) || itemId <= 0) continue;
      lista.push({ tipo: "item", valor, itemId, nome });
    } else if (o.tipo === "lootbox") {
      const lootboxId = Math.trunc(Number(o.lootbox_id ?? o.lootboxId));
      if (!Number.isFinite(lootboxId) || lootboxId <= 0) continue;
      const esfBruto = Math.trunc(Number(o.esferas));
      const esferas = Number.isFinite(esfBruto) && esfBruto >= 1 && esfBruto <= 8 ? esfBruto : undefined;
      lista.push({ tipo: "lootbox", valor, lootboxId, nome, ...(esferas ? { esferas } : {}) });
    } else if (o.tipo === "rp" && nome && nome.trim().length >= 2) {
      lista.push({ tipo: "rp", valor, nome: nome.trim() });
    }
  }
  return lista;
}

/** Lista do site → JSON gravado no banco. */
export function extrasParaBanco(extras: RecompensaExtra[]) {
  return extras.map((e) => {
    switch (e.tipo) {
      case "item":
        return { tipo: "item", item_id: e.itemId, valor: e.valor, nome: e.nome ?? null };
      case "lootbox":
        return {
          tipo: "lootbox",
          lootbox_id: e.lootboxId,
          valor: e.valor,
          nome: e.nome ?? null,
          ...(e.esferas && e.esferas >= 1 && e.esferas <= 8 ? { esferas: e.esferas } : {}),
        };
      case "rp":
        return { tipo: "rp", nome: e.nome, valor: e.valor };
      default:
        return { tipo: e.tipo, valor: e.valor };
    }
  });
}

export function textoExtra(e: RecompensaExtra): string {
  if (e.tipo === "item") return `${e.valor}× ${e.nome ?? "item"}`;
  if (e.tipo === "lootbox") {
    const qtd = `${e.valor} ${e.valor === 1 ? "lootbox" : "lootboxes"}`;
    const orbs = e.esferas ? ` (${e.esferas} ${e.esferas === 1 ? "orb" : "orbs"}/lootbox)` : "";
    return `${qtd} · ${e.nome ?? "Lootbox"}${orbs}`;
  }
  if (e.tipo === "rp") return `${e.valor}× ${e.nome}`;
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

