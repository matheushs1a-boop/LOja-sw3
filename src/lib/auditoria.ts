import type { PerfilAuditoriaRelacionado } from "@/types";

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

const CAMPOS_RUIDO_DIFF = new Set(["updated_at", "atualizado_em"]);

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
  imagem_url: "URL da imagem",
  categoria: "Categoria",
  categoria_id: "ID da categoria",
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
  missao_id: "ID da missão",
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
  extras: "Spins extras",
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

  if (a === "compra_estornada") return { rotulo: "Estorno", tom: "alerta" };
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
    return `Denúncia no mural (${suf})`;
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
  if (valor === null || valor === undefined || valor === "") return "Vazio";
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";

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
      if (jog) return jog;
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
      chave === "tipo"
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
    return JSON.stringify(valor, null, 2);
  }

  if (ehObjeto(valor)) {
    const entradas = Object.entries(valor);
    if (entradas.length === 0) return "Vazio";
    const simples = entradas.every(([, v]) => v === null || ["string", "number", "boolean"].includes(typeof v));
    if (simples && entradas.length <= 6) {
      return entradas
        .map(([k, v]) => `${humanizarChave(k)}: ${formatarValorCampoAuditoria(k, v, opcoes)}`)
        .join(" · ");
    }
    return JSON.stringify(valor, null, 2);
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
  if (a === "compra_estornada") {
    const jog = resolverJogador(textoLimpo(d.jogador_id) ?? textoLimpo(ant.jogador_id) ?? alvoId, ctx);
    add("Jogador", jog);
    const val = numeroFinito(d.valor ?? d.total ?? ant.total);
    if (val !== null) add("Estornado", `${formatarNumero(val)} S Ryō`, "moeda");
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

  if (!temAntes && !temDepois) {
    return {
      modo: "sem_dados",
      resumoCurto: "Sem detalhes extras gravados neste evento.",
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

      for (const chave of chaves) {
        const vAntes = antesObj[chave];
        const vDepois = depoisObj[chave];
        if (chave === "motivo" && !Object.hasOwn(antesObj, "motivo") && destaques.some((d) => d.rotulo === "Motivo")) {
          continue;
        }
        const rotulo = humanizarChave(chave);
        const fAntes = formatarValorCampoAuditoria(chave, vAntes, { acaoCodigo, alvoTabela, objRef: antesObj, ctx });
        const fDepois = formatarValorCampoAuditoria(chave, vDepois, { acaoCodigo, alvoTabela, objRef: depoisObj, ctx });

        if (saoIguais(vAntes, vDepois) || CAMPOS_RUIDO_DIFF.has(chave)) {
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
        registrados: [],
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
      ? Object.entries(depoisObj).map(([chave, v]) => {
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
    ? Object.entries(antesObj).map(([chave, v]) => {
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
