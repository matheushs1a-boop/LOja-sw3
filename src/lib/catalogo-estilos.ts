import itensLojaJson from "@/data/golpes/itens-loja.json";
import type { ItemLoja } from "@/types";

/**
 * Fichas dos estilos de luta extraídas dos comandos do bot Iro e das thumbs oficiais
 * (gerado por scripts/golpes/publicar.mjs). Não é o catálogo à venda: serve só para
 * completar imagem, descrição e golpes dos itens que vêm do banco.
 */
export const CATALOGO_ESTILOS: ItemLoja[] = itensLojaJson as ItemLoja[];
