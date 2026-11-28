import type {
  Category,
  CategoryFilter,
  GlyphId,
  MuralKind,
  NoteStatus,
  Rarity,
  ShopItem,
} from "@/types/sw3";

export const RARITY_LABEL: Record<Rarity, string> = {
  comum: "Comum",
  raro: "Raro",
  epico: "Épico",
  lendario: "Lendário",
};

export const RARITY_ORDER: Record<Rarity, number> = {
  comum: 0,
  raro: 1,
  epico: 2,
  lendario: 3,
};

export const CATEGORIES: Category[] = [
  "Armas",
  "Pergaminhos",
  "Jutsus",
  "Equipamentos",
  "Consumíveis",
];

export const CATEGORY_FILTERS: CategoryFilter[] = ["Todos", ...CATEGORIES];

export const GLYPH_OPTIONS: { id: GlyphId; label: string }[] = [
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

export const MURAL_KINDS: Record<MuralKind, { label: string; color: string }> =
  {
    aviso: { label: "Aviso", color: "var(--kin)" },
    venda: { label: "Venda", color: "var(--ok)" },
    troca: { label: "Troca", color: "var(--info)" },
    procura: { label: "Procura", color: "#B79BE0" },
  };

export const NOTE_STATUS_META: Record<
  NoteStatus,
  { label: string; shortClass: "p" | "f" | "g"; color: string }
> = {
  pendente: { label: "Pendente", shortClass: "p", color: "var(--warn)" },
  feito: { label: "Feito", shortClass: "f", color: "var(--ok)" },
  gerado: { label: "Gerado", shortClass: "g", color: "var(--info)" },
};

export const DEMO_COUPONS: Record<string, number> = {
  LUARUBRA: 10,
  NOVATO: 5,
};

export function formatRyo(value: number): string {
  return value.toLocaleString("pt-BR");
}

export function formatNow(): string {
  const d = new Date();
  return (
    d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) +
    ", " +
    d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  );
}

export function calcItemPrice(item: ShopItem, couponDiscount: number): number {
  return Math.round(
    item.preco *
      (1 - (item.descontoEvento || 0) / 100) *
      (1 - couponDiscount / 100),
  );
}
