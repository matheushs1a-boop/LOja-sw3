import { z } from "zod";

const texto = z.string().max(2_000);
const imagemArquivo = z.string().max(500_000)
  .regex(/^(?:https:\/\/|\/[^/]|data:image\/(?:png|jpeg|webp|gif);base64,)/).nullable();

export const idArquivo = z.string().regex(/^[a-zA-Z0-9-]{1,64}$/);
export const fichaArquivo = z.object({
  id: idArquivo,
  codigo: z.string().max(64),
  nome: z.string().trim().min(1).max(120),
  codinome: texto,
  categoria: z.enum(["aliado", "renegado", "lenda"]),
  status: z.enum(["Ativo", "Procurado", "Lendário", "Desaparecido"]),
  vila: texto,
  simbolo: z.enum(["folha", "areia", "rocha", "som", "nevoa", "chuva", "cachoeira", "grama", "lua", "nuvem", "neve", "artesao", "estrela"]),
  renegado: z.boolean(),
  rank: texto,
  afiliacao: texto,
  ameaca: texto,
  cor: z.string().regex(/^#[0-9a-f]{6}$/i),
  resumo: texto,
  biografia: texto,
  habilidades: z.array(texto).max(60),
  retrato: imagemArquivo,
  cena: imagemArquivo.optional(),
  playerId: z.string().max(100).nullable(),
}).strict();

export type PersonagemArkham = z.infer<typeof fichaArquivo>;
