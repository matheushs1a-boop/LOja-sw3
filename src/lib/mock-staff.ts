// Dados de prévia da área da staff (só quando o Supabase não está configurado).
import type { CombateDetalhe, JogadorPerfil, MissaoAdmin, ParticipanteCombate, RelatoMissaoFila } from "@/types";

export const MOCK_FILA_RELATOS: RelatoMissaoFila[] = [
  {
    registroId: 101,
    missaoId: 1,
    missaoTitulo: "Patrulha do portão leste",
    missaoRank: "D",
    recompensaRyo: 300,
    jogadorId: "sakon",
    jogadorNome: "Sakon Yami",
    jogadorUsuario: "@sakon",
    relato:
      "Ronda concluída no canal #portao-leste com dois turnos completos e registro de chegada dos mercadores.",
    entregueEm: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
  },
];

export const MOCK_MISSOES_ADMIN: MissaoAdmin[] = [
  { id: 1, titulo: "Patrulha do portão leste", descricao: "Faça uma ronda de uma cena no portão leste e relate qualquer movimentação estranha.", tipo: "diaria", rank: "D", recompensaRyo: 300, ativa: true },
  { id: 2, titulo: "Entrega de pergaminhos", descricao: "Leve três pergaminhos lacrados até o posto da vila vizinha sem abrir nenhum.", tipo: "diaria", rank: "C", recompensaRyo: 500, ativa: true },
  { id: 3, titulo: "Escolta do mercador", descricao: "Proteja a caravana do mercador Tanaka até a ponte do rio durante uma cena completa.", tipo: "intermediaria", rank: "B", recompensaRyo: 1500, ativa: true },
  { id: 4, titulo: "Ninjas renegados na floresta", descricao: "Encontre e capture o grupo de renegados avistado na Floresta Cinzenta.", tipo: "intermediaria", rank: "A", recompensaRyo: 3000, ativa: true },
  { id: 5, titulo: "Assalto à fortaleza da névoa", descricao: "Infiltre-se na fortaleza, recupere o selo roubado e saia sem alarmes.", tipo: "avancada", rank: "S", recompensaRyo: 8000, ativa: true },
];

/** Máximos na prévia (no banco vêm do bot Iro: player_status.hp_maximo, chakra_maximo e defesa). */
export const MOCK_MAXIMOS: Record<string, { hpMax: number; chakraMax: number; escudoMax: number }> = {
  kaito: { hpMax: 3200, chakraMax: 1600, escudoMax: 120 },
  sakon: { hpMax: 2000, chakraMax: 1000, escudoMax: 0 },
  mei: { hpMax: 4000, chakraMax: 2000, escudoMax: 60 },
};

export function participanteMock(j: JogadorPerfil, agora: string): ParticipanteCombate {
  const m = MOCK_MAXIMOS[j.id] ?? { hpMax: 2000, chakraMax: 1000, escudoMax: 0 };
  return {
    jogadorId: j.id,
    nome: j.nome,
    usuario: j.usuario,
    avatarUrl: j.avatarUrl ?? null,
    rank: j.rank,
    vila: j.vila,
    inscritoEm: agora,
    recompensaPaga: null,
    hp: m.hpMax,
    hpMax: m.hpMax,
    chakra: m.chakraMax,
    chakraMax: m.chakraMax,
    escudo: m.escudoMax,
    escudoMax: m.escudoMax,
    efeitos: [],
  };
}

export function combateMockInicial(jogadores: JogadorPerfil[]): CombateDetalhe {
  const lista = jogadores.slice(0, 3).map((j) => participanteMock(j, "20:02:10"));
  return {
    id: 1,
    missaoId: 3,
    missaoTitulo: "Escolta do mercador",
    status: "inscricoes",
    bossNome: "Renegado da Lua",
    bossTitulo: "Renegado rank S",
    bossImagemUrl: null,
    bossHp: 600,
    bossHpMax: 600,
    recompensaRyo: 1500,
    rodada: 1,
    vezAtual: 0,
    posVisual: 0,
    ordem: [...lista.map((p) => p.jogadorId), "boss"],
    pularCaidos: true,
    passivas: [
      { id: 1, nome: "Pele de pedra lunar", descricao: "Recebe 20% menos dano de taijutsu.", oculta: false, ordem: 0 },
      { id: 2, nome: "Fúria crescente", descricao: "Abaixo de 50% de HP, ataca duas vezes por rodada.", oculta: true, ordem: 1 },
      { id: 3, nome: "Eclipse", descricao: "Ao chegar a 25% de HP, sela o chakra de um ninja aleatório por 1 rodada.", oculta: true, ordem: 2 },
    ],
    participantes: lista.length,
    lista,
    eventos: [
      {
        id: 1,
        lote: "l-0",
        autor: "Raiden",
        alvo: "Renegado da Lua",
        acao: "abertura",
        recurso: null,
        delta: null,
        antes: null,
        depois: null,
        desfeito: false,
        criadoEm: "20:00:00",
        publico: true,
        texto: `Combate iniciado com ${lista.length} participantes`,
        tipoIcone: "turno",
      },
    ],
  };
}
