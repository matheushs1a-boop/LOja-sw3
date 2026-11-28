export type Rarity = "comum" | "raro" | "epico" | "lendario";

export type Category =
  | "Armas"
  | "Pergaminhos"
  | "Jutsus"
  | "Equipamentos"
  | "Consumíveis";

export type CategoryFilter = "Todos" | Category;

export type GlyphId =
  | "kunai"
  | "shuriken"
  | "scroll"
  | "flame"
  | "mask"
  | "flask"
  | "vest"
  | "pill"
  | "spiral"
  | "sword";

export type UiIconId =
  | "i-loja"
  | "i-eventos"
  | "i-mural"
  | "i-perfil"
  | "i-admin"
  | "i-search"
  | "i-eye";

export type SortOrder = "" | "asc" | "desc" | "rar";

export type MuralKind = "aviso" | "venda" | "troca" | "procura";

export type NoteStatus = "pendente" | "feito" | "gerado";

export type UserRole = "jogador" | "admin" | "dono";

export interface ShopItem {
  id: number;
  nome: string;
  categoria: Category;
  raridade: Rarity;
  preco: number;
  estoque: number;
  icone: GlyphId;
  descricao: string;
  descontoEvento?: number;
  ativo?: boolean;
}

export interface InventoryEntry {
  nome: string;
  raridade: Rarity;
  icone: GlyphId;
  quantidade: number;
}

export interface RyoTransaction {
  id: string;
  data: string;
  descricao: string;
  valor: number;
}

export interface MuralPost {
  id: string;
  tipo: MuralKind;
  titulo: string;
  texto: string;
  autor: string;
  horario: string;
  fixado?: boolean;
}

export interface PlayerNote {
  id: string;
  texto: string;
  status: NoteStatus;
  alteradoPor: string;
  alteradoEm: string;
}

export interface PlayerProfile {
  id: string;
  nome: string;
  usuario: string;
  vila?: string;
  rank?: string;
  cargo: UserRole;
  ryo: number;
  notas: PlayerNote[];
}

export interface AuditLogEntry {
  id: string;
  horario: string;
  staff: string;
  acao: string;
}

export interface EventSchedule {
  id: string;
  nome: string;
  descricao: string;
  faixa: string;
  ativo?: boolean;
}

export interface ToastState {
  message: string;
  error?: boolean;
  visible: boolean;
}
