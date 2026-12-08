/**
 * TRILHA SONORA DO SITE — edite só esta lista.
 *
 * Para pôr uma música nova:
 *   1. coloque o arquivo em `public/sons/musica/` (de preferência .m4a/AAC ou .mp3, que tocam em
 *      todos os navegadores, inclusive iPhone);
 *   2. acrescente uma linha abaixo com o caminho começando em `/sons/musica/`.
 * Para TROCAR uma música, use um nome de arquivo novo: /sons/* fica um ano no cache do navegador,
 * então um arquivo substituído com o mesmo nome continuaria tocando a versão antiga.
 *
 * Com uma trilha só, ela toca em loop. Com várias, tocam em sequência e a lista recomeça no fim.
 * `volume` (0 a 1, opcional) equilibra uma faixa gravada mais alta ou mais baixa que as outras.
 * O volume que o jogador escolhe fica em Ajustes → Sons → Música.
 *
 * Efeitos sonoros (cliques, compra, spin...) ficam em `public/sons/sons-manifest.json` e são
 * tocados por `Sons.tocar("id")` (src/lib/sons.ts).
 */
export type Trilha = {
  /** Identificador curto e único (usado para lembrar em que ponto a música parou). */
  id: string;
  titulo: string;
  arquivo: string;
  volume?: number;
};

export const TRILHAS: Trilha[] = [
  { id: "konoha-peace", titulo: "Konoha Peace — pt. 1", arquivo: "/sons/musica/konoha-peace.m4a" },
];

/** Teto da música com Geral e Música em 100%: fica abaixo dos efeitos para não cobri-los. */
export const VOLUME_MAX_MUSICA = 0.55;
