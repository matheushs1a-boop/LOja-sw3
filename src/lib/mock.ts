import type {
  EventoAgenda,
  ItemInventario,
  ItemLoja,
  JogadorPerfil,
  PostMuralItem,
  RegistroAuditoria,
  TransacaoRyo,
} from "@/types";

export const MOCK_USUARIO_ATUAL_ID = "kaito";

export const MOCK_CUPONS: Record<string, number> = {
  LUARUBRA: 10,
  NOVATO: 5,
};

export const MOCK_ITENS: ItemLoja[] = [
  {
    id: 1,
    slug: "kunai-aco-negro",
    nome: "Kunai de aço negro",
    categoria: "Armas",
    raridade: "comum",
    preco: 350,
    estoque: 42,
    limitePorJogador: null,
    eventoNome: null,
    icone: "kunai",
    descricao: "Lâmina leve e equilibrada. A arma padrão de todo genin.",
    ativo: true,
  },
  {
    id: 2,
    slug: "shuriken-gemea",
    nome: "Shuriken gêmea",
    categoria: "Armas",
    raridade: "raro",
    preco: 1200,
    estoque: 15,
    limitePorJogador: null,
    eventoNome: null,
    icone: "shuriken",
    descricao: "Par de shurikens que volta para quem lançou.",
    ativo: true,
  },
  {
    id: 3,
    slug: "pergaminho-selamento",
    nome: "Pergaminho de selamento",
    categoria: "Pergaminhos",
    raridade: "raro",
    preco: 1800,
    estoque: 8,
    limitePorJogador: null,
    eventoNome: null,
    icone: "scroll",
    descricao: "Sela um objeto ou uma invocação por uma cena.",
    ativo: true,
  },
  {
    id: 4,
    slug: "dragao-de-brasa",
    nome: "Dragão de brasa",
    categoria: "Jutsus",
    raridade: "epico",
    preco: 4800,
    estoque: 3,
    limitePorJogador: null,
    eventoNome: null,
    icone: "flame",
    descricao: "Jutsu de fogo de alto custo de chakra. Exige rank Chūnin.",
    descontoEvento: 20,
    ativo: true,
  },
  {
    id: 5,
    slug: "mascara-do-corvo",
    nome: "Máscara do corvo",
    categoria: "Equipamentos",
    raridade: "epico",
    preco: 3600,
    estoque: 5,
    limitePorJogador: null,
    eventoNome: null,
    icone: "mask",
    descricao: "Esconde sua identidade e dá +1 em furtividade.",
    ativo: true,
  },
  {
    id: 6,
    slug: "elixir-de-chakra",
    nome: "Elixir de chakra",
    categoria: "Consumíveis",
    raridade: "comum",
    preco: 250,
    estoque: 99,
    limitePorJogador: null,
    eventoNome: null,
    icone: "flask",
    descricao: "Recupera parte do chakra durante um combate.",
    ativo: true,
  },
  {
    id: 7,
    slug: "lamina-da-lua-rubra",
    nome: "Lâmina da lua rubra",
    categoria: "Armas",
    raridade: "lendario",
    preco: 15000,
    estoque: 1,
    limitePorJogador: 1,
    eventoNome: "Festival da Lua Rubra",
    icone: "sword",
    descricao: "Item único do festival. Existe apenas uma no servidor.",
    descricaoLonga: `Forjada sob a última lua vermelha, a lâmina absorve o chakra de quem a empunha.

### Como funciona
- Cada golpe acumula **1 marca lunar** no alvo (máx. 3).
- Com 3 marcas, a próxima técnica especial causa **dano dobrado**.

*Item único: só existe uma no servidor.*`,
    descontoEvento: 30,
    ativo: true,
    notas: [
      { id: 1, rotulo: "Criador", valor: "Raiden", cor: "verde", ordem: 0 },
      { id: 2, rotulo: "Requisito", valor: "Rank Chūnin", cor: "azul", ordem: 1 },
      {
        id: 3,
        rotulo: "Observação",
        valor: "Não pode ser trocado",
        cor: "vermelho",
        ordem: 2,
      },
    ],
    tecnicas: [
      {
        id: 1,
        aba: "base",
        nome: "Corte crescente",
        tipo: "basico",
        descricao:
          "Um corte horizontal rápido. Aplica 1 marca lunar no alvo.",
        tags: ["Rápido"],
        stats: [
          { rotulo: "Dano", valor: "8" },
          { rotulo: "Chakra", valor: "0" },
          { rotulo: "Recarga", valor: "Nenhuma" },
        ],
        ordem: 0,
      },
      {
        id: 2,
        aba: "base",
        nome: "Eclipse rubro",
        tipo: "especial",
        descricao:
          "Usada durante a preparação de outro golpe, cancela o ataque sem atraso e deixa a técnica pronta de novo. Serve para enganar o oponente.",
        tags: ["Sem armadura", "Finta"],
        stats: [
          { rotulo: "Dano", valor: "Nenhum" },
          { rotulo: "Chakra", valor: "10" },
          { rotulo: "Recarga", valor: "1 turno" },
        ],
        ordem: 1,
      },
      {
        id: 3,
        aba: "base",
        nome: "Eclipse rubro: arremesso",
        tipo: "variante",
        descricao:
          "Se houver um objeto por perto, o golpe o arremessa contra o alvo. Diferente da versão normal, esta gasta chakra extra.",
        tags: [
          "Imbloqueável",
          "Sem armadura",
          "Ignora derrubada",
          "Projétil",
        ],
        stats: [
          { rotulo: "Dano", valor: "15 (objeto)" },
          { rotulo: "Chakra", valor: "20" },
          { rotulo: "Recarga", valor: "2 turnos" },
        ],
        ordem: 2,
      },
      {
        id: 4,
        aba: "despertar",
        nome: "Maré de sangue",
        tipo: "ultimate",
        descricao:
          "Consome todas as marcas lunares e libera uma onda em área. O dano aumenta 10 por marca consumida.",
        tags: ["Imbloqueável", "Área", "Ignora esquiva"],
        stats: [
          { rotulo: "Dano", valor: "30 + 10/marca" },
          { rotulo: "Chakra", valor: "50" },
          { rotulo: "Recarga", valor: "1 por cena" },
        ],
        ordem: 0,
      },
    ],
  },
  {
    id: 8,
    slug: "pergaminho-de-invocacao",
    nome: "Pergaminho de invocação",
    categoria: "Pergaminhos",
    raridade: "lendario",
    preco: 9000,
    estoque: 2,
    limitePorJogador: 1,
    eventoNome: null,
    icone: "spiral",
    descricao:
      "Pacto com uma criatura à sua escolha. A staff aprova a criatura.",
    ativo: true,
  },
  {
    id: 9,
    slug: "colete-tatico",
    nome: "Colete tático",
    categoria: "Equipamentos",
    raridade: "comum",
    preco: 600,
    estoque: 3,
    limitePorJogador: null,
    eventoNome: null,
    icone: "vest",
    descricao: "Proteção básica com bolsos para ferramentas.",
    ativo: true,
  },
  {
    id: 10,
    slug: "pilula-do-soldado",
    nome: "Pílula do soldado",
    categoria: "Consumíveis",
    raridade: "raro",
    preco: 900,
    estoque: 0,
    limitePorJogador: null,
    eventoNome: null,
    icone: "pill",
    descricao: "Restaura o vigor por três turnos.",
    ativo: true,
  },
];

export const MOCK_INVENTARIO: ItemInventario[] = [
  {
    id: "inv-1",
    nome: "Kunai de aço negro",
    raridade: "comum",
    icone: "kunai",
    quantidade: 3,
  },
  {
    id: "inv-2",
    nome: "Elixir de chakra",
    raridade: "comum",
    icone: "flask",
    quantidade: 2,
  },
];

export const MOCK_EXTRATO: TransacaoRyo[] = [
  {
    id: "tx-1",
    data: "25/11, 14:02",
    descricao: "Recompensa da missão rank B",
    valor: 3000,
  },
  {
    id: "tx-2",
    data: "24/11, 21:40",
    descricao: "Kunai de aço negro (3x)",
    valor: -1050,
  },
];

export const MOCK_POSTS_MURAL: PostMuralItem[] = [
  {
    id: "post-1",
    tipo: "aviso",
    titulo: "O Festival da Lua Rubra começou",
    texto:
      "Descontos em itens lendários até domingo. Cada ninja pode comprar um item único.",
    autor: "Raiden (staff)",
    horario: "Hoje, 10:00",
    fixado: true,
  },
  {
    id: "post-2",
    tipo: "venda",
    titulo: "Vendo Máscara do Corvo",
    texto: "Pouco usada. 3.000 Ryō. Me chama no privado do Discord.",
    autor: "@sakon",
    horario: "Ontem, 22:13",
  },
  {
    id: "post-3",
    tipo: "troca",
    titulo: "Troco Pergaminho de Selamento",
    texto: "Aceito Shuriken Gêmea ou duas Pílulas do Soldado.",
    autor: "@mei.r",
    horario: "Ontem, 18:47",
  },
];

export const MOCK_JOGADORES: JogadorPerfil[] = [
  {
    id: "kaito",
    nome: "Kaito Hayabusa",
    usuario: "@kaito",
    vila: "Vila do Vento Cinzento",
    rank: "Chūnin",
    cargo: "admin",
    ryo: 12500,
    notas: [
      {
        id: "n-1",
        notaDbId: 1,
        texto: "Entregar Kunai de aço negro (3x) no RP",
        tipo: "entrega",
        status: "feito",
        alteradoPor: "Raiden",
        alteradoEm: "24/11, 22:05",
      },
      {
        id: "n-2",
        notaDbId: 2,
        texto: "Gerar ficha do jutsu Dragão de brasa",
        tipo: "ficha",
        status: "pendente",
        alteradoPor: "Raiden",
        alteradoEm: "25/11, 09:12",
      },
    ],
  },
  {
    id: "sakon",
    nome: "Sakon Yami",
    usuario: "@sakon",
    vila: "Vila da Névoa Sombria",
    rank: "Genin",
    cargo: "jogador",
    ryo: 4300,
    notas: [
      {
        id: "n-3",
        notaDbId: 3,
        texto: "Pagar prêmio do torneio (2.000 Ryō)",
        tipo: "recompensa",
        status: "gerado",
        alteradoPor: "Hana",
        alteradoEm: "23/11, 19:30",
      },
    ],
  },
  {
    id: "mei",
    nome: "Mei Ryū",
    usuario: "@mei.r",
    vila: "Vila do Pico Rubro",
    rank: "Chūnin",
    cargo: "jogador",
    ryo: 8900,
    notas: [
      {
        id: "n-4",
        notaDbId: 4,
        texto: "Verificar denúncia de troca no mural",
        tipo: null,
        status: "pendente",
        alteradoPor: "Hana",
        alteradoEm: "26/11, 08:41",
      },
    ],
  },
];

export const MOCK_AUDITORIA: RegistroAuditoria[] = [
  {
    id: "log-1",
    horario: "26/11, 08:41",
    staff: "Hana",
    acao: "Criou uma nota para @mei.r",
    valorAnterior: "—",
    valorNovo: "pendente",
  },
  {
    id: "log-2",
    horario: "25/11, 14:02",
    staff: "Raiden",
    acao: "Deu 3.000 Ryō para @kaito (missão rank B)",
    valorAnterior: "両 9.500",
    valorNovo: "両 12.500",
  },
];

export const MOCK_EVENTOS: EventoAgenda[] = [
  {
    id: "ev-lua-rubra",
    nome: "Festival da Lua Rubra",
    descricao:
      "Até 30% de desconto em itens lendários. Um item único por ninja.",
    faixa: "Termina em ",
    ativo: true,
  },
  {
    id: "ev-genin",
    nome: "Semana do Genin",
    descricao:
      "10% de desconto em itens comuns para quem entrou no servidor este mês.",
    faixa: "Começa em 5 dias",
    ativo: false,
  },
];

export const MOCK_VENDAS_HOJE = 4;
