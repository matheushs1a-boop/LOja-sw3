import type { ItemRyo, RequisitoRyo } from "@/app/loja/ryo-actions";

// Textos e grupos da Loja de Ryō, usados pela vitrine, pelo modal de compra e pela página do item.
export function textoRequisito(r: RequisitoRyo) {
  if (r.tipo === "level") return `Level ${r.valor}+`;
  return r.nome ? `Cargo ${r.nome}` : "Cargo do Discord";
}

export function usosTexto(usos: number) {
  if (usos === 0) return "Usos infinitos";
  return usos === 1 ? "Uso único" : `${usos} usos por unidade`;
}

export function estoqueTexto(i: ItemRyo) {
  if (i.expirado) return "Prazo encerrado";
  if (!i.a_venda) return "Indisponível";
  if (i.quantidade <= 0) return "Esgotado";
  if (i.infinito) return "Estoque ∞";
  return i.quantidade <= 3 ? `Restam ${i.quantidade}` : `${i.quantidade} em estoque`;
}

export function semAcento(t: string) {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

/** "Tecnica" e "Tecnicas" são a mesma categoria: junta singular/plural e acento. */
export function chaveCategoria(c: string) {
  return semAcento(c).replace(/s$/, "");
}

const NOME_CATEGORIA: Record<string, string> = {
  "arma ninja": "Armas Ninja",
  armadura: "Armaduras",
  consumivel: "Consumíveis",
  taijutsu: "Taijutsu",
  tecnica: "Técnicas",
  upgrade: "Upgrades",
  substancia: "Substâncias",
  suporte: "Suporte",
  item: "Itens",
  outro: "Outros",
};

export function rotuloCategoria(c: string) {
  return NOME_CATEGORIA[chaveCategoria(c)] ?? c;
}

/**
 * Seções da Loja de Ryō no site (decisão do dono em 15/12/2026): o bot tem várias categorias,
 * aqui elas se juntam em três. Só muda a exibição; o bot continua com as categorias dele.
 *   Substância = Consumível/Substância · Suporte = Técnica(s)/Suporte · Item = o resto.
 */
export type GrupoRyo = "item" | "substancia" | "suporte";
export const GRUPOS_RYO: { chave: GrupoRyo; nome: string; cor: string }[] = [
  { chave: "item", nome: "Item", cor: "#D9402B" },
  { chave: "substancia", nome: "Substância", cor: "#2F8F6B" },
  { chave: "suporte", nome: "Suporte", cor: "#6B3FA0" },
];

export function grupoRyo(c: string): GrupoRyo {
  const k = chaveCategoria(c);
  if (k === "consumivel" || k === "substancia") return "substancia";
  if (k === "tecnica" || k === "suporte") return "suporte";
  return "item";
}

export function dadosGrupo(g: string) {
  return GRUPOS_RYO.find((x) => x.chave === g) ?? GRUPOS_RYO[0];
}

