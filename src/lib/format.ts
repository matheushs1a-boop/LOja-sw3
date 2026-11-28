import type {
  Categoria,
  FiltroCategoria,
  IconeItemId,
  ItemLoja,
  Raridade,
  StatusNota,
  TipoPostMural,
} from "@/types";

export const RARIDADE_LABEL: Record<Raridade, string> = {
  comum: "Comum",
  raro: "Raro",
  epico: "Épico",
  lendario: "Lendário",
};

export const RARIDADE_ORDEM: Record<Raridade, number> = {
  comum: 0,
  raro: 1,
  epico: 2,
  lendario: 3,
};

export const CATEGORIAS: Categoria[] = [
  "Armas",
  "Pergaminhos",
  "Jutsus",
  "Equipamentos",
  "Consumíveis",
];

export const FILTROS_CATEGORIA: FiltroCategoria[] = ["Todos", ...CATEGORIAS];

export const OPCOES_ICONE: { id: IconeItemId; label: string }[] = [
  { id: "kunai", label: "Kunai" },
  { id: "shuriken", label: "Shuriken" },
  { id: "sword", label: "Lâmina" },
  { id: "scroll", label: "Pergaminho" },
  { id: "spiral", label: "Selo / Invocação" },
  { id: "flame", label: "Jutsu / Chama" },
  { id: "mask", label: "Máscara" },
  { id: "vest", label: "Colete" },
  { id: "flask", label: "Elixir" },
  { id: "pill", label: "Pílula" },
];

export const TIPOS_MURAL: Record<
  TipoPostMural,
  { label: string; color: string }
> = {
  aviso: { label: "Aviso", color: "var(--gold)" },
  venda: { label: "Venda", color: "var(--ok)" },
  troca: { label: "Troca", color: "var(--info)" },
  procura: { label: "Procura", color: "var(--procura)" },
};

export const STATUS_NOTA_META: Record<
  StatusNota,
  { label: string; shortClass: "p" | "f" | "g"; color: string }
> = {
  pendente: { label: "Pendente", shortClass: "p", color: "var(--warn)" },
  feito: { label: "Feito", shortClass: "f", color: "var(--ok)" },
  gerado: { label: "Gerado", shortClass: "g", color: "var(--info)" },
};

export function formatarRyo(valor: number): string {
  return valor.toLocaleString("pt-BR");
}

export function formatarAgora(): string {
  const d = new Date();
  return (
    d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) +
    ", " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  );
}

/**
 * Apenas cálculo visual para prévia na interface.
 * O preço oficial cobrado na compra será validado exclusivamente no banco (RPC do Codex).
 */
export function calcularPrecoExibicao(
  item: ItemLoja,
  descontoCupom = 0,
): number {
  // Mesma fórmula de comprar_item() no banco: max(1, round(preço × (1 − desc) × (1 − cupom))).
  // É só exibição: quem cobra é o servidor.
  return Math.max(
    1,
    Math.round(
      item.preco *
        (1 - (item.descontoEvento || 0) / 100) *
        (1 - descontoCupom / 100),
    ),
  );
}

/** Gera um slug aceito por itens.slug (check '^[a-z0-9-]+$'). */
export function slugDe(texto: string): string {
  return (
    texto
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}
