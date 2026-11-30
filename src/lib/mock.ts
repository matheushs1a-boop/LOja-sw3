import itensLojaJson from "@/data/golpes/itens-loja.json";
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

/**
 * Todos os itens da loja são gerados automaticamente a partir do ZIP dos comandos do bot
 * + thumbs em IMAGENS/ e PROMPTS/GOLPES/ (scripts/golpes/publicar.mjs).
 */
export const MOCK_ITENS: ItemLoja[] = itensLojaJson as ItemLoja[];

export const MOCK_INVENTARIO: ItemInventario[] = [
  {
    id: "inv-giro-kkg",
    nome: "Giro de Kekkei Genkai",
    raridade: "epico",
    icone: "spiral",
    quantidade: 3,
    lethItemId: "072",
  },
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
    stoken: 300,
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
    stoken: 0,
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
    stoken: 150,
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
