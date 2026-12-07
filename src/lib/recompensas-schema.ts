import { z } from "zod";

/** Validação do formato único de recompensa (mesmos limites de recompensas_validar, 0047). */
export const recompensaSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.enum(["sryo", "stoken", "xp"]), valor: z.number().int().min(1).max(1_000_000) }).strict(),
  z.object({
    tipo: z.literal("item"),
    valor: z.number().int().min(1).max(999),
    itemId: z.number().int().positive().safe(),
    nome: z.string().trim().max(80).optional(),
  }).strict(),
  z.object({
    tipo: z.literal("lootbox"),
    valor: z.number().int().min(1).max(50),
    lootboxId: z.number().int().positive().safe(),
    nome: z.string().trim().max(80).optional(),
    esferas: z.number().int().min(1).max(8).optional(),
  }).strict(),
  z.object({
    tipo: z.literal("rp"),
    valor: z.number().int().min(1).max(1_000_000),
    nome: z.string().trim().min(2).max(60),
  }).strict(),
]);
