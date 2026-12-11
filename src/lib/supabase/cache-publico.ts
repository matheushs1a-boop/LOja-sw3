import "server-only";

/**
 * Cache leve para dados públicos compartilhados entre todos os visitantes
 * (catálogo base da loja, eventos, vitrine do bot, Garganta e mural).
 *
 * Camada 1: memória do isolate (TTL curto, <0,1 ms de CPU, zero JSON.parse).
 * Camada 2: Cloudflare Cache API (`caches.default`), quando disponível no Worker.
 * Invalidação explícita via `invalidarCachePublico()` sempre que a staff alterar dados.
 */

export type ChaveCachePublico = "catalogo" | "garganta" | "mural" | "sitemap" | "spin-clas" | "cargos-discord";

interface EntradaMemoria {
  expiraEm: number;
  valor: unknown;
}

const memoria = new Map<ChaveCachePublico, EntradaMemoria>();

interface CacheStorageCloudflare {
  default?: Cache;
}

function obterCacheEdge(): Cache | null {
  try {
    const g = globalThis as unknown as { caches?: CacheStorageCloudflare };
    return g.caches?.default ?? null;
  } catch {
    return null;
  }
}

function urlDaChave(chave: ChaveCachePublico): string | null {
  const origem = process.env.APP_ORIGIN;
  if (!origem) return null;
  try {
    // v3: o pacote do catálogo mudou de formato na integração de 11/12 (resumo + vitrine).
    return new URL(`/.sw3-cache/v3/${chave}`, origem).href;
  } catch {
    return null;
  }
}

export async function lerOuCarregarCachePublico<T>(
  chave: ChaveCachePublico,
  carregar: () => Promise<{ ok: boolean; dados: T }>,
  opcoes?: { ttlMemoriaMs?: number; ttlEdgeSeg?: number },
): Promise<{ dados: T; doCache: boolean; ok: boolean }> {
  const ttlMemoriaMs = opcoes?.ttlMemoriaMs ?? 18_000;
  const ttlEdgeSeg = opcoes?.ttlEdgeSeg ?? 45;
  const agora = Date.now();

  const emMem = memoria.get(chave);
  if (emMem && emMem.expiraEm > agora) {
    return { dados: emMem.valor as T, doCache: true, ok: true };
  }

  const edge = obterCacheEdge();
  const reqUrl = urlDaChave(chave);
  if (edge && reqUrl) {
    try {
      const hit = await edge.match(reqUrl);
      if (hit) {
        const dados = (await hit.json()) as T;
        memoria.set(chave, { valor: dados, expiraEm: agora + ttlMemoriaMs });
        return { dados, doCache: true, ok: true };
      }
    } catch {
      // Cache da borda indisponível — segue para leitura ao vivo.
    }
  }

  const resultado = await carregar();
  if (resultado.ok) {
    memoria.set(chave, { valor: resultado.dados, expiraEm: Date.now() + ttlMemoriaMs });
    if (edge && reqUrl) {
      try {
        const resposta = new Response(JSON.stringify(resultado.dados), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${ttlEdgeSeg}, s-maxage=${ttlEdgeSeg}`,
          },
        });
        await edge.put(reqUrl, resposta);
      } catch {
        // Ignora erro de gravação na Cache API (nunca derruba a página).
      }
    }
  }

  return { dados: resultado.dados, doCache: false, ok: resultado.ok };
}

/** Invalida o cache público na memória do isolate e na Cloudflare Cache API. */
export async function invalidarCachePublico(
  chaves: ChaveCachePublico[] = ["catalogo", "mural"],
): Promise<void> {
  const edge = obterCacheEdge();
  await Promise.all(
    chaves.map(async (chave) => {
      memoria.delete(chave);
      const url = urlDaChave(chave);
      if (!edge || !url) return;
      try {
        await edge.delete(url);
      } catch {
        // Ignora falha de limpeza na Cache API.
      }
    }),
  );
}

/**
 * Limita quanto tempo a interface espera por uma leitura e devolve o fallback
 * quando a consulta demora ou falha.
 */
export async function comTimeout<T>(
  promessa: PromiseLike<T>,
  ms: number,
  fallback: T,
): Promise<{ valor: T; esgotado: boolean }> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const corrida = await Promise.race([
      Promise.resolve(promessa).then((valor) => ({ valor, esgotado: false })),
      new Promise<{ valor: T; esgotado: boolean }>((resolve) => {
        timer = setTimeout(() => resolve({ valor: fallback, esgotado: true }), ms);
      }),
    ]);
    return corrida;
  } catch {
    return { valor: fallback, esgotado: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * ETag rápido (FNV-1a duplo 64 bits + tamanho) para substituir SHA-256 no Worker
 * e economizar CPU em `/api/sincronizar`.
 */
export function hashEtagRapido(texto: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const a = (h1 >>> 0).toString(16).padStart(8, "0");
  const b = (h2 >>> 0).toString(16).padStart(8, "0");
  return `"${a}${b}-${texto.length.toString(36)}"`;
}
