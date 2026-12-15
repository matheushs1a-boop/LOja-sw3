import type { LojaRyoDados } from "@/app/loja/ryo-actions";

// Vitrine da Loja de Ryō guardada na memória da aba por 60 s: ir à página de um item e voltar
// não repete a consulta. Compra e edição da staff apagam (dados de saldo e estoque frescos).
const VALIDADE_MS = 60_000;
let cache: { dados: LojaRyoDados; em: number } | null = null;

export function guardarVitrineRyo(dados: LojaRyoDados) {
  cache = { dados, em: Date.now() };
}

export function lerVitrineRyoEmCache(): LojaRyoDados | null {
  if (!cache || Date.now() - cache.em > VALIDADE_MS) return null;
  return cache.dados;
}

export function invalidarVitrineRyo() {
  cache = null;
}
