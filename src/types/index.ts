export type Raridade = "comum" | "raro" | "epico" | "lendario";

/** Categorias da loja do bot Iro (tabela categorias, migration 0012). */
export type Categoria =
  | "Genética"
  | "Espada"
  | "Estilo de Luta"
  | "Armas Ninjas"
  | "Elementais"
  | "Arte Sábia"
  | "Bijuus"
  | "Upgrades";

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
  | "i-missoes"
  | "i-eventos"
  | "i-mural"
  | "i-perfil"
  | "i-admin"
  | "i-search"
  | "i-eye"
  | "i-ajustes"
  | "i-clock"
  | "i-down"
  | "i-plus"
  | "i-edit"
  | "i-trash"
  | "i-up"
  | "i-img"
  | "i-x"
  | "i-back"
  | "i-card"
  | "i-som"
  | "i-play"
  | "i-pause";

export type ModoTema = "escuro" | "claro" | "sistema";

/** Cor escolhida no formato #RRGGBB maiúsculo (conforme migration 0006_tema_livre.sql). */
export type CorTemaHex = string;

/** Quanto a cor escolhida tinge a loja (como no protótipo loja-sw3.html). */
export type NivelAdaptacao = "sutil" | "harmonica" | "imersiva";

export interface PreferenciasTema {
  mode: ModoTema;
  cor: CorTemaHex;
  /** Padrão "harmonica". Fica no cookie sw3-tema (o perfil no banco guarda só modo e cor). */
  nivel?: NivelAdaptacao;
  /** Letras japonesas sutis no fundo (padrão true; cookie sw3-tema { modo, cor, kana }). */
  kana?: boolean;
}

export type MissaoTipo = "diaria" | "intermediaria" | "avancada";
export type MissaoRank = "S" | "A" | "B" | "C" | "D";
export type MissaoEstado = "disponivel" | "em_andamento" | "aguardando" | "recarga";

/** Recompensa extra de missão (migration 0035). Item = public.itens.id + quantidade. */
/** Formato único de recompensa (missoes.recompensas_extras e conceder_recompensas, 0035/0047). */
export type RecompensaExtra =
  | { tipo: "sryo" | "stoken" | "xp"; valor: number }
  | { tipo: "item"; valor: number; itemId: number; nome?: string }
  | { tipo: "lootbox"; valor: number; lootboxId: number; nome?: string; /** Orbs por lootbox (1–8); omitido = padrão do tipo. */ esferas?: number }
  /** Item de RP sem cadastro no bot: vira nota para a staff entregar. */
  | { tipo: "rp"; valor: number; nome: string };

export interface MissaoPainel {
  id: number;
  titulo: string;
  descricao: string;
  tipo: MissaoTipo;
  rank: MissaoRank;
  recompensaRyo: number;
  recompensaTipo: "xp" | "sryo" | "stoken";
  recompensaValor: number;
  /** Além da principal: mais moedas, XP ou itens. */
  recompensasExtras?: RecompensaExtra[];
  estado: MissaoEstado;
  disponivelEm?: string | null;
  iniciadaEm?: string | null;
  registroId?: number | null;
  motivoRejeicao?: string | null;
}

export interface RelatoMissaoFila {
  registroId: number;
  missaoId: number;
  missaoTitulo: string;
  missaoRank: MissaoRank;
  recompensaRyo: number;
  recompensaTipo: "xp" | "sryo" | "stoken";
  recompensaValor: number;
  jogadorId: string;
  jogadorNome: string;
  jogadorUsuario: string;
  relato: string;
  entregueEm: string;
}

export type OrdenacaoLoja = "" | "asc" | "desc" | "rar";

export type TipoPostMural = "aviso" | "venda" | "troca" | "procura";

export type StatusNota = "pendente" | "feito" | "gerado";

/** "staff" = cargo Mod do Discord: mesmas capacidades do ADM (só o DONO muda cargos). */
export type CargoUsuario = "jogador" | "staff" | "admin" | "dono";

export type CorNotaItem =
  | "verde"
  | "azul"
  | "roxo"
  | "dourado"
  | "vermelho"
  | "cinza";

export type AbaTecnica = string;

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
  abaRotulo?: string | null;
  nome: string;
  tipo: TipoTecnica;
  descricao: string;
  comando?: string | null;
  condicoes?: string | null;
  requisitos?: string[];
  detalhes?: string | null;
  midiaUrl?: string | null;
  midiaPath?: string | null;
  midiaTipo?: "imagem" | "video" | null;
  tags: string[];
  stats: StatTecnica[];
  ordem: number;
  updatedAt?: string;
}

export interface ItemLoja {
  id: number;
  lethItemId?: string;
  slug: string;
  nome: string;
  categoria: Categoria;
  raridade: Raridade;
  preco: number;
  /** null = estoque ilimitado (conforme public.itens.estoque em 0001_schema.sql) */
  estoque: number | null;
  limitePorJogador?: number | null;
  eventoId?: number | null;
  eventoNome?: string | null;
  icone: IconeItemId;
  imagemUrl?: string | null;
  descricao: string;
  descricaoCatalogo?: string;
  descricaoLonga?: string | null;
  descontoPct?: number;
  descontoEvento?: number;
  novo?: boolean;
  ativo?: boolean;
  ativoCatalogo?: boolean;
  /** true quando o estoque do bot não vende (retirado ou excluído lá), mesmo ligado no catálogo. */
  foraDeVenda?: boolean;
  /** true quando a staff já importou/gerencia as técnicas no banco (substitui o JSON estático). */
  tecnicasGerenciadas?: boolean;
  /** Pode ir para troca/venda entre players (flag da staff, migration 0053). */
  negociavel?: boolean;
  notas?: NotaItem[];
  tecnicas?: TecnicaItem[];
  /** Campos extras do catálogo gerado a partir do ZIP do bot + thumbs */
  estiloId?: string | null;
  aspecto?: string | null;
  gatilhos?: string[];
  rank?: string | null;
  requisito?: string | null;
  cor?: string | null;
  totalGolpes?: number;
  falhando?: boolean;
  falhas?: string[];
  gifsFalhando?: number;
  semDadosZip?: boolean;
}

export interface ItemInventario {
  id: string;
  itemId?: number;
  lethItemId?: string;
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
  moeda?: "sryo" | "token";
}

export interface AnexoImagemMural {
  id: string;
  nome: string;
  url: string;
  /** Caminho no bucket mural-imagens (para editar/reordenar). */
  path?: string;
}

export interface AnexoArquivoMural {
  id: string;
  nome: string;
  tamanho?: string;
  url: string;
}

export interface PostMuralItem {
  id: string;
  tipo: TipoPostMural;
  titulo: string;
  texto: string;
  textoCompleto?: string;
  autor: string;
  meu?: boolean;
  horario: string;
  fixado?: boolean;
  imagens?: AnexoImagemMural[];
  arquivos?: AnexoArquivoMural[];
  /** Aviso publicado pela staff (selo STAFF). Migration 0053. */
  deStaff?: boolean;
  /** ISO; nulo = sem limite. */
  expiraEm?: string | null;
  visibilidade?: VisibilidadeMural;
  interacao?: "todos" | "cargos";
  /** O banco já calculou se quem está vendo pode interagir (chamar, propor troca). */
  podeInteragir?: boolean;
  encerrado?: boolean;
  oculto?: boolean;
  pendente?: boolean;
  editado?: boolean;
  autorInfo?: AutorMural;
  /** Venda: preço (migration 0055). */
  precoSryo?: number | null;
  precoStoken?: number | null;
  aceitaPropostas?: boolean;
  /** Itens do anúncio com a imagem do catálogo (migration 0055). */
  itens?: ItemAnuncioMural[];
}

export interface ItemAnuncioMural {
  itemId: number;
  quantidade: number;
  papel: "oferece" | "quer";
  nome: string;
  slug: string | null;
  imagemUrl: string | null;
  raridade: Raridade;
}

export type VisibilidadeMural = "todos" | "logados" | "staff" | "cargos";

/** Identidade do autor no card e no mini perfil. */
export interface AutorMural {
  id: string;
  nome: string;
  discord: string | null;
  discordId: string | null;
  /** Foto da ficha shinobi, senão o avatar do Discord. */
  foto: string | null;
  cla: string | null;
  rank: string | null;
  cargo: CargoUsuario | null;
}

/** Cargo do Discord para escolher quem vê / quem interage num anúncio. */
export interface CargoDiscordOpcao {
  id: string;
  nome: string;
  categoria: string;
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

export interface MissoesPorRank {
  S: number;
  A: number;
  B: number;
  C: number;
  D: number;
}

export interface JogadorPerfil {
  id: string;
  nome: string;
  usuario: string;
  avatarUrl?: string | null;
  vila: string;
  vilaKanji?: string | null;
  simbolo?: string | null;
  renegado?: boolean;
  cla?: string | null;
  equipe?: string | null;
  especialidades?: string[];
  rank: string;
  cargo: CargoUsuario;
  /** S Ryō no bot Iro (player_status.sryo). */
  ryo: number;
  /** S Token no bot Iro (player_status.s_token). */
  stoken: number;
  /**
   * Ryō do bot (player_vars.vars ->> 'ryo'): OUTRA moeda, não é o `ryo` acima (que é S Ryō).
   * Ausente = não lido. Mostrar sempre com MoedaRyoBot.
   */
  ryoBot?: number;
  /** XP total no bot Iro (player_status.xp). Ausente = não lido. */
  xp?: number;
  /** Unlimited (3º limite quebrado no bot): nível sem teto. */
  semTetoNivel?: boolean;
  /** Nível derivado do xp (0–100; passa disso com Unlimited), pela regra do bot. */
  nivel?: number;
  notas: NotaJogador[];
  /** Ficha oficial (ninja_fichas). */
  elementos?: string[];
  missoes?: MissoesPorRank;
  missoesTotal?: number;
  observacao?: string | null;
  retratoUrl?: string | null;
  kekkei?: string | null;
  /** false = primeiro acesso: ainda não confirmou o nome do ninja (migration 0018). */
  cadastroCompleto?: boolean;
}

export interface RegistroAuditoria {
  id: string;
  horario: string;
  staff: string;
  acao: string;
  valorAnterior?: string;
  valorNovo?: string;
  /** Código bruto da ação no banco (ex.: combate_alteracao, update). */
  tipo?: string;
  staffId?: string | null;
  jogadorId?: string | null;
  criadoEmIso?: string;
  // Daqui para baixo: só com a migration 0082 (auditoria_lista).
  staffAvatar?: string | null;
  staffCargo?: string | null;
  acaoCodigo?: string;
  alvoTabela?: string | null;
  alvoId?: string | null;
  local?: string | null;
  motivo?: string | null;
  jogador?: string | null;
  /** Só os campos que mudaram, com textos cortados. O registro completo vem ao abrir. */
  antes?: unknown;
  depois?: unknown;
  compra?: {
    quantidade: number; estornadas: number; codigo: string | null; imagem: string | null;
    sryo?: number; stoken?: number; ryo?: number;
  } | null;
  /** Caminho do item depois de /loja/, quando ele ainda existe. */
  itemSlug?: string | null;
  reversao?: { por: string; em: string } | null;
  pode?: "retroceder" | "restaurar" | "estornar" | null;
}

/** Resposta de auditoria_previa (migration 0081). */
export interface PreviaReversao {
  tipo: "edicao" | "exclusao" | "saldo" | "inventario" | "estorno" | null;
  pode: boolean;
  impedimento: string | null;
  avisos?: string[];
  campos?: { campo: string; grupo: string; atual: unknown; volta: unknown; conflito: string | null; opcional?: boolean }[];
  comprada?: number;
  estornada?: number;
  tem?: number;
  maximo?: number;
  valores?: { n: number; sryo: number; stoken: number; ryo: number }[];
}

export interface PerfilAuditoriaRelacionado {
  nome: string;
  usuario?: string | null;
}

export interface RegistroAuditoriaDetalhePayload {
  acaoCodigo?: string | null;
  alvoTabela?: string | null;
  alvoId?: string | null;
  criadoEmIso?: string | null;
  dadosAntes?: unknown;
  dadosDepois?: unknown;
  perfisRelacionados?: Record<string, PerfilAuditoriaRelacionado>;
}

export interface EventoAgenda {
  id: string;
  nome: string;
  descricao: string;
  faixa: string;
  ativo: boolean;
  status?: "live" | "soon" | "ended";
  fimIso?: string | null;
  /** Dados crus do banco, usados pelo editor da staff. */
  inicioIso?: string | null;
  descontoPct?: number;
  habilitado?: boolean;
  kanji?: string | null;
  thumb?: string | null;
  thumbImg?: string | null;
  recompensa?: string | null;
  requisito?: string | null;
  localRp?: string | null;
  detalhes?: string | null;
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
  catalogoIndisponivel?: boolean;
  /** Imagem da moeda Ryō escolhida pela staff; null = padrão. */
  ryoImagemUrl?: string | null;
  /** Alguma leitura do banco falhou: a sincronização descarta esta resposta. */
  leituraFalhou?: boolean;
  autenticado: boolean;
  sessaoSupabaseId?: string | null;
  usuarioAtual: JogadorPerfil | null;
  itens: ItemLoja[];
  inventario: ItemInventario[];
  extrato: TransacaoRyo[];
  jogadores: JogadorPerfil[];
  pendenciasNotas?: number;
  eventos: EventoAgenda[];
  /** false quando esta leitura não trouxe o extrato (só /perfil traz). */
  extratoCarregado?: boolean;
  /** Contagem leve de notas pendentes para o selo do topo (sem carregar todos os jogadores). */
  notasPendentesCount?: number;
  temaInicial?: PreferenciasTema;
  garganta?: GargantaEstadoInicial;
}

/* ===================== Staff: auditoria filtrável e combate (0011) ===================== */

export type RegistroAuditoriaDetalhe = RegistroAuditoria;

export interface MissaoAdmin {
  id: number;
  titulo: string;
  descricao: string;
  tipo: MissaoTipo;
  rank: MissaoRank;
  recompensaRyo: number;
  recompensaTipo: "xp" | "sryo" | "stoken";
  recompensaValor: number;
  recompensasExtras: RecompensaExtra[];
  ativa: boolean;
}

export interface MissaoEmAndamentoStaff {
  registroId: number;
  codigo: string;
  missaoTitulo: string;
  jogadorNome: string;
  jogadorUsuario: string;
  iniciadaEm: string;
}

export type CombateStatus = "inscricoes" | "em_andamento" | "encerrado";
export type RecursoCombate = "hp" | "chakra" | "escudo";

export interface EstadoRecursos {
  hp: number;
  hpMax: number;
  chakra: number;
  chakraMax: number;
  escudo: number;
  escudoMax: number;
}

export interface PassivaCombate {
  id: number;
  nome: string | null;
  descricao: string | null;
  oculta: boolean;
  ordem?: number;
}

export interface ParticipanteCombate extends EstadoRecursos {
  jogadorId: string;
  nome: string;
  usuario: string;
  avatarUrl?: string | null;
  rank: string;
  vila: string;
  inscritoEm: string;
  recompensaPaga: number | null;
  efeitos?: string[];
}

export interface EventoCombate {
  id: number;
  lote: string;
  autor: string;
  alvo: string;
  acao: string;
  recurso: RecursoCombate | null;
  delta: number | null;
  antes: Record<string, number> | null;
  depois: Record<string, number> | null;
  desfeito: boolean;
  criadoEm: string;
  publico?: boolean;
  texto?: string | null;
  tipoIcone?: "dano" | "turno" | "boss" | "passiva" | "cura" | null;
}

export interface CombateResumoLista {
  id: number;
  missaoId: number;
  missaoTitulo: string;
  status: CombateStatus;
  bossNome: string;
  participantes: number;
}

export interface CombateDetalhe extends CombateResumoLista {
  bossTitulo?: string;
  bossImagemUrl: string | null;
  bossHp: number;
  bossHpMax: number;
  recompensaRyo: number;
  rodada?: number;
  vezAtual?: number;
  posVisual?: number;
  ordem?: string[];
  pularCaidos?: boolean;
  passivas?: PassivaCombate[];
  lista: ParticipanteCombate[];
  eventos: EventoCombate[];
}

export interface CombateVisaoJogador {
  id: number;
  missaoId: number;
  missaoTitulo: string;
  status: CombateStatus;
  rodada: number;
  vezAtual: number;
  posVisual: number;
  ordem: string[];
  pularCaidos: boolean;
  boss: {
    nome: string;
    titulo: string;
    imagemUrl: string | null;
    hp: number;
    hpMax: number;
  };
  passivas: PassivaCombate[];
  participantes: ParticipanteCombate[];
  eventos: {
    id: number;
    acao: string;
    texto: string | null;
    tipoIcone: "dano" | "turno" | "boss" | "passiva" | "cura" | null;
    recurso: RecursoCombate | null;
    delta: number | null;
    alvo: string;
    criadoEm: string;
  }[];
}

export interface CombateAbertoJogador {
  combateId: number;
  missaoId: number;
  status: CombateStatus;
  jaInscrito: boolean;
}

export interface TimerMissaoJogador {
  missaoId: number;
  titulo: string;
  tipo: MissaoTipo;
  rank: MissaoRank;
  estado: MissaoEstado;
  disponivelEm: string | null;
  iniciadaEm: string | null;
  registroId: number | null;
}

export interface DetalheJogadorStaff {
  inventario: { itemId: number; nome: string; quantidade: number }[];
  extrato: TransacaoRyo[];
  /** Máximos do bot Iro (player_status) ou da ficha base (ninja_fichas). */
  maximos: { hpMax: number | null; chakraMax: number | null; escudoMax: number | null } | null;
  fichaBase?: { hpMax: number; chakraMax: number; escudoMax: number };
  anotacaoInterna?: string;
  timersMissoes?: TimerMissaoJogador[];
}

/* ===================== Garganta — Mercado Negro (0015) ===================== */

export type GargantaAbaAlvo =
  | "/loja"
  | "/missoes"
  | "/eventos"
  | "/mural"
  | "/perfil"
  | "/ajustes";

export type GargantaDiscrecao = "sutil" | "media" | "visivel";

export type GargantaIntensidade = "perturbador" | "pesadelo" | "abismo";

export type GargantaEfeitoTexto = "normal" | "borrado" | "frenetico";

export type GargantaMoeda = "sryo" | "stoken";

export interface GargantaConfig {
  ativa: boolean;
  abaAlvo: GargantaAbaAlvo;
  /** Coordenada horizontal (4–94%) onde a rachadura se esconde. */
  posX: number;
  /** Coordenada vertical (14–88%) onde a rachadura se esconde. */
  posY: number;
  discrecao: GargantaDiscrecao;
  intensidade: GargantaIntensidade;
  titulo: string;
  subtitulo: string;
  expiraEm: string | null;
  spawnId: string;
  updatedAt?: string | null;
}

export interface GargantaItem {
  id: number;
  nome: string;
  descricao: string;
  moeda: GargantaMoeda;
  preco: number;
  /** null = estoque ilimitado */
  estoque: number | null;
  raridade: Raridade;
  efeitoTexto: GargantaEfeitoTexto;
  imagemUrl: string | null;
  ativo: boolean;
  ordem: number;
  /** Preço em cada moeda (null = não aceita). `moeda`/`preco` espelham o preço principal. */
  precoSryo: number | null;
  precoStoken: number | null;
  categoria: string;
  /** null = sem limite por player */
  limitePorPlayer: number | null;
  /** Validade: some da vitrine depois disso (null = não vence) */
  expiraEm: string | null;
  /** Pode ser dado como recompensa (lootbox, cupons, missões, eventos) */
  recompensa: boolean;
  /** "Excluído": fica guardado para o histórico, fora da vitrine */
  arquivado: boolean;
}

export interface GargantaEstadoInicial {
  config: GargantaConfig;
  itens: GargantaItem[];
  tabelaAusente?: boolean;
}

/** "misto" = parte em S Token (escolhida pelo jogador) e o resto em S Ryō. */
export type MoedaCompra = "sryo" | "stoken" | "misto";

export interface CupomAdmin {
  id: number;
  codigo: string;
  descontoPct: number;
  inicioIso: string | null;
  fimIso: string | null;
  usosMax: number | null;
  usos: number;
  usosPorJogador: number;
  ativo: boolean;
  criadoEm: string;
  /** Prêmios entregues no resgate (0047). Vazio = cupom só de desconto. */
  premios: RecompensaExtra[];
  /** Resgates de prêmio já feitos (cupom_resgates). */
  resgates: number;
}
