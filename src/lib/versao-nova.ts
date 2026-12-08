/**
 * Depois de um deploy, uma aba aberta antes dele ainda pede os pedaços de JS (e as server
 * actions) da versão antiga, que não existem mais: spin, lootbox e outras janelas carregadas
 * sob demanda quebram. Nesses casos recarregar a página resolve: fazemos isso sozinhos, no
 * máximo uma vez a cada 30 s (para nunca entrar em laço de recarga).
 */
const CHAVE = "sw3:recarga-versao";

export function ehErroDeVersaoAntiga(erro: unknown): boolean {
  const e = erro as { name?: string; message?: string } | null;
  const texto = `${e?.name ?? ""} ${e?.message ?? ""}`;
  return /ChunkLoadError|Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to find Server Action|Server Action .* was not found/i.test(
    texto,
  );
}

/** Recarrega a página se o erro for de versão antiga. Devolve true se vai recarregar. */
export function recarregarSeVersaoAntiga(erro: unknown): boolean {
  if (typeof window === "undefined" || !ehErroDeVersaoAntiga(erro)) return false;
  try {
    const ultima = Number(window.sessionStorage.getItem(CHAVE) || 0);
    if (Date.now() - ultima < 30_000) return false;
    window.sessionStorage.setItem(CHAVE, String(Date.now()));
  } catch {
    // sem sessionStorage: recarrega mesmo assim (o erro não se repete na versão nova)
  }
  window.location.reload();
  return true;
}
