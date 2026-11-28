export type Raridade = "comum" | "raro" | "epico" | "lendario";

export type Categoria =
  | "Armas"
  | "Pergaminhos"
  | "Jutsus"
  | "Equipamentos"
  | "Consumíveis";

export type FiltroCategoria = "Todos" | Categoria;

export type IconeItemId =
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

export type IconeUiId =
  | "i-loja"
  | "i-eventos"
  | "i-mural"
  | "i-perfil"
  | "i-admin"
  | "i-search"
  | "i-eye"
  | "i-ajustes";

export type ModoTema = "escuro" | "claro" | "sistema";

/** Cor escolhida no formato #RRGGBB maiúsculo (conforme migration 0006_tema_livre.sql). */
export type CorTemaHex = string;

export interface PreferenciasTema {
  mode: ModoTema;
  cor: CorTemaHex;
}

export type OrdenacaoLoja = "" | "asc" | "desc" | "rar";

export type TipoPostMural = "aviso" | "venda" | "troca" | "procura";

export type StatusNota = "pendente" | "feito" | "gerado";

export type CargoUsuario = "jogador" | "admin" | "dono";

export type CorNotaItem =
  | "verde"
  | "azul"
  | "roxo"
  | "dourado"
  | "vermelho"
  | "cinza";

export type AbaTecnica = "base" | "despertar" | "finalizacao";

export type TipoTecnica =
  | "basico"
  | "especial"
  | "variante"
  | "passiva"
  | "combo"
  | "ultimate";

export interface StatTecnica {
  rotulo: string;
  valor: string;
}

export interface NotaItem {
  id: number;
  rotulo: string;
  valor: string;
  cor: CorNotaItem;
  ordem: number;
  updatedAt?: string;
}

export interface TecnicaItem {
  id: number;
  aba: AbaTecnica;
  nome: string;
  tipo: TipoTecnica;
  descricao: string;
  midiaUrl?: string | null;
  midiaTipo?: "imagem" | "video" | null;
  tags: string[];
  stats: StatTecnica[];
  ordem: number;
  updatedAt?: string;
}

export interface ItemLoja {
  id: number;
  slug: string;
  nome: string;
  categoria: Categoria;
  raridade: Raridade;
  preco: number;
  /** null = estoque ilimitado (conforme public.itens.estoque em 0001_schema.sql) */
  estoque: number | null;
  limitePorJogador?: number | null;
  eventoNome?: string | null;
  icone: IconeItemId;
  imagemUrl?: string | null;
  descricao: string;
  descricaoLonga?: string | null;
  descontoEvento?: number;
  ativo?: boolean;
  notas?: NotaItem[];
  tecnicas?: TecnicaItem[];
}

export interface ItemInventario {
  id: string;
  nome: string;
  raridade: Raridade;
  icone: IconeItemId;
  quantidade: number;
}

export interface TransacaoRyo {
  id: string;
  data: string;
  descricao: string;
  valor: number;
}

export interface PostMuralItem {
  id: string;
  tipo: TipoPostMural;
  titulo: string;
  texto: string;
  autor: string;
  horario: string;
  fixado?: boolean;
}

export interface NotaJogador {
  id: string;
  notaDbId?: number;
  texto: string;
  tipo?: string | null;
  status: StatusNota;
  alteradoPor: string;
  alteradoEm: string;
}

export interface JogadorPerfil {
  id: string;
  nome: string;
  usuario: string;
  avatarUrl?: string | null;
  vila: string;
  cla?: string | null;
  rank: string;
  cargo: CargoUsuario;
  ryo: number;
  notas: NotaJogador[];
}

export interface RegistroAuditoria {
  id: string;
  horario: string;
  staff: string;
  acao: string;
  valorAnterior?: string;
  valorNovo?: string;
}

export interface EventoAgenda {
  id: string;
  nome: string;
  descricao: string;
  faixa: string;
  ativo: boolean;
  fimIso?: string | null;
}

export interface ToastAcao {
  label: string;
  onClick: () => void;
}

export interface EstadoToast {
  mensagem: string;
  erro?: boolean;
  visivel: boolean;
  acao?: ToastAcao;
}

export interface InitialAppData {
  modoSupabase: boolean;
  autenticado: boolean;
  usuarioAtual: JogadorPerfil | null;
  itens: ItemLoja[];
  inventario: ItemInventario[];
  extrato: TransacaoRyo[];
  posts: PostMuralItem[];
  jogadores: JogadorPerfil[];
  auditoria: RegistroAuditoria[];
  eventos: EventoAgenda[];
  vendasHoje: number;
  temaInicial?: PreferenciasTema;
}
