// Substitui o pacote @supabase/node-fetch pelo fetch nativo.
// O Supabase só usa o node-fetch quando `fetch` não existe; no Cloudflare Workers e no
// navegador ele sempre existe. Sem este atalho o polyfill (~310 KB) entrava 4 vezes no
// Worker e estourava o limite de 3 MiB do plano Free.
const fetchNativo = (...args) => globalThis.fetch(...args);

export default fetchNativo;
export const Headers = globalThis.Headers;
export const Request = globalThis.Request;
export const Response = globalThis.Response;
