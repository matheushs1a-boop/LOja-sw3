/**
 * Equipes montadas pela staff (migration 0057).
 * Limite de membros contando o dono da ficha. Se mudar aqui, mude também
 * `public.equipe_max_membros()` no banco (ele é quem garante de verdade).
 */
export const MAX_MEMBROS_EQUIPE = 4;

export const BUCKET_EQUIPE_NPC = "equipe-npc";

export interface MembroEquipe {
  /** id da linha em equipe_membros (null na equipe antiga, pelo texto da ficha). */
  membroId: number | null;
  tipo: "jogador" | "npc";
  /** Jogador real: id do perfil (abre /ninja/[id]). NPC: null. */
  jogadorId: string | null;
  nome: string;
  discord: string | null;
  avatarUrl: string | null;
  descricao: string | null;
}

export interface EquipeDoJogador {
  /** false = tabelas da 0057 ainda não existem no banco: usa a equipe antiga (texto da ficha). */
  disponivel: boolean;
  equipe: { id: number; nome: string } | null;
  membros: MembroEquipe[];
}
