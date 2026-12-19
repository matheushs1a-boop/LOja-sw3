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

/** "Tecnica"/"Técnicas" e "Arma Ninja"/"Armas Ninjas" viram a mesma chave (igual a ryo_categoria_chave no banco). */
export function chaveCategoria(c: string) {
  return semAcento(c).replace(/s\b/g, "").replace(/\s+/g, " ").trim();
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

/** Seção da vitrine (tabela ryo_secoes, editada pela staff). Só muda o site; o bot usa a categoria. */
export interface SecaoRyo {
  id: number;
  nome: string;
  cor: string;
  categorias: string[];
  padrao: boolean;
  ordem: number;
}

/** Usada quando a categoria não está em nenhuma seção e não há seção padrão. */
export const SECAO_OUTROS: SecaoRyo = { id: 0, nome: "Outros", cor: "#7A6A55", categorias: [], padrao: false, ordem: 9999 };

/** As três de antes, só quando a lista do banco não chega (erro). Lista vazia = tudo em "Outros". */
export const SECOES_RYO_INICIAIS: SecaoRyo[] = [
  { id: -1, nome: "Item", cor: "#D9402B", categorias: ["arma ninja", "armadura", "upgrade", "taijutsu", "item", "outro"], padrao: true, ordem: 0 },
  { id: -2, nome: "Substância", cor: "#2F8F6B", categorias: ["consumivel", "substancia"], padrao: false, ordem: 1 },
  { id: -3, nome: "Suporte", cor: "#6B3FA0", categorias: ["tecnica", "suporte"], padrao: false, ordem: 2 },
];

/** Normaliza o retorno de ryo_secoes_lista (bigint chega como número ou texto). */
export function lerSecoesRyo(bruto: unknown): SecaoRyo[] | null {
  if (!Array.isArray(bruto)) return null;
  return bruto.map((s) => ({
    id: Number(s.id),
    nome: String(s.nome),
    cor: String(s.cor),
    categorias: Array.isArray(s.categorias) ? s.categorias.map(String) : [],
    padrao: Boolean(s.padrao),
    ordem: Number(s.ordem),
  }));
}

export function secaoDoItem(categoria: string, secoes: SecaoRyo[] | null): SecaoRyo {
  const lista = secoes ?? SECOES_RYO_INICIAIS;
  const k = chaveCategoria(categoria);
  return lista.find((s) => s.categorias.includes(k)) ?? lista.find((s) => s.padrao) ?? SECAO_OUTROS;
}

/** Imagem da moeda Ryō. O `?v` troca a cópia antiga guardada no navegador. */
export const ICONE_RYO_PADRAO = "/arte/ryo.webp?v=2";
export const ICONE_RYO_NOTA = "/arte/ryo-nota.webp";
