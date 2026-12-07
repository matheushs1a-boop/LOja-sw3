import type {
  Categoria,
  FiltroCategoria,
  IconeItemId,
  ItemLoja,
  Raridade,
  StatusNota,
  TipoPostMural,
} from "@/types";

export function itemVisivelNaLoja(item: ItemLoja): boolean {
  // Todo item com código Iro (001 a 999) existe no bot: aparece mesmo aguardando mídia.
  // Inclui os itens que a staff cria pelo editor, que recebem o próximo código livre.
  if (/^(?!000)[0-9]{3}$/.test(item.lethItemId ?? "")) {
    return true;
  }

  const descricao = item.descricao.trim();
  return Boolean(item.imagemUrl?.trim()) &&
    Boolean(descricao) && descricao.toLowerCase() !== "falhando";
}

/** Limpa marcas de embed do Discord (#, bordas ╭──╮, :emoji:, ) na prévia dos cards. */
export function formatarResumoItem(item: ItemLoja): string {
  if (item.semDadosZip) return "Falhando";
  const bruto = (item.descricao ?? "").trim();
  if (!bruto) return "Falhando";

  let limpo = bruto
    .replace(/[╭╮╰╯─━═✦◆◇]+/g, " ")
    .replace(/:[a-z0-9_+-]+:/gi, "")
    .replace(/\uFFFD/g, "")
    .replace(/^\s*(?:#+\s*|→\s*|🔹\s*)+/, "")
    .replace(/\s*🔹\s*$/, "")
    .replace(/^_(.+)_$/, "$1")
    .replace(/\[\s*\]\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!/[A-Za-zÀ-ÿ0-9]/.test(limpo)) {
    limpo =
      typeof item.totalGolpes === "number" && item.totalGolpes > 0
        ? `Estilo de ${item.categoria} com ${item.totalGolpes} ${item.totalGolpes === 1 ? "técnica" : "técnicas"}.`
        : `Estilo de ${item.categoria} disponível na loja.`;
  }

  return limpo;
}

export const RARIDADE_LABEL: Record<Raridade, string> = {
  comum: "Comum",
  raro: "Raro",
  epico: "Épico",
  lendario: "Lendário",
};

export const RARIDADE_KANJI: Record<Raridade, string> = {
  comum: "常",
  raro: "稀",
  epico: "極",
  lendario: "伝",
};

export const CORES_SEMANTICAS = {
  notaVerde: "#177A43",
  notaAzul: "#2862C2",
  notaDourada: "#8A6510",
  tagAtordoa: "#9A5A00",
  tagFinta: "#22735B",
  tagRapido: "#00796B",
  raridadeComum: "#8E7766",
  raridadeRaro: "#0A64C3",
  raridadeEpico: "#6B3FA0",
  raridadeLendario: "#F4A21E",
} as const;

export const RARIDADE_ORDEM: Record<Raridade, number> = {
  comum: 0,
  raro: 1,
  epico: 2,
  lendario: 3,
};

export const CATEGORIAS: Categoria[] = [
  "Genética",
  "Espada",
  "Estilo de Luta",
  "Armas Ninjas",
  "Elementais",
  "Arte Sábia",
  "Bijuus",
  "Upgrades",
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
  aviso: { label: "Aviso", color: "var(--torii)" },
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

const TZ_BRASILIA = "America/Sao_Paulo";

export function formatarRyo(valor: number): string {
  return new Intl.NumberFormat("pt-BR").format(valor);
}

export function formatarKpiCompacto(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(valor);
}

export function formatarDataBrasilia(data: Date | string | number): string {
  const d = data instanceof Date ? data : new Date(data);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ_BRASILIA,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatarAgora(): string {
  return formatarDataBrasilia(new Date());
}

/**
 * Apenas cálculo visual para prévia na interface.
 * O preço oficial cobrado na compra será validado exclusivamente no banco (RPC do Codex).
 */
export function calcularPrecoExibicao(
  item: ItemLoja,
  descontoCupom = 0,
): number {
  if (item.preco <= 0) return 0;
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
