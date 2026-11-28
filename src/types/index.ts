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

export type CorDestaque =
  | "vermelho"
  | "verde"
  | "azul"
  | "roxo"
  | "laranja"
  | "rosa";

export interface PreferenciasTema {
  mode: ModoTema;
  accent: CorDestaque;
}

export type OrdenacaoLoja = "" | "asc" | "desc" | "rar";

export type TipoPostMural = "aviso" | "venda" | "troca" | "procura";

export type StatusNota = "pendente" | "feito" | "gerado";

export type CargoUsuario = "jogador" | "admin" | "dono";

export interface ItemLoja {
  id: number;
  /** Igual a itens.slug no banco; a página do item é /loja/[slug]. */
  slug: string;
  nome: string;
  categoria: Categoria;
  raridade: Raridade;
  preco: number;
  estoque: number;
  icone: IconeItemId;
  descricao: string;
  descontoEvento?: number;
  ativo?: boolean;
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
  texto: string;
  status: StatusNota;
  alteradoPor: string;
  alteradoEm: string;
}

export interface JogadorPerfil {
  id: string;
  nome: string;
  usuario: string;
  vila: string;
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
