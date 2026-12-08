/**
 * Conversão entre o valor de <input type="datetime-local"> ("AAAA-MM-DDTHH:mm")
 * e ISO, SEMPRE no horário de Brasília (UTC−3, sem horário de verão desde 2019).
 *
 * Antes cada tela usava o fuso do navegador: um staff fora de Brasília salvava
 * horários deslocados. Usado em evento, lootbox, item da Garganta e prazo de
 * missão. Cupons (admin/moderacao/cupons) ainda usa o fuso do navegador.
 */
const OFFSET_MS = 3 * 60 * 60 * 1000;

/** ISO (ou ms) → "AAAA-MM-DDTHH:mm" em Brasília. Vazio se inválido. */
export function isoParaCampoBrasilia(iso: string | number | null | undefined): string {
  if (iso === null || iso === undefined || iso === "") return "";
  const ms = typeof iso === "number" ? iso : Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms - OFFSET_MS).toISOString().slice(0, 16);
}

/** "AAAA-MM-DDTHH:mm" digitado (horário de Brasília) → ISO UTC. Null se vazio/inválido. */
export function campoBrasiliaParaIso(valor: string | null | undefined): string | null {
  const v = (valor ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return null;
  const ms = Date.parse(`${v.slice(0, 16)}:00-03:00`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
