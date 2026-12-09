/**
 * Regras de exibição do mural (migration 0053). As regras de verdade
 * (quem vê, quem publica, prazo, limite) ficam no banco; aqui só textos e opções.
 */
import type { CargoUsuario, TipoPostMural, VisibilidadeMural } from "@/types";

export type DuracaoMural = "1h" | "6h" | "24h" | "3d" | "7d" | "30d" | "custom" | "sem_limite";

export const DURACOES_MURAL: readonly { id: DuracaoMural; label: string; soStaff?: boolean }[] = [
  { id: "1h", label: "1 hora" },
  { id: "6h", label: "6 horas" },
  { id: "24h", label: "24 horas" },
  { id: "3d", label: "3 dias" },
  { id: "7d", label: "7 dias" },
  { id: "30d", label: "30 dias" },
  { id: "custom", label: "Escolher data e hora" },
  { id: "sem_limite", label: "Sem limite (staff)", soStaff: true },
];

export const VISIBILIDADES_MURAL: readonly { id: VisibilidadeMural; label: string; soStaff?: boolean }[] = [
  { id: "todos", label: "Todos (até sem login)" },
  { id: "logados", label: "Só jogadores logados" },
  { id: "staff", label: "Só staff", soStaff: true },
  { id: "cargos", label: "Cargos específicos" },
];

/** Filtros do topo: Todos · Aviso (Staff / Players) · Venda · Troca · Procura. */
export type FiltroMural = "todos" | "aviso_staff" | "aviso_players" | Exclude<TipoPostMural, "aviso">;

export function passaNoFiltro(
  post: { tipo: TipoPostMural; deStaff?: boolean },
  filtro: FiltroMural,
): boolean {
  if (filtro === "todos") return true;
  if (filtro === "aviso_staff") return post.tipo === "aviso" && Boolean(post.deStaff);
  if (filtro === "aviso_players") return post.tipo === "aviso" && !post.deStaff;
  return post.tipo === filtro;
}

/** "expira em 2 dias", "expira em 5 h", "expira em 20 min" ou "Permanente". */
export function textoExpiracao(expiraEm: string | null | undefined, agora = Date.now()): string {
  if (!expiraEm) return "Permanente";
  const ms = new Date(expiraEm).getTime() - agora;
  if (!Number.isFinite(ms)) return "Permanente";
  if (ms <= 0) return "Expirado";
  const min = Math.floor(ms / 60_000);
  const h = Math.floor(min / 60);
  if (h >= 48) return `expira em ${Math.floor(h / 24)} dias`;
  if (h >= 24) return "expira em 1 dia";
  if (h >= 1) return `expira em ${h} h`;
  return `expira em ${Math.max(min, 1)} min`;
}

export const ROTULO_CARGO: Record<CargoUsuario, string | null> = {
  jogador: null,
  staff: "Mod",
  admin: "ADM",
  dono: "Dono",
};

/** datetime-local (hora do aparelho) -> ISO; vazio -> null. */
export function campoDataParaIso(valor: string): string | null {
  if (!valor) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** URL pública de uma imagem do bucket do mural. */
export function urlImagemMural(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return `${base}/storage/v1/object/public/mural-imagens/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export function linkPerfilDiscord(discordId: string): string {
  return `https://discord.com/users/${encodeURIComponent(discordId)}`;
}

/** Bloco "Configurações" do formulário (o servidor valida e o banco confere de novo). */
export interface ConfigAnuncioMural {
  duracao: DuracaoMural;
  /** ISO, quando duracao = custom. */
  expiraEm?: string | null;
  visibilidade: VisibilidadeMural;
  visivelCargos: string[];
  interacao: "todos" | "cargos";
  interacaoCargos: string[];
}
