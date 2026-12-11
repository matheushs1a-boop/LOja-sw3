export const TIPOS_AUDITORIA = {
  saldo: "Saldo",
  nota: "Nota",
  missao: "Missão",
  combate: "Combate",
  garganta: "Garganta",
  item: "Item",
  compras: "Compra",
} as const;

export type TipoAuditoria = "todos" | keyof typeof TIPOS_AUDITORIA;

export function rotuloAuditoria(tipo?: string) {
  return TIPOS_AUDITORIA[tipo as keyof typeof TIPOS_AUDITORIA] ?? "Item";
}
