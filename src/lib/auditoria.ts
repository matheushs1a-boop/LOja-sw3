import type { PerfilAuditoriaRelacionado, RegistroAuditoria } from "@/types";

export const TIPOS_AUDITORIA = {
  saldo: "Saldo",
  nota: "Nota",
  missao: "Missão",
  combate: "Combate",
  garganta: "Garganta",
  item: "Item",
  compras: "Compra",
} as const;

/** Onde aconteceu. Os códigos vêm de auditoria_local (migration 0082). */
export const LOCAIS_AUDITORIA = {
  loja: "Loja de S Ryō",
  loja_ryo: "Loja de Ryō",
  painel: "Painel da staff",
  missoes: "Missões",
  mural: "Mural",
  combate: "Combate",
  garganta: "Garganta",
  equipes: "Equipes",
  perfil: "Perfil e ficha",
  sorteios: "Giros e prêmios",
  bot: "Bot Iro",
} as const;

export type LocalAuditoria = keyof typeof LOCAIS_AUDITORIA;

export type TipoAuditoria = "todos" | keyof typeof TIPOS_AUDITORIA;
export type TomSeloAuditoria = "neutro" | "ok" | "alerta" | "perigo" | "info";

export function rotuloAuditoria(tipo?: string) {
  return TIPOS_AUDITORIA[tipo as keyof typeof TIPOS_AUDITORIA] ?? "Item";
}

export interface AcaoAuditadaPartes {
  acaoCodigo: string;
  alvoTabela: string | null;
  alvoId: string | null;
}

export interface ContextoResolucaoAuditoria {
  jogadoresPorId?: Map<string, PerfilAuditoriaRelacionado>;
  itensPorId?: Map<string, string>;
  eventosPorId?: Map<string, string>;
  missoesPorId?: Map<string, string>;
  combatesPorId?: Map<string, string>;
  perfisRelacionados?: Record<string, PerfilAuditoriaRelacionado>;
}

export interface DataHoraAuditoria {
  data: string;
  hora: string;
  horaCurta: string;
  dataHora: string;
  completa: string;
  relativa: string;
  iso: string;
}

export interface DestaqueAuditoria {
  rotulo: string;
  valor: string;
  tom?: "neutro" | "positivo" | "negativo" | "moeda";
}

export interface CampoAlteradoAuditoria {
  chave: string;
  rotulo: string;
  antes: string;
  depois: string;
  deltaTexto?: string;
  deltaSinal?: "positivo" | "negativo";
  longo?: boolean;
}

export interface CampoSnapshotAuditoria {
  chave: string;
  rotulo: string;
  valor: string;
  longo?: boolean;
}

export interface AnaliseMudancaAuditoria {
  modo: "criacao" | "edicao" | "exclusao" | "evento" | "sem_dados";
  resumoCurto: string;
  destaques: DestaqueAuditoria[];
  alteracoes: CampoAlteradoAuditoria[];
  inalterados: CampoSnapshotAuditoria[];
  registrados: CampoSnapshotAuditoria[];
  removidos: CampoSnapshotAuditoria[];
  /** Edição antiga que não guardou como era. */
  semAnterior?: boolean;
}

const FUSO_BR = "America/Sao_Paulo";
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ISO_DATA_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const DATA_SIMPLES_RE = /^\d{4}-\d{2}-\d{2}$/;

const FMT_DATA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO_BR,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const FMT_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO_BR,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});
const FMT_HORA_CURTA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO_BR,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const FMT_NUM = new Intl.NumberFormat("pt-BR");

/** Campos internos: não dizem nada para quem lê. */
const CAMPOS_TECNICOS = new Set([
  "id", "updated_at", "atualizado_em", "atualizado_por", "created_at", "criado_em", "criado_por", "slug", "registro",
  "leth_item_id", "item_id", "lote", "snapshot_id", "nota_id", "tecnica_id", "ids", "tecnicas_gerenciadas", "post",
  "compra_id", "autor_id", "equipe_id", "convidado", "convidou", "servidor", "alvo_nome", "editado", "ator_id",
]);
const CAMPOS_ESTOQUE = new Set(["estoque", "quantidade"]);
/** Ações que mudam algo: sem o "antes", a tela avisa em vez de inventar. */
const ACAO_DE_EDICAO_RE =
  /^(update|reordenar|nota_status|item_negociavel|extrato_ocultado|mural_(config|encerrado|ocultado|denuncia_.*)|missao_(entregue|abandonada|aprovada|rejeitada|cancelada_staff|timer_.*)|.*_(editado|editada|editar|arquivado|update))$/;

const TABELAS_ROTULO: Record<string, string> = {
  itens: "Item da loja",
  item_notas: "Nota de item",
  item_tecnicas: "Técnica de item",
  categorias: "Categoria",
  compras: "Compra",
  compras_ryo: "Compra (Loja de Ryō)",
  leth_shop_stock: "Item da Loja de Ryō",
  ryo_item_detalhes: "Detalhes (Loja de Ryō)",
  ryo_item_notas: "Nota (Loja de Ryō)",
  ryo_item_tecnicas: "Técnica (Loja de Ryō)",
  ryo_secoes: "Seção da Loja de Ryō",
  ryo_transacoes: "Transação de S Ryō",
  ryo_ajustes: "Ajuste de Ryō",
  profiles: "Perfil do jogador",
  player_status: "Saldo / Status do jogador",
  player_vars: "Variáveis do bot (Ryō)",
  ninja_fichas: "Ficha ninja",
  inventario: "Inventário",
  player_notes: "Nota da staff",
  missoes: "Missão",
  missoes_jogador: "Entrega de missão",
  combates: "Combate",
  combate_participantes: "Participante de combate",
  combate_passivas: "Passiva de combate",
  garganta_config: "Configuração da Garganta",
  garganta_itens: "Item da Garganta",
  eventos: "Evento",
  cupons: "Cupom",
  loja_config: "Configuração da loja",
  mural_posts: "Publicação do mural",
  mural_denuncias: "Denúncia do mural",
  equipes: "Equipe",
  spin_clas: "Clã do Spin",
  spin_clas_historico: "Histórico do Spin",
  spin_clas_jogador: "Spins do jogador",
  giros_jogador: "Giro do jogador",
  lootbox_tipos: "Lootbox",
  recompensas_entregas: "Entrega de recompensa",
  role_unlocks: "Mapeamento de cargo",
  role_system_config: "Configuração de cargos",
};

const ACOES_ROTULO: Record<string, string> = {
  // Compras e estornos
  compra: "Comprou item na Loja",
  compra_ryo: "Comprou item na Loja de Ryō",
  garganta_compra: "Comprou no Mercado Negro",
  compra_estornada: "Estornou compra",
  compra_ryo_estornada: "Estornou compra (Loja de Ryō)",
  registro_retrocedido: "Retrocedeu uma mudança",
  registro_restaurado: "Restaurou o que foi excluído",

  // Saldos e XP
  ajuste_ryo: "Ajustou S Ryō / S Token",
  ajuste_ryo_bot: "Ajustou Ryō (bot)",
  bot_ajuste_ryo: "Bot ajustou saldo",
  ajuste_xp: "Ajustou XP / Nível",
  extrato_ocultado: "Ocultou registro do extrato",

  // Itens e Loja de Ryō
  item_editado: "Editou item da loja",
  item_negociavel: "Alterou negociação de item",
  reordenar: "Reordenou itens / técnicas",
  ryo_item_criar: "Criou item na Loja de Ryō",
  ryo_item_editar: "Editou item na Loja de Ryō",
  ryo_item_desativar: "Retirou item da Loja de Ryō",
  ryo_item_retirar: "Retirou item da Loja de Ryō",
  ryo_item_reativar: "Reativou item na Loja de Ryō",
  ryo_item_excluir: "Excluiu item da Loja de Ryō",
  ryo_item_descricao: "Editou descrição longa (Loja de Ryō)",
  ryo_item_nota: "Salvou nota (Loja de Ryō)",
  ryo_item_nota_remover: "Removeu nota (Loja de Ryō)",
  ryo_item_tecnica: "Salvou técnica (Loja de Ryō)",
  ryo_item_tecnica_remover: "Removeu técnica (Loja de Ryō)",
  ryo_secao_salvar: "Salvou seção da Loja de Ryō",
  ryo_secao_remover: "Removeu seção da Loja de Ryō",

  // Garganta (Mercado Negro)
  garganta_aberta: "Abriu a Garganta",
  garganta_fechada: "Fechou a Garganta",
  garganta_configurada: "Configurou a Garganta",
  garganta_item_criado: "Criou item na Garganta",
  garganta_item_editado: "Editou item na Garganta",
  garganta_item_arquivado: "Arquivou item na Garganta",
  garganta_item_excluido: "Excluiu item na Garganta",

  // Inventário, recompensas, lootbox e spin
  inventario_ajuste: "Ajustou inventário",
  recompensa_concedida: "Concedeu recompensa",
  giro_realizado: "Realizou giro",
  fanmade_escolhida: "Escolheu Kekkei Fanmade",
  cla_escolhido: "Escolheu clã",
  spin_cla: "Girou Spin de Clãs",
  spin_cla_editado: "Editou clã no Spin",
  spin_cla_extra: "Alterou spins extras de clã",
  spin_cla_resetado: "Resetou spins de clã",
  lootbox_criada: "Criou lootbox",
  lootbox_editada: "Editou lootbox",
  lootbox_ativada: "Ativou lootbox",
  lootbox_desativada: "Desativou lootbox",

  // Missões
  missao_iniciada: "Iniciou missão",
  missao_entregue: "Entregou missão",
  missao_abandonada: "Abandonou missão",
  missao_aprovada: "Aprovou missão",
  missao_rejeitada: "Rejeitou missão",
  missao_concluida_codigo: "Concluiu missão por código",
  missao_cancelada_staff: "Cancelou missão (staff)",
  missao_timer_definido: "Definiu recarga de missão",
  missao_timer_zerado: "Zerou recarga de missão",

  // Notas da staff
  nota_criada: "Criou nota",
  nota_editada: "Editou nota",
  nota_excluida: "Excluiu nota",
  nota_status: "Alterou status da nota",
  notas_entregues_lote: "Marcou notas como entregues em lote",

  // Combate / RAID
  combate_aberto: "Abriu combate",
  combate_alteracao: "Alterou estado do combate",
  combate_boss_editado: "Editou Boss do combate",
  combate_desfeito: "Desfez jogada no combate",
  combate_encerrado: "Encerrou combate",
  combate_inscricoes_fechadas: "Fechou inscrições do combate",
  combate_pagamento: "Pagou recompensa de combate",
  combate_participou: "Entrou no combate",
  combate_passiva_revelada: "Revelou passiva do Boss",
  ficha_combate_editada: "Editou ficha de combate",

  // Perfil, ficha, equipe e mural
  nome_ninja_editado: "Alterou nome ninja",
  conta_anonimizada: "Anonimizou conta",
  cargo: "Mudou cargo",
  mural_publicado: "Publicou no mural",
  mural_editado: "Editou post no mural",
  mural_apagado: "Apagou post no mural",
  mural_encerrado: "Encerrou anúncio no mural",
  mural_moderado: "Moderou post no mural",
  mural_ocultado: "Ocultou post no mural",
  mural_config: "Alterou configuração do mural",
  equipe_criada: "Criou equipe",
  equipe_renomeada: "Renomeou equipe",
  equipe_membro_adicionado: "Adicionou membro na equipe",
  equipe_membro_removido: "Removeu membro da equipe",
  equipe_npc_editado: "Editou NPC da equipe",
  equipe_convite_enviado: "Enviou convite de equipe",
  equipe_convite_cancelado: "Cancelou convite de equipe",
  equipe_convite_recusado: "Recusou convite de equipe",
  squad_convite_enviado: "Enviou convite de equipe (Discord)",
  squad_convite_aceito: "Aceitou convite de equipe (Discord)",
  squad_convite_recusado: "Recusou convite de equipe (Discord)",
  squad_convite_expirado: "Convite de equipe expirou (Discord)",

  // Cargos do Discord
  role_mapping_create: "Criou mapeamento de cargo",
  role_mapping_update: "Editou mapeamento de cargo",
  role_mapping_delete: "Removeu mapeamento de cargo",
  role_system_config_update: "Atualizou configuração de cargos",
};

const ROTULOS_CAMPOS: Record<string, string> = {
  // Identificação / comuns
  id: "ID",
  nome: "Nome",
  titulo: "Título",
  slug: "Slug",
  descricao: "Descrição",
  descricao_longa: "Descrição longa",
  texto: "Texto",
  motivo: "Motivo",
  status: "Status",
  tipo: "Tipo",
  ativo: "Ativo",
  ativa: "Ativa",
  a_venda: "À venda",
  oculto: "Oculto",
  oculta: "Oculta",
  fixado: "Fixado",
  ordem: "Ordem",
  cor: "Cor",
  icone: "Ícone",
  imagem: "Imagem",
  imagem_url: "Imagem",
  categoria: "Categoria",
  categoria_id: "Categoria",
  evento_id: "Evento",
  raridade: "Raridade",
  codigo: "Código",
  modo: "Modo",
  via: "Via",
  origem: "Origem",
  versao: "Versão",
  editado: "Editado",
  excluido: "Excluído",
  visibilidade: "Visibilidade",
  padrao: "Padrão",

  // Jogador / Ficha
  jogador: "Jogador",
  jogador_id: "Jogador",
  ator_id: "Autor",
  nome_ninja: "Nome ninja",
  discord_id: "Discord ID",
  discord_username: "Usuário Discord",
  cargo: "Cargo",
  vila: "Vila",
  rank: "Rank",
  cla: "Clã",
  anterior: "Clã anterior",
  especialidade: "Especialidade",
  kekkei: "Kekkei Genkai",
  avatar: "Avatar",
  avatar_url: "Avatar",
  retrato_url: "Retrato",
  equipe: "Equipe",
  membro: "Membro",
  npc: "NPC",

  // Moedas, preços e compras (E2: S Ryō vs S Token vs Ryō)
  ryo: "Ryō",
  hp_chakra_conflict_policy: "Conflito de HP e Chakra",
  dojutsu_cascade_lower_stages: "Dōjutsu libera estágios menores",
  sync_ttl_seconds: "Intervalo da sincronização (s)",
  sryo: "S Ryō",
  s_token: "S Token",
  saldo_stoken: "S Token",
  stoken: "S Token",
  pago_sryo: "Pago em S Ryō",
  pago_stoken: "Pago em S Token",
  total_ryo: "Total em Ryō",
  saldo_ryo: "Saldo de Ryō",
  moeda: "Moeda",
  preco: "Preço",
  preco_unit: "Preço unitário",
  preco_sryo: "Preço (S Ryō)",
  preco_stoken: "Preço (S Token)",
  total: "Total",
  valor: "Valor",
  saldo: "Saldo",
  delta: "Variação",
  desconto_pct: "Desconto (%)",
  cupom: "Cupom",
  compra_id: "ID da compra",
  estornada: "Estornada",
  negociavel: "Negociável",
  estornadas: "Unidades estornadas",
  comprada: "Unidades compradas",
  devolvido_sryo: "Devolvido em S Ryō",
  devolvido_stoken: "Devolvido em S Token",
  devolvido_ryo: "Devolvido em Ryō",
  lancamento: "Lançamento",
  inicio: "Início",
  fim: "Término",
  recompensas_extras: "Recompensas extras",
  arquivado_em: "Arquivado em",
  arquivado: "Arquivado",
  requisito: "Requisito",
  local_rp: "Local do RP",
  detalhes: "Detalhes",
  kanji: "Kanji",
  kanji_vila: "Kanji da vila",
  thumb: "Capa",
  thumb_img: "Imagem da capa",
  elementos: "Elementos",
  observacao: "Observação",
  taijutsu: "Taijutsu",
  kenjutsu: "Kenjutsu",
  ninjutsu: "Ninjutsu",
  genjutsu: "Genjutsu",
  missoes_s: "Missões rank S",
  missoes_a: "Missões rank A",
  missoes_b: "Missões rank B",
  missoes_c: "Missões rank C",
  missoes_d: "Missões rank D",
  staff_overrides: "Ajustes da ficha",
  retrato_path: "Retrato",
  disponivel_ate: "À venda até",
  limite_por_player: "Limite por player",
  efeito_texto: "Efeito do texto",
  rotulo: "Título da nota",
  encerrado_em: "Encerrado em",
  ativa_em: "Ativa em",
  intensidade: "Intensidade",
  pos_x: "Posição horizontal",
  pos_y: "Posição vertical",
  nome_convidado: "Convidado",
  nome_convidou: "Quem convidou",
  categorias: "Categorias",
  limite_ativos_por_player: "Anúncios ativos por player",
  sem_limite_so_staff: "Sem limite só para a staff",
  max_imagens: "Máximo de imagens",
  convite_troca_min: "Validade do convite de troca (min)",
  troca_desconexao_seg: "Espera por desconexão na troca (s)",
  max_trocas_abertas: "Máximo de trocas abertas",

  // Estoque e itens
  item: "Item",
  item_id: "ID do item",
  item_nome: "Item",
  leth_item_id: "ID do item no bot",
  estoque: "Estoque",
  quantidade: "Quantidade",
  qtd: "Quantidade",
  usos: "Usos",
  limite_por_jogador: "Limite por jogador",
  usos_por_jogador: "Usos por jogador",
  usos_max: "Limite total de usos",
  requisitos: "Requisitos",
  prazo: "Prazo",
  expira_em: "Expira em",
  inicio_em: "Início",
  fim_em: "Término",
  caracteres: "Tamanho (caracteres)",
  tecnica_id: "ID da técnica",
  nota_id: "ID da nota",
  post: "Publicação",
  ids: "Ordem dos IDs",

  // XP / Missões / Recompensas / Spin
  xp: "XP",
  xp_antes: "XP anterior",
  nivel: "Nível",
  nivel_antes: "Nível anterior",
  missao: "Missão",
  missao_id: "Missão",
  recompensa: "Recompensa",
  recompensa_ryo: "Recompensa (S Ryō)",
  recompensa_original: "Recompensa original",
  recompensa_tipo: "Tipo de recompensa",
  recompensa_valor: "Valor da recompensa",
  com_recarga: "Com recarga",
  disponivel_em: "Disponível em",
  horas: "Horas",
  entregues: "Entregues",
  pendentes: "Pendentes",
  premios: "Prêmios",
  extras: "Extras",
  devolveu_gratis: "Devolveu spin grátis",
  resultado: "Resultado",

  // Combate
  combate: "Combate",
  boss: "Boss",
  boss_hp: "HP do Boss",
  boss_hp_max: "HP máximo do Boss",
  hp: "HP",
  hp_max: "HP máximo",
  chakra: "Chakra",
  chakra_max: "Chakra máximo",
  escudo: "Escudo",
  escudo_max: "Escudo máximo",
  acao: "Ação",
  snapshot_id: "ID do snapshot",

  // Garganta / Config / Datas
  aba_alvo: "Aba alvo",
  aberta: "Aberta",
  mural_requer_aprovacao: "Mural requer aprovação",
  teto_ajuste_ryo_diario: "Teto diário de ajuste",
  created_at: "Criado em",
  updated_at: "Atualizado em",
  atualizado_por: "Atualizado por",
  criado_em: "Criado em",
  atualizado_em: "Atualizado em",
};

const VALORES_TRADUZIDOS: Record<string, string> = {
  sryo: "S Ryō",
  stoken: "S Token",
  s_token: "S Token",
  ryo: "Ryō",
  xp: "XP",
  pendente: "Pendente",
  feito: "Entregue no RP",
  gerado: "Ficha/recompensa registrada",
  gratis: "Grátis",
  extra: "Spin extra",
  tubo: "Tubo Células",
  adicionar: "Adicionar / Remover",
  definir: "Definir valor exato",
  nivel: "Definir nível",
  comum: "Comum",
  raro: "Raro",
  epico: "Épico",
  lendario: "Lendário",
  diaria: "Diária",
  intermediaria: "Intermediária",
  avancada: "Avançada",
  inscricoes: "Inscrições abertas",
  em_andamento: "Em andamento",
  encerrado: "Encerrado",
  aviso: "Aviso da staff",
  venda: "Venda",
  troca: "Troca",
  procura: "Procura",
  aguardando: "Aguardando avaliação",
  concluida: "Concluída",
  rejeitada: "Rejeitada",
  abandonada: "Abandonada",
  aberta: "Aberta",
  resolvida: "Resolvida",
  descartada: "Descartada",
  publicado: "Publicado",
  removido: "Removido",
  apagado: "Apagado",
  jogador: "Jogador",
  staff: "Mod",
  admin: "Admin",
  dono: "Dono",
  cupom: "Cupom",
  missao: "Missão",
  combate: "Combate",
  evento: "Evento",
  lootbox: "Lootbox",
  sistema: "Sistema",
  discord: "Discord",
  cla: "Clã",
  fanmade: "Kekkei Fanmade",
  item: "Item",
  todos: "Todos",
};

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function numeroFinito(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v.trim())) {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function textoLimpo(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s : null;
}

function formatarNumero(n: number): string {
  return FMT_NUM.format(n);
}

function formatarDelta(delta: number, unidade?: string): string {
  const sinal = delta > 0 ? "+" : "";
  return `${sinal}${formatarNumero(delta)}${unidade ? ` ${unidade}` : ""}`;
}

function humanizarChave(chave: string): string {
  if (ROTULOS_CAMPOS[chave]) return ROTULOS_CAMPOS[chave];
  const limpa = chave.replace(/_/g, " ").trim();
  return limpa ? limpa.charAt(0).toUpperCase() + limpa.slice(1) : chave;
}

export function rotuloCampoAuditoria(chave: string): string {
  return humanizarChave(chave);
}

export function parsearAcaoAuditoria(texto: string): AcaoAuditadaPartes {
  const limpo = (texto ?? "").trim();
  const m = /^([^\s]+)(?: em ([^\s#]+))?(?: #(.+))?$/.exec(limpo);
  if (!m) {
    return { acaoCodigo: limpo || "acao", alvoTabela: null, alvoId: null };
  }
  return {
    acaoCodigo: m[1],
    alvoTabela: m[2] ?? null,
    alvoId: m[3] ?? null,
  };
}

export function categoriaVisualAuditoria(
  acaoCodigo: string,
  alvoTabela: string | null,
  tipoDb?: string,
): { rotulo: string; tom: TomSeloAuditoria } {
  const a = acaoCodigo.toLowerCase();
  const t = (alvoTabela ?? "").toLowerCase();

  if (a === "compra_estornada" || a === "compra_ryo_estornada") return { rotulo: "Estorno", tom: "alerta" };
  if (a === "garganta_compra") return { rotulo: "Compra Garganta", tom: "perigo" };
  if (a === "compra_ryo" || t === "compras_ryo") return { rotulo: "Compra Ryō", tom: "ok" };
  if (a === "compra" || a.startsWith("compra") || t === "compras") return { rotulo: "Compra", tom: "ok" };

  if (a.startsWith("ryo_item") || a.startsWith("ryo_secao") || t === "leth_shop_stock" || t.startsWith("ryo_item") || t === "ryo_secoes") {
    return { rotulo: "Loja de Ryō", tom: "info" };
  }
  if (a.startsWith("garganta") || t.startsWith("garganta")) return { rotulo: "Garganta", tom: "perigo" };
  if (a === "ajuste_ryo" || a === "ajuste_ryo_bot" || a === "bot_ajuste_ryo" || a === "ajuste_xp" || a === "combate_pagamento" || t === "ryo_transacoes" || t === "ryo_ajustes") {
    return { rotulo: "Saldo / XP", tom: "alerta" };
  }
  if (a.startsWith("combate") || a === "ficha_combate_editada" || t.startsWith("combate")) {
    return { rotulo: "Combate", tom: "perigo" };
  }
  if (a.startsWith("missao") || t === "missoes" || t === "missoes_jogador") {
    return { rotulo: "Missão", tom: "info" };
  }
  if (a.startsWith("nota") || a.startsWith("notas_") || t === "player_notes") {
    return { rotulo: "Nota", tom: "alerta" };
  }
  if (a === "inventario_ajuste" || t === "inventario") {
    return { rotulo: "Inventário", tom: "alerta" };
  }
  if (a.startsWith("spin_") || a.startsWith("giro") || a.startsWith("lootbox") || a === "recompensa_concedida" || t.startsWith("spin_") || t.startsWith("lootbox") || t === "recompensas_entregas") {
    return { rotulo: "Sorteio / Prêmio", tom: "info" };
  }
  if (a.startsWith("mural") || t.startsWith("mural")) {
    return { rotulo: "Mural", tom: "neutro" };
  }
  if (a.startsWith("equipe") || t === "equipes") {
    return { rotulo: "Equipe", tom: "info" };
  }
  if (a === "nome_ninja_editado" || a === "conta_anonimizada" || t === "ninja_fichas" || t === "profiles") {
    return { rotulo: "Ficha / Perfil", tom: "info" };
  }
  if (t === "cupons" || t === "eventos") {
    return { rotulo: "Evento / Cupom", tom: "alerta" };
  }
  if (a.startsWith("role_") || t === "role_unlocks" || t === "role_system_config") {
    return { rotulo: "Cargos", tom: "neutro" };
  }
  if (t === "loja_config") {
    return { rotulo: "Configuração", tom: "neutro" };
  }
  if (t === "itens" || t === "item_notas" || t === "item_tecnicas" || t === "categorias" || a.startsWith("item_") || a === "reordenar") {
    return { rotulo: "Item / Loja", tom: "neutro" };
  }

  switch (tipoDb) {
    case "compras":
      return { rotulo: "Compra", tom: "ok" };
    case "saldo":
      return { rotulo: "Saldo / XP", tom: "alerta" };
    case "garganta":
      return { rotulo: "Garganta", tom: "perigo" };
    case "combate":
      return { rotulo: "Combate", tom: "perigo" };
    case "missao":
      return { rotulo: "Missão", tom: "info" };
    case "nota":
      return { rotulo: "Nota", tom: "alerta" };
    default:
      return { rotulo: rotuloAuditoria(tipoDb), tom: "neutro" };
  }
}

export function descreverAcaoAuditoria(
  acaoCodigo: string,
  alvoTabela: string | null,
  dadosAntes?: unknown,
  dadosDepois?: unknown,
): string {
  const a = acaoCodigo.toLowerCase();
  const t = (alvoTabela ?? "").toLowerCase();

  // Ações de ajuste de saldo: quando temos dados, especifica a moeda exata (E2).
  if (a === "ajuste_ryo") {
    const ref = ehObjeto(dadosDepois) ? dadosDepois : ehObjeto(dadosAntes) ? dadosAntes : null;
    if (ref && ("s_token" in ref || "stoken" in ref || "saldo_stoken" in ref)) {
      return "Ajustou saldo de S Token";
    }
    if (ref && ("sryo" in ref || "ryo" in ref)) {
      return "Ajustou saldo de S Ryō";
    }
    return "Ajustou S Ryō / S Token";
  }

  if (a === "insert" || a === "update" || a === "delete") {
    const verbo = a === "insert" ? "Criou" : a === "update" ? "Editou" : "Excluiu";
    const mapaTabela: Record<string, string> = {
      itens: "item da loja",
      item_notas: "nota de item",
      item_tecnicas: "técnica de item",
      categorias: "categoria",
      eventos: "evento",
      cupons: "cupom",
      missoes: "missão",
      ninja_fichas: "ficha ninja",
      loja_config: "configuração da loja",
      profiles: "perfil do jogador",
    };
    const alvo = mapaTabela[t] ?? (t ? t.replace(/_/g, " ") : "registro");
    return `${verbo} ${alvo}`;
  }

  if (a.startsWith("mural_denuncia_")) {
    const suf = a.replace("mural_denuncia_", "").replace(/_/g, " ");
    if (suf === "ocultar") return "Aceitou denúncia e ocultou o anúncio";
    return suf === "descartar" ? "Descartou denúncia no mural" : `Resolveu denúncia no mural (${suf})`;
  }

  if (ACOES_ROTULO[a]) return ACOES_ROTULO[a];
  return humanizarChave(acaoCodigo);
}

function resolverJogador(id: string | null | undefined, ctx?: ContextoResolucaoAuditoria): string | null {
  if (!id) return null;
  const p = ctx?.perfisRelacionados?.[id] ?? ctx?.jogadoresPorId?.get(id);
  if (!p) return null;
  return p.usuario ? `${p.nome} (@${p.usuario})` : p.nome;
}

function encurtarId(id: string): string {
  if (UUID_RE.test(id)) return `${id.slice(0, 8)}…`;
  return id.length > 24 ? `${id.slice(0, 22)}…` : id;
}

export function descreverAlvoAuditoria(
  alvoTabela: string | null,
  alvoId: string | null,
  ctx?: ContextoResolucaoAuditoria,
  dadosAntes?: unknown,
  dadosDepois?: unknown,
): string | null {
  const t = (alvoTabela ?? "").toLowerCase();
  const d = ehObjeto(dadosDepois) ? dadosDepois : null;
  const a = ehObjeto(dadosAntes) ? dadosAntes : null;
  const nomeNosDados =
    textoLimpo(d?.item) ??
    textoLimpo(d?.item_nome) ??
    textoLimpo(d?.nome) ??
    textoLimpo(d?.titulo) ??
    textoLimpo(d?.missao) ??
    textoLimpo(d?.codigo) ??
    textoLimpo(a?.item) ??
    textoLimpo(a?.item_nome) ??
    textoLimpo(a?.nome) ??
    textoLimpo(a?.titulo) ??
    textoLimpo(a?.codigo);

  if (t === "inventario" && alvoId?.includes(":")) {
    const [jogId, itemId] = alvoId.split(":");
    const jog = resolverJogador(jogId, ctx) ?? encurtarId(jogId);
    const item = nomeNosDados ?? ctx?.itensPorId?.get(itemId) ?? `Item #${itemId}`;
    return `${jog} · ${item}`;
  }

  if (t === "profiles" || t === "player_status" || t === "ninja_fichas" || t === "spin_clas_jogador") {
    const jog = resolverJogador(alvoId, ctx);
    if (jog) return `Ninja: ${jog}`;
  }

  if (t === "itens" && alvoId) {
    const item = nomeNosDados ?? ctx?.itensPorId?.get(alvoId);
    return item ? `${item} (#${alvoId})` : `Item #${alvoId}`;
  }

  if (t === "eventos" && alvoId) {
    const ev = nomeNosDados ?? ctx?.eventosPorId?.get(alvoId);
    return ev ? `${ev} (#${alvoId})` : `Evento #${alvoId}`;
  }

  if (t === "missoes" && alvoId) {
    const ms = nomeNosDados ?? ctx?.missoesPorId?.get(alvoId);
    return ms ? `${ms} (#${alvoId})` : `Missão #${alvoId}`;
  }

  if (t === "combates" && alvoId) {
    const cb = nomeNosDados ?? ctx?.combatesPorId?.get(alvoId);
    return cb ? `${cb} (#${alvoId})` : `Combate #${alvoId}`;
  }

  if ((t === "leth_shop_stock" || t.startsWith("ryo_item")) && alvoId) {
    return nomeNosDados ? `${nomeNosDados} (#${alvoId})` : `Item de Ryō #${alvoId}`;
  }

  const jogNosDados =
    resolverJogador(textoLimpo(d?.jogador_id) ?? textoLimpo(d?.jogador) ?? textoLimpo(a?.jogador_id) ?? textoLimpo(a?.jogador), ctx);

  if (nomeNosDados && jogNosDados) {
    return `${jogNosDados} · ${nomeNosDados}`;
  }
  if (nomeNosDados) {
    return alvoId && !UUID_RE.test(alvoId) ? `${nomeNosDados} (#${alvoId})` : nomeNosDados;
  }
  if (jogNosDados) {
    return `Ninja: ${jogNosDados}`;
  }

  const rotuloTabela = TABELAS_ROTULO[t] ?? (alvoTabela ? humanizarChave(alvoTabela) : null);
  if (rotuloTabela && alvoId) return `${rotuloTabela} #${encurtarId(alvoId)}`;
  if (rotuloTabela) return rotuloTabela;
  if (alvoId) return `#${encurtarId(alvoId)}`;
  return null;
}

export function formatarDataHoraAuditoria(iso?: string | null, agoraMs = Date.now()): DataHoraAuditoria | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;

  const data = FMT_DATA.format(d);
  const hora = FMT_HORA.format(d);
  const horaCurta = FMT_HORA_CURTA.format(d);
  const dataHora = `${data} ${hora}`;
  const completa = `${data} às ${hora} (Brasília)`;

  const diffSeg = Math.round((agoraMs - d.getTime()) / 1000);
  const dataAgora = FMT_DATA.format(new Date(agoraMs));
  const dataOntem = FMT_DATA.format(new Date(agoraMs - 86_400_000));

  let relativa = data;
  if (diffSeg >= -15 && diffSeg < 60) {
    relativa = "agora";
  } else if (diffSeg >= 60 && diffSeg < 3600) {
    relativa = `há ${Math.floor(diffSeg / 60)} min`;
  } else if (diffSeg >= 3600 && diffSeg < 21_600 && data === dataAgora) {
    relativa = `há ${Math.floor(diffSeg / 3600)} h`;
  } else if (data === dataAgora) {
    relativa = "Hoje";
  } else if (data === dataOntem) {
    relativa = "Ontem";
  }

  return { data, hora, horaCurta, dataHora, completa, relativa, iso };
}

/**
 * Descobre a unidade monetária correta para um campo, respeitando REGRAS E2:
 * S Ryō, S Token e Ryō (do bot) são três moedas diferentes.
 */
function unidadeMonetariaCampo(
  chave: string,
  acaoCodigo: string,
  alvoTabela: string | null,
  objRef: Record<string, unknown> | null,
): string | null {
  const c = chave.toLowerCase();
  const a = acaoCodigo.toLowerCase();
  const t = (alvoTabela ?? "").toLowerCase();

  if (c === "devolvido_sryo") return "S Ryō";
  if (c === "devolvido_stoken") return "S Token";
  if (c === "devolvido_ryo") return "Ryō";
  if (c === "sryo" || c === "pago_sryo" || c === "preco_sryo" || c === "recompensa_ryo") return "S Ryō";
  if (c === "s_token" || c === "stoken" || c === "saldo_stoken" || c === "pago_stoken" || c === "preco_stoken") return "S Token";
  if (c === "total_ryo" || c === "saldo_ryo") return "Ryō";

  const ehContextoBotRyo =
    a === "compra_ryo" ||
    a === "ajuste_ryo_bot" ||
    a.startsWith("ryo_item") ||
    t === "player_vars" ||
    t === "compras_ryo" ||
    t === "leth_shop_stock" ||
    t === "ryo_ajustes";

  if (c === "ryo") {
    return ehContextoBotRyo ? "Ryō" : "S Ryō";
  }

  if (c === "preco" || c === "preco_unit" || c === "total") {
    const moeda = textoLimpo(objRef?.moeda)?.toLowerCase();
    if (moeda === "stoken" || moeda === "s_token") return "S Token";
    if (moeda === "ryo") return "Ryō";
    if (moeda === "sryo") return "S Ryō";
    if (ehContextoBotRyo) return "Ryō";
    if (t === "itens" || t === "compras" || a === "compra" || a === "compra_estornada" || a === "item_editado") {
      return "S Ryō";
    }
  }

  if (c === "valor" && ehContextoBotRyo) return "Ryō";
  if (c === "valor" && a === "ajuste_ryo" && objRef) {
    if ("s_token" in objRef || "stoken" in objRef || "saldo_stoken" in objRef) return "S Token";
    if ("sryo" in objRef || "ryo" in objRef) return "S Ryō";
  }
  if (c === "recompensa_valor" && objRef) {
    const rt = textoLimpo(objRef.recompensa_tipo)?.toLowerCase();
    if (rt === "sryo") return "S Ryō";
    if (rt === "stoken") return "S Token";
    if (rt === "xp") return "XP";
  }
  if (c === "recompensa" && a.startsWith("missao")) return "S Ryō";
  if (c === "xp" || c === "xp_antes") return "XP";
  if (c === "desconto_pct") return "%";
  return null;
}

const CAMPOS_IMAGEM = new Set(["imagem_url", "thumb_img", "retrato_path", "midia_url", "imagem", "foto"]);

/** Endereço de imagem vira só o nome do arquivo. */
function nomeDaImagem(valor: string): string {
  const arquivo = valor.startsWith("data:") ? "" : valor.split(/[?#]/)[0].split("/").pop() ?? "";
  return arquivo && arquivo.length <= 60 ? arquivo : "Imagem enviada";
}

/** Prêmio vira "10.000 XP"; qualquer outro grupo vira "Campo: valor · Campo: valor". Nunca JSON. */
function descreverObjeto(
  obj: Record<string, unknown>,
  opcoes?: Parameters<typeof formatarValorCampoAuditoria>[2],
): string {
  const tipo = textoLimpo(obj.tipo)?.toLowerCase();
  const qtd = numeroFinito(obj.valor ?? obj.qtd ?? obj.quantidade);
  if (tipo && (tipo === "xp" || tipo === "sryo" || tipo === "stoken" || tipo === "ryo") && qtd !== null) {
    return `${formatarNumero(qtd)} ${VALORES_TRADUZIDOS[tipo]}`;
  }
  const nome = textoLimpo(obj.nome) ?? textoLimpo(obj.item);
  if (nome && qtd !== null) return `${formatarNumero(qtd)}x ${nome}`;
  const partes = Object.entries(obj)
    .filter(([k, v]) => !CAMPOS_TECNICOS.has(k) && v !== null && v !== "")
    .map(([k, v]) => `${humanizarChave(k)}: ${formatarValorCampoAuditoria(k, v, opcoes)}`);
  return partes.length ? partes.join(" · ") : "Vazio";
}

export function formatarValorCampoAuditoria(
  chave: string,
  valor: unknown,
  opcoes?: {
    acaoCodigo?: string;
    alvoTabela?: string | null;
    objRef?: Record<string, unknown> | null;
    ctx?: ContextoResolucaoAuditoria;
  },
): string {
  const tab = (opcoes?.alvoTabela ?? "").toLowerCase();
  const temEstoque = tab === "itens" || tab === "leth_shop_stock" || tab === "garganta_itens";
  if (valor === null || valor === undefined || valor === "") {
    if (temEstoque && chave === "estoque") return "Infinito";
    if (chave === "limite_por_jogador" || chave === "limite_por_player" || chave === "usos_max") return "Sem limite";
    if (chave === "evento_id" || chave === "cupom") return "Nenhum";
    if (chave === "arquivado_em") return "Não";
    return "Vazio";
  }
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  if (CAMPOS_IMAGEM.has(chave) && typeof valor === "string") return nomeDaImagem(valor);
  // Regra do bot: estoque de 80 a 99 é infinito.
  if (typeof valor === "number" && CAMPOS_ESTOQUE.has(chave) && (tab === "itens" || tab === "leth_shop_stock") && valor >= 80 && valor <= 99) {
    return "Infinito";
  }

  const acao = opcoes?.acaoCodigo ?? "";
  const tabela = opcoes?.alvoTabela ?? null;
  const objRef = opcoes?.objRef ?? null;

  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) return String(valor);
    const unidade = unidadeMonetariaCampo(chave, acao, tabela, objRef);
    if (unidade === "%") return `${formatarNumero(valor)}%`;
    return unidade ? `${formatarNumero(valor)} ${unidade}` : formatarNumero(valor);
  }

  if (typeof valor === "string") {
    const limpo = valor.trim();
    if (!limpo) return "Vazio";

    if (UUID_RE.test(limpo)) {
      const jog = resolverJogador(limpo, opcoes?.ctx);
      return jog ?? "Player não encontrado";
    }

    if (ISO_DATA_RE.test(limpo)) {
      const dt = formatarDataHoraAuditoria(limpo);
      if (dt) return dt.completa;
    }

    if (DATA_SIMPLES_RE.test(limpo)) {
      const [ano, mes, dia] = limpo.split("-");
      return `${dia}/${mes}/${ano}`;
    }

    if (chave === "item_id" && opcoes?.ctx?.itensPorId?.has(limpo)) {
      return `${opcoes.ctx.itensPorId.get(limpo)} (#${limpo})`;
    }

    const num = numeroFinito(limpo);
    if (num !== null && unidadeMonetariaCampo(chave, acao, tabela, objRef)) {
      const unidade = unidadeMonetariaCampo(chave, acao, tabela, objRef);
      if (unidade === "%") return `${formatarNumero(num)}%`;
      return `${formatarNumero(num)} ${unidade}`;
    }

    if (
      chave === "moeda" ||
      chave === "status" ||
      chave === "raridade" ||
      chave === "origem" ||
      chave === "modo" ||
      chave === "recompensa_tipo" ||
      chave === "tipo" ||
      chave === "cargo" ||
      chave === "visibilidade"
    ) {
      const trad = VALORES_TRADUZIDOS[limpo.toLowerCase()];
      if (trad) return trad;
    }

    return limpo;
  }

  if (Array.isArray(valor)) {
    if (valor.length === 0) return "Lista vazia";
    const simples = valor.every((item) => item === null || ["string", "number", "boolean"].includes(typeof item));
    if (simples) {
      return valor.map((item) => formatarValorCampoAuditoria(chave, item, opcoes)).join(", ");
    }
    return valor.map((item) => (ehObjeto(item) ? descreverObjeto(item, opcoes) : formatarValorCampoAuditoria(chave, item, opcoes))).join("; ");
  }

  if (ehObjeto(valor)) {
    return descreverObjeto(valor, opcoes);
  }

  return String(valor);
}

function saoIguais(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => saoIguais(v, b[i]));
  }
  if (ehObjeto(a) && ehObjeto(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.hasOwn(b, k) && saoIguais(a[k], b[k]));
  }
  return false;
}

function ehTextoLongo(v: string): boolean {
  return v.length > 72 || v.includes("\n");
}

/** "300 S Ryō + 2 S Token". Cada moeda com o seu nome (E2). */
export function textoPago(sryo: unknown, stoken: unknown, ryo?: unknown): string {
  const partes = ([[sryo, "S Ryō"], [stoken, "S Token"], [ryo, "Ryō"]] as const).flatMap(([v, moeda]) => {
    const n = numeroFinito(v);
    return n ? [`${formatarNumero(n)} ${moeda}`] : [];
  });
  return partes.length ? partes.join(" + ") : numeroFinito(ryo) !== null ? "0 Ryō" : "0 S Ryō";
}

function montarDestaques(
  acaoCodigo: string,
  alvoTabela: string | null,
  alvoId: string | null,
  autor: string,
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown> | null,
  ctx?: ContextoResolucaoAuditoria,
): DestaqueAuditoria[] {
  const a = acaoCodigo.toLowerCase();
  const out: DestaqueAuditoria[] = [];
  const d = depois ?? {};
  const ant = antes ?? {};

  const add = (rotulo: string, valor: string | null | undefined, tom: DestaqueAuditoria["tom"] = "neutro") => {
    if (valor && valor !== "Vazio") out.push({ rotulo, valor, tom });
  };

  // Compras (Loja S Ryō/S Token, Loja de Ryō, Garganta)
  if (a === "compra" || a === "compra_ryo" || a === "garganta_compra") {
    const comprador =
      resolverJogador(textoLimpo(d.jogador_id) ?? textoLimpo(d.jogador), ctx) ?? autor;
    add("Quem comprou", comprador);
    const itemNome =
      textoLimpo(d.item) ??
      textoLimpo(d.item_nome) ??
      (alvoId && alvoTabela === "itens" ? ctx?.itensPorId?.get(alvoId) : null);
    add("Item", itemNome);
    const qtd = numeroFinito(d.quantidade ?? d.qtd);
    if (qtd !== null) add("Quantidade", `${formatarNumero(qtd)}x`);

    const pagoSryo = numeroFinito(d.pago_sryo);
    const pagoStoken = numeroFinito(d.pago_stoken);
    const totalRyo = numeroFinito(d.total_ryo);
    const total = numeroFinito(d.total ?? d.valor ?? d.preco);

    if (pagoSryo !== null || pagoStoken !== null) {
      const partes: string[] = [];
      if (pagoSryo && pagoSryo > 0) partes.push(`${formatarNumero(pagoSryo)} S Ryō`);
      if (pagoStoken && pagoStoken > 0) partes.push(`${formatarNumero(pagoStoken)} S Token`);
      if (partes.length === 0) partes.push("0 S Ryō");
      add("Valor pago", partes.join(" + "), "moeda");
    } else if (totalRyo !== null) {
      add("Valor pago", `${formatarNumero(totalRyo)} Ryō`, "moeda");
    } else if (total !== null) {
      const moeda = textoLimpo(d.moeda)?.toLowerCase();
      const unidade =
        a === "compra_ryo"
          ? "Ryō"
          : moeda === "stoken" || moeda === "s_token"
            ? "S Token"
            : "S Ryō";
      add("Valor pago", `${formatarNumero(total)} ${unidade}`, "moeda");
    }

    add("Cupom", textoLimpo(d.cupom));
    add("Recibo", textoLimpo(d.codigo));
    return out;
  }

  // Estorno de compra
  if (a === "compra_estornada" || a === "compra_ryo_estornada") {
    add("Jogador", resolverJogador(textoLimpo(d.jogador_id), ctx) ?? textoLimpo(d.jogador_id));
    add("Item", textoLimpo(d.item));
    const n = numeroFinito(d.quantidade);
    const de = numeroFinito(d.comprada);
    if (n !== null) add("Unidades", de !== null ? `${n} de ${de}` : String(n));
    add("Devolvido", textoPago(d.devolvido_sryo ?? d.pago_sryo, d.devolvido_stoken ?? d.pago_stoken, d.devolvido_ryo), "moeda");
    add("Motivo", textoLimpo(d.motivo));
    return out;
  }

  // Ajustes de saldo (S Ryō, S Token, Ryō do bot, pagamento de combate)
  if (a === "ajuste_ryo" || a === "ajuste_ryo_bot" || a === "bot_ajuste_ryo" || a === "combate_pagamento") {
    const jog = resolverJogador(
      textoLimpo(d.jogador_id) ?? textoLimpo(d.jogador) ?? alvoId,
      ctx,
    );
    add("Jogador", jog);

    const chavesMoeda: Array<{ chave: string; unidade: string }> =
      a === "ajuste_ryo_bot"
        ? [{ chave: "ryo", unidade: "Ryō" }, { chave: "saldo_ryo", unidade: "Ryō" }]
        : [
            { chave: "sryo", unidade: "S Ryō" },
            { chave: "s_token", unidade: "S Token" },
            { chave: "saldo_stoken", unidade: "S Token" },
            { chave: "stoken", unidade: "S Token" },
            { chave: "ryo", unidade: "S Ryō" },
          ];

    for (const m of chavesMoeda) {
      const nAntes = numeroFinito(ant[m.chave]);
      const nDepois = numeroFinito(d[m.chave]);
      if (nAntes !== null && nDepois !== null) {
        const diff = nDepois - nAntes;
        add(
          m.unidade,
          `${formatarNumero(nAntes)} → ${formatarNumero(nDepois)} ${m.unidade}`,
          "moeda",
        );
        if (diff !== 0) {
          add("Variação", formatarDelta(diff, m.unidade), diff > 0 ? "positivo" : "negativo");
        }
        break;
      }
    }
    add("Motivo", textoLimpo(d.motivo));
    return out;
  }

  // Ajuste de XP
  if (a === "ajuste_xp") {
    const jog = resolverJogador(textoLimpo(d.jogador_id) ?? alvoId, ctx);
    add("Jogador", jog);
    const xpAntes = numeroFinito(ant.xp);
    const xpDepois = numeroFinito(d.xp);
    if (xpAntes !== null && xpDepois !== null) {
      const diff = xpDepois - xpAntes;
      add("XP", `${formatarNumero(xpAntes)} → ${formatarNumero(xpDepois)} XP`, "moeda");
      if (diff !== 0) add("Variação", formatarDelta(diff, "XP"), diff > 0 ? "positivo" : "negativo");
    }
    const nvAntes = numeroFinito(ant.nivel);
    const nvDepois = numeroFinito(d.nivel);
    if (nvAntes !== null && nvDepois !== null && nvAntes !== nvDepois) {
      add("Nível", `${nvAntes} → ${nvDepois}`, nvDepois > nvAntes ? "positivo" : "negativo");
    }
    add("Motivo", textoLimpo(d.motivo));
    return out;
  }

  // Ajuste de inventário
  if (a === "inventario_ajuste") {
    if (alvoId?.includes(":")) {
      const [jogId, itemId] = alvoId.split(":");
      add("Jogador", resolverJogador(jogId, ctx));
      add("Item", ctx?.itensPorId?.get(itemId) ?? `#${itemId}`);
    }
    const qAntes = numeroFinito(ant.quantidade);
    const qDepois = numeroFinito(d.quantidade);
    if (qAntes !== null && qDepois !== null) {
      const diff = qDepois - qAntes;
      add("Quantidade", `${qAntes} → ${qDepois}`);
      if (diff !== 0) add("Variação", formatarDelta(diff), diff > 0 ? "positivo" : "negativo");
    }
    add("Motivo", textoLimpo(d.motivo));
    return out;
  }

  // Spin de Clãs
  if (a === "spin_cla") {
    add("Jogador", resolverJogador(textoLimpo(d.jogador_id), ctx) ?? autor);
    add("Clã anterior", textoLimpo(d.anterior) ?? "Sem clã");
    add("Clã sorteado", textoLimpo(d.cla), "positivo");
    const origem = textoLimpo(d.origem);
    if (origem) add("Origem", VALORES_TRADUZIDOS[origem.toLowerCase()] ?? origem);
    return out;
  }

  // Missões aprovadas / concluídas / rejeitadas
  if (a.startsWith("missao_")) {
    add("Missão", textoLimpo(d.missao));
    const recVal = numeroFinito(d.recompensa_valor ?? d.recompensa);
    if (recVal !== null && recVal > 0) {
      const rt = textoLimpo(d.recompensa_tipo)?.toLowerCase();
      const un = rt === "stoken" ? "S Token" : rt === "xp" ? "XP" : "S Ryō";
      add("Recompensa", `${formatarNumero(recVal)} ${un}`, "moeda");
    }
    add("Motivo", textoLimpo(d.motivo));
    return out;
  }

  // Genérico: motivo sempre em destaque quando existir
  const motivo = textoLimpo(d.motivo) ?? textoLimpo(ant.motivo);
  if (motivo) add("Motivo", motivo);
  return out;
}

export function analisarMudancaAuditoria(entrada: {
  acaoCodigo: string;
  alvoTabela: string | null;
  alvoId: string | null;
  autor: string;
  dadosAntes: unknown;
  dadosDepois: unknown;
  ctx?: ContextoResolucaoAuditoria;
}): AnaliseMudancaAuditoria {
  const { acaoCodigo, alvoTabela, alvoId, autor, dadosAntes, dadosDepois, ctx } = entrada;
  const temAntes = dadosAntes !== null && dadosAntes !== undefined;
  const temDepois = dadosDepois !== null && dadosDepois !== undefined;

  const antesObj = ehObjeto(dadosAntes) ? dadosAntes : null;
  const depoisObj = ehObjeto(dadosDepois) ? dadosDepois : null;
  const destaques = montarDestaques(acaoCodigo, alvoTabela, alvoId, autor, antesObj, depoisObj, ctx);
  const semAnterior = !temAntes && ACAO_DE_EDICAO_RE.test(acaoCodigo);

  if (!temAntes && !temDepois) {
    return {
      modo: "sem_dados",
      resumoCurto: semAnterior ? "Valor anterior não registrado." : "Sem outros detalhes.",
      semAnterior,
      destaques,
      alteracoes: [],
      inalterados: [],
      registrados: [],
      removidos: [],
    };
  }

  // Caso 1: antes E depois (comparação campo a campo)
  if (temAntes && temDepois) {
    if (antesObj && depoisObj) {
      const chaves = Array.from(new Set([...Object.keys(antesObj), ...Object.keys(depoisObj)]));
      const alteracoes: CampoAlteradoAuditoria[] = [];
      const inalterados: CampoSnapshotAuditoria[] = [];
      const registrados: CampoSnapshotAuditoria[] = [];
      const ehEstorno = acaoCodigo.endsWith("_estornada");

      for (const chave of chaves) {
        const vAntes = antesObj[chave];
        const vDepois = depoisObj[chave];
        if (CAMPOS_TECNICOS.has(chave) || chave === "motivo") continue;
        // O total soma as duas moedas em S Ryō; o que vale é o pago em cada uma (E2).
        if (chave === "total" && acaoCodigo === "compra") continue;
        const rotulo = humanizarChave(chave);
        const fAntes = formatarValorCampoAuditoria(chave, vAntes, { acaoCodigo, alvoTabela, objRef: antesObj, ctx });
        const fDepois = formatarValorCampoAuditoria(chave, vDepois, { acaoCodigo, alvoTabela, objRef: depoisObj, ctx });

        // Informação do evento (valor, player…), não um campo que mudou.
        if (!Object.hasOwn(antesObj, chave)) {
          if (!ehEstorno) registrados.push({ chave, rotulo, valor: fDepois, longo: ehTextoLongo(fDepois) });
          continue;
        }

        if (saoIguais(vAntes, vDepois)) {
          inalterados.push({
            chave,
            rotulo,
            valor: fDepois !== "Vazio" ? fDepois : fAntes,
            longo: ehTextoLongo(fDepois),
          });
          continue;
        }

        const nAntes = numeroFinito(vAntes);
        const nDepois = numeroFinito(vDepois);
        let deltaTexto: string | undefined;
        let deltaSinal: "positivo" | "negativo" | undefined;
        if (nAntes !== null && nDepois !== null && nAntes !== nDepois) {
          const diff = nDepois - nAntes;
          const unidade = unidadeMonetariaCampo(chave, acaoCodigo, alvoTabela, depoisObj) ?? undefined;
          deltaTexto = unidade === "%" ? `${diff > 0 ? "+" : ""}${formatarNumero(diff)}%` : formatarDelta(diff, unidade);
          deltaSinal = diff > 0 ? "positivo" : "negativo";
        }

        alteracoes.push({
          chave,
          rotulo,
          antes: fAntes,
          depois: fDepois,
          deltaTexto,
          deltaSinal,
          longo: ehTextoLongo(fAntes) || ehTextoLongo(fDepois),
        });
      }

      const resumoCurto =
        alteracoes.length === 0
          ? "Nenhum campo mudou de valor."
          : alteracoes.length === 1
            ? `${alteracoes[0].rotulo}: ${alteracoes[0].antes} → ${alteracoes[0].depois}`
            : `${alteracoes.length} campos alterados: ${alteracoes.slice(0, 4).map((c) => c.rotulo).join(", ")}${alteracoes.length > 4 ? "…" : ""}`;

      return {
        modo: "edicao",
        resumoCurto,
        destaques,
        alteracoes,
        inalterados,
        registrados,
        removidos: [],
      };
    }

    // Valores primitivos ou não-objetos
    const fAntes = formatarValorCampoAuditoria("valor", dadosAntes, { acaoCodigo, alvoTabela, ctx });
    const fDepois = formatarValorCampoAuditoria("valor", dadosDepois, { acaoCodigo, alvoTabela, ctx });
    return {
      modo: "edicao",
      resumoCurto: `${fAntes} → ${fDepois}`,
      destaques,
      alteracoes: [
        {
          chave: "valor",
          rotulo: "Valor",
          antes: fAntes,
          depois: fDepois,
          longo: ehTextoLongo(fAntes) || ehTextoLongo(fDepois),
        },
      ],
      inalterados: [],
      registrados: [],
      removidos: [],
    };
  }

  // Caso 2: só depois (criação, compra, evento)
  if (temDepois) {
    const ehCriacao =
      acaoCodigo === "insert" ||
      acaoCodigo.endsWith("_criado") ||
      acaoCodigo.endsWith("_criada") ||
      acaoCodigo.endsWith("_criar") ||
      acaoCodigo === "mural_publicado" ||
      acaoCodigo === "role_mapping_create";

    const registrados: CampoSnapshotAuditoria[] = depoisObj
      ? Object.entries(depoisObj).filter(([chave]) => !CAMPOS_TECNICOS.has(chave) && !(chave === "total" && acaoCodigo === "compra")).map(([chave, v]) => {
          const valor = formatarValorCampoAuditoria(chave, v, { acaoCodigo, alvoTabela, objRef: depoisObj, ctx });
          return { chave, rotulo: humanizarChave(chave), valor, longo: ehTextoLongo(valor) };
        })
      : [
          {
            chave: "valor",
            rotulo: "Valor",
            valor: formatarValorCampoAuditoria("valor", dadosDepois, { acaoCodigo, alvoTabela, ctx }),
          },
        ];

    const resumoCurto =
      destaques.length > 0
        ? destaques.map((d) => `${d.rotulo}: ${d.valor}`).join(" · ")
        : `${registrados.length} ${registrados.length === 1 ? "informação registrada" : "informações registradas"}`;

    return {
      modo: ehCriacao ? "criacao" : "evento",
      semAnterior,
      resumoCurto,
      destaques,
      alteracoes: [],
      inalterados: [],
      registrados,
      removidos: [],
    };
  }

  // Caso 3: só antes (exclusão / arquivamento)
  const removidos: CampoSnapshotAuditoria[] = antesObj
    ? Object.entries(antesObj).filter(([chave]) => !CAMPOS_TECNICOS.has(chave)).map(([chave, v]) => {
        const valor = formatarValorCampoAuditoria(chave, v, { acaoCodigo, alvoTabela, objRef: antesObj, ctx });
        return { chave, rotulo: humanizarChave(chave), valor, longo: ehTextoLongo(valor) };
      })
    : [
        {
          chave: "valor",
          rotulo: "Valor anterior",
          valor: formatarValorCampoAuditoria("valor", dadosAntes, { acaoCodigo, alvoTabela, ctx }),
        },
      ];

  return {
    modo: "exclusao",
    resumoCurto: `Removido (${removidos.length} ${removidos.length === 1 ? "campo salvo" : "campos salvos"} de como era antes)`,
    destaques,
    alteracoes: [],
    inalterados: [],
    registrados: [],
    removidos,
  };
}

export function gerarResumoTextoAuditoria(entrada: {
  id: string;
  dataHora: string;
  autor: string;
  tituloAcao: string;
  alvo: string | null;
  analise: AnaliseMudancaAuditoria;
}): string {
  const linhas: string[] = [
    `[Auditoria SW3 #${entrada.id}] ${entrada.tituloAcao}`,
    `Quando: ${entrada.dataHora}`,
    `Quem fez: ${entrada.autor}`,
  ];
  if (entrada.alvo) linhas.push(`Alvo: ${entrada.alvo}`);

  if (entrada.analise.destaques.length > 0) {
    linhas.push("Resumo:");
    for (const d of entrada.analise.destaques) {
      linhas.push(`- ${d.rotulo}: ${d.valor}`);
    }
  }

  if (entrada.analise.alteracoes.length > 0) {
    linhas.push("O que mudou (Antes → Depois):");
    for (const c of entrada.analise.alteracoes) {
      const delta = c.deltaTexto ? ` (${c.deltaTexto})` : "";
      linhas.push(`- ${c.rotulo}: ${c.antes} → ${c.depois}${delta}`);
    }
  } else if (entrada.analise.registrados.length > 0) {
    linhas.push("Dados registrados:");
    for (const c of entrada.analise.registrados) {
      linhas.push(`- ${c.rotulo}: ${c.valor}`);
    }
  } else if (entrada.analise.removidos.length > 0) {
    linhas.push("Como era antes de remover:");
    for (const c of entrada.analise.removidos) {
      linhas.push(`- ${c.rotulo}: ${c.valor}`);
    }
  }

  return linhas.join("\n");
}

/* ------------------------------------------------------------------ cartão */

const PAINEL_SECAO: Record<string, string> = {
  itens: "Itens", item_notas: "Itens", item_tecnicas: "Itens", categorias: "Itens", eventos: "Eventos", cupons: "Cupons",
  missoes: "Missões", player_notes: "Notas", player_status: "Saldos", player_vars: "Saldos", ryo_transacoes: "Extrato",
  inventario: "Inventário", profiles: "Cargos", role_unlocks: "Cargos", role_system_config: "Cargos",
  lootbox_tipos: "Lootbox", spin_clas: "Spin de Clãs", spin_clas_jogador: "Spin de Clãs", loja_config: "Configuração",
};

/** Nome no singular e se é feminino, para "Item editado" / "Missão editada". */
const COISAS: Record<string, [string, boolean, string]> = {
  itens: ["Item", false, "✏️"], item_notas: ["Nota de item", true, "✏️"], item_tecnicas: ["Técnica de item", true, "✏️"],
  categorias: ["Categoria", true, "🏷️"], eventos: ["Evento", false, "📅"], cupons: ["Cupom", false, "🎟️"],
  missoes: ["Missão", true, "📜"], ninja_fichas: ["Ficha", true, "🪪"], profiles: ["Perfil", false, "🪪"],
  leth_shop_stock: ["Item", false, "✏️"], garganta_itens: ["Item", false, "🕳️"], loja_config: ["Configuração", true, "⚙️"],
};

const ICONES: [RegExp, string][] = [
  [/^compra.*_estornada$/, "↩️"], [/^registro_re/, "↩️"], [/^compra|garganta_compra/, "🛒"],
  [/^(ajuste_ryo|bot_ajuste|extrato)/, "💰"], [/^ajuste_xp/, "⭐"], [/^inventario/, "🎒"], [/^nota/, "📝"],
  [/^missao/, "📜"], [/^combate|^ficha_combate/, "⚔️"], [/^garganta/, "🕳️"], [/^mural/, "📌"],
  [/^(equipe|squad)/, "👥"], [/^(spin|giro|cla_|fanmade)/, "🎲"], [/^(recompensa|lootbox)/, "🎁"],
  [/^(cargo|role_)/, "🛡️"], [/^(ryo_|item_|reordenar)/, "✏️"], [/^(nome_ninja|conta_)/, "🪪"],
];

export interface CartaoAuditoria {
  icone: string;
  titulo: string;
  frase: string;
  linhas: string[];
  mudancas: CampoAlteradoAuditoria[];
  maisMudancas: number;
  semAnterior: boolean;
  situacao: { rotulo: string; tom: TomSeloAuditoria } | null;
}

function minuscula(texto: string) {
  return texto.charAt(0).toLowerCase() + texto.slice(1);
}

export function rotuloLocalAuditoria(local: string | null | undefined, alvoTabela?: string | null): string {
  const secao = PAINEL_SECAO[alvoTabela ?? ""];
  if (local === "painel") return secao ? `Painel › ${secao}` : "Painel";
  return LOCAIS_AUDITORIA[local as LocalAuditoria] ?? "Site";
}

/** Transforma um registro da lista no que o cartão mostra. */
export function montarCartaoAuditoria(r: RegistroAuditoria, ctx?: ContextoResolucaoAuditoria): CartaoAuditoria {
  const partes = parsearAcaoAuditoria(r.acao);
  const a = r.acaoCodigo ?? partes.acaoCodigo;
  const tabela = r.alvoTabela !== undefined ? r.alvoTabela : partes.alvoTabela;
  const alvoId = r.alvoId !== undefined ? r.alvoId : partes.alvoId;
  const antes = ehObjeto(r.antes) ? r.antes : null;
  const depois = ehObjeto(r.depois) ? r.depois : null;
  const d = { ...antes, ...depois };
  const analise = analisarMudancaAuditoria({
    acaoCodigo: a, alvoTabela: tabela, alvoId, autor: r.staff, dadosAntes: antes, dadosDepois: depois, ctx,
  });
  const autor = r.staff;
  const jogador = r.jogador ?? null;
  // Lista antiga (banco sem a 0082): vem só a ação. Não dá para afirmar valor nenhum.
  if (r.local === undefined && !antes && !depois) {
    return {
      icone: ICONES.find(([re]) => re.test(a))?.[1] ?? "📋", titulo: categoriaVisualAuditoria(a, tabela, r.tipo).rotulo,
      frase: `${autor} ${minuscula(descreverAcaoAuditoria(a, tabela, null, null))}`,
      linhas: [], mudancas: [], maisMudancas: 0, semAnterior: false, situacao: null,
    };
  }
  const nome =
    textoLimpo(d.alvo_nome) ?? textoLimpo(d.item) ?? textoLimpo(d.item_nome) ?? textoLimpo(antes?.nome) ?? textoLimpo(d.nome) ??
    textoLimpo(antes?.titulo) ?? textoLimpo(d.titulo) ?? textoLimpo(d.missao) ?? textoLimpo(antes?.equipe) ?? textoLimpo(d.equipe) ??
    textoLimpo(d.boss) ?? textoLimpo(antes?.codigo) ?? textoLimpo(d.codigo) ?? textoLimpo(d.rotulo);
  const coisa = COISAS[tabela ?? ""];
  const linhas: string[] = [];
  const ehDe = (n: string | null) => (n && n !== autor ? n : null);
  let frase: string;
  let titulo: string | null = null;
  let situacao: CartaoAuditoria["situacao"] = null;

  const qtd = numeroFinito(d.quantidade);
  if (a === "compra" || a === "compra_ryo" || a === "garganta_compra") {
    titulo = "Compra";
    frase = `${autor} comprou ${qtd ?? 1}x ${nome ?? "um item"}`;
    const c = r.compra;
    const pago = c
      ? textoPago(c.sryo, c.stoken, c.ryo)
      : a === "garganta_compra"
        ? formatarValorCampoAuditoria("total", d.total, { acaoCodigo: a, alvoTabela: tabela, objRef: d })
        : textoPago(d.pago_sryo, d.pago_stoken, d.total_ryo);
    const codigo = c?.codigo ?? textoLimpo(d.codigo);
    linhas.push([`Pagou ${pago}`, `Cupom: ${textoLimpo(d.cupom) ?? "nenhum"}`, codigo ? `Código: ${codigo}` : null]
      .filter((x) => x && !(a !== "compra" && x.startsWith("Cupom"))).join(" · "));
    if (c) {
      situacao = c.estornadas <= 0
        ? { rotulo: "Normal", tom: "ok" }
        : c.estornadas >= c.quantidade
          ? { rotulo: "Estornada", tom: "perigo" }
          : { rotulo: `Estornada em parte (${c.estornadas} de ${c.quantidade})`, tom: "alerta" };
    }
  } else if (a === "compra_estornada" || a === "compra_ryo_estornada") {
    titulo = "Estorno";
    frase = `${autor} estornou ${qtd ?? ""}x ${nome ?? "uma compra"}${jogador ? ` de ${jogador}` : ""}`.replace(" x ", " ");
    linhas.push(`Devolveu ${textoPago(d.devolvido_sryo ?? d.pago_sryo, d.devolvido_stoken ?? d.pago_stoken, d.devolvido_ryo)}`);
  } else if (a === "recompensa_concedida") {
    titulo = "Recompensa";
    frase = `${jogador ?? "Player"} recebeu ${formatarValorCampoAuditoria("entregues", d.entregues)}`;
    if (d.origem) linhas.push(`Origem: ${formatarValorCampoAuditoria("origem", d.origem)}`);
  } else if (a === "spin_cla" || a === "giro_realizado" || a === "cla_escolhido" || a === "fanmade_escolhida") {
    titulo = a === "spin_cla" ? "Spin de Clãs" : a === "giro_realizado" ? "Giro" : "Escolha";
    frase = `${jogador ?? autor} ${a.startsWith("cla_") || a.startsWith("fanmade") ? "escolheu" : "tirou"} ${textoLimpo(d.cla) ?? textoLimpo(d.resultado) ?? "um prêmio"}`;
    if (a === "spin_cla") linhas.push(`Antes: ${textoLimpo(d.anterior) ?? "sem clã"}`);
  } else if (a === "ajuste_ryo" || a === "ajuste_ryo_bot" || a === "bot_ajuste_ryo") {
    titulo = "Ajuste de saldo";
    frase = `${autor} ajustou o saldo de ${jogador ?? "um player"}`;
  } else if (a === "ajuste_xp") {
    titulo = "Ajuste de XP";
    frase = `${autor} ajustou o XP de ${jogador ?? "um player"}`;
  } else if (a === "inventario_ajuste") {
    titulo = "Ajuste de inventário";
    const item = ctx?.itensPorId?.get(alvoId?.split(":")[1] ?? "");
    frase = `${autor} ajustou ${item ?? "um item"} no inventário de ${jogador ?? "um player"}`;
  } else if (a === "cargo") {
    titulo = "Cargo";
    frase = `${autor} mudou o cargo de ${jogador ?? "um player"}`;
  } else if (a === "nome_ninja_editado") {
    titulo = "Nome do ninja";
    frase = `${autor} mudou o nome de ${jogador ?? "um player"}`;
  } else if (a === "registro_retrocedido" || a === "registro_restaurado") {
    titulo = a === "registro_restaurado" ? "Restauração" : "Retrocesso";
    const alvo = tabela === "ninja_fichas" || tabela === "profiles" ? `a ficha de ${jogador ?? "um player"}` : nome ?? "um registro";
    frase = a === "registro_restaurado" ? `${autor} restaurou ${alvo}` : `${autor} desfez uma mudança em ${alvo}`;
  } else if (a === "nota_status") {
    titulo = "Nota";
    frase = `${autor} mudou a situação de uma nota${jogador ? ` de ${jogador}` : ""}`;
    if (textoLimpo(d.texto)) linhas.push(textoLimpo(d.texto)!);
  } else if (coisa && /^(insert|update|delete|item_|ficha_|ryo_item_(criar|editar|retirar|reativar|excluir)$|garganta_item_)/.test(a)) {
    const fim = /insert|criar|criado/.test(a) ? ["criad", "criou"]
      : /delete|excluir/.test(a) ? ["excluíd", "excluiu"]
        : /arquivado|retirar/.test(a) ? ["retirad", "retirou"] : /reativar/.test(a) ? ["reativad", "reativou"] : ["editad", "alterou"];
    titulo = `${coisa[0]} ${fim[0]}${coisa[1] ? "a" : "o"}`;
    const alvo = tabela === "ninja_fichas"
      ? ehDe(jogador) ? `a ficha de ${jogador}` : "a própria ficha"
      : nome ?? `${coisa[1] ? "uma" : "um"} ${minuscula(coisa[0])}`;
    frase = `${autor} ${fim[1]} ${alvo}`;
  } else {
    titulo = categoriaVisualAuditoria(a, tabela, r.tipo).rotulo;
    const alvo = nome ?? ehDe(jogador);
    frase = `${autor} ${minuscula(descreverAcaoAuditoria(a, tabela, antes, depois))}${alvo ? `: ${alvo}` : ""}`;
    if (nome && ehDe(jogador)) linhas.push(`Player: ${jogador}`);
  }

  const semDiff = a.endsWith("_estornada");
  const mudancas = semDiff ? [] : analise.alteracoes;
  // Registro de um lado só: no retrocesso/restauração o "depois" é o que voltou.
  if (a === "registro_restaurado" && depois) linhas.push("Voltou como estava antes da exclusão");
  const emMoeda = analise.alteracoes.find((c) => c.deltaTexto);
  if ((titulo === "Ajuste de saldo" || titulo === "Ajuste de XP" || titulo === "Ajuste de inventário") && emMoeda?.deltaTexto) {
    linhas.push(`Variação: ${emMoeda.deltaTexto}`);
  }

  return {
    icone: ICONES.find(([re]) => re.test(a))?.[1] ?? coisa?.[2] ?? "📋",
    titulo: `${titulo} · ${rotuloLocalAuditoria(r.local, tabela)}`,
    frase,
    linhas,
    mudancas: mudancas.slice(0, 4),
    maisMudancas: Math.max(0, mudancas.length - 4),
    semAnterior: Boolean(analise.semAnterior),
    situacao,
  };
}

/** Linha do CSV, com os mesmos textos da tela. */
export function linhaCsvAuditoria(r: RegistroAuditoria): string[] {
  const c = montarCartaoAuditoria(r);
  const dt = formatarDataHoraAuditoria(r.criadoEmIso);
  const analise = analisarMudancaAuditoria({
    acaoCodigo: r.acaoCodigo ?? "", alvoTabela: r.alvoTabela ?? null, alvoId: r.alvoId ?? null, autor: r.staff,
    dadosAntes: r.antes, dadosDepois: r.depois,
  });
  const junta = (lado: "antes" | "depois") => analise.alteracoes.map((m) => `${m.rotulo}: ${m[lado]}`).join(" | ");
  const reversao = r.reversao ? formatarDataHoraAuditoria(r.reversao.em)?.dataHora : null;
  return [
    dt?.data ?? r.horario, dt?.hora ?? "", r.staff, formatarValorCampoAuditoria("cargo", r.staffCargo ?? "").replace("Vazio", ""),
    rotuloLocalAuditoria(r.local, r.alvoTabela), c.frase, r.jogador ?? "", c.linhas.join(" | "), r.motivo ?? "",
    c.semAnterior ? "Valor anterior não registrado" : junta("antes"), junta("depois"),
    c.situacao?.rotulo ?? (r.reversao ? `Retrocedido por ${r.reversao.por} em ${reversao}` : ""),
  ];
}

export const CABECALHO_CSV_AUDITORIA = [
  "Data (Brasília)", "Horário", "Quem fez", "Cargo", "Local", "O que aconteceu", "Player afetado", "Detalhes", "Motivo",
  "Como era antes", "Como ficou", "Situação",
];
