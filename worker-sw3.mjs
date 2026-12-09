// Entrada do Worker "loja-sw3": o worker gerado pelo OpenNext (fetch = o site)
// + a rotina agendada (Cron Trigger, wrangler.jsonc → triggers.crons).
//
// A rotina NÃO passa pelo Next (gasta pouquíssima CPU): a cada hora pede ao banco
// as imagens de anúncios do mural vencidos, encerrados ou apagados
// (RPC mural_imagens_orfas, migration 0053), apaga os arquivos do bucket
// "mural-imagens" e marca no banco. Usa a chave service_role, que só existe no
// servidor (segredo SUPABASE_SERVICE_ROLE_KEY no painel da Cloudflare).
import openNextWorker from "./.open-next/worker.js";

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";

const SUPABASE_PADRAO = "https://chpdmevgnkjihwbaajkl.supabase.co";

async function limparImagensMural(env) {
  const url = (env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_PADRAO).replace(/\/$/, "");
  const chave = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chave) {
    console.log("mural-imagens: sem SUPABASE_SERVICE_ROLE_KEY, limpeza pulada");
    return;
  }
  const cabecalhos = { apikey: chave, Authorization: `Bearer ${chave}`, "Content-Type": "application/json" };

  const r = await fetch(`${url}/rest/v1/rpc/mural_imagens_orfas`, {
    method: "POST",
    headers: cabecalhos,
    body: JSON.stringify({ p_limite: 200 }),
  });
  if (!r.ok) {
    console.log("mural-imagens: falha ao listar", r.status);
    return;
  }
  const orfas = await r.json();
  if (!Array.isArray(orfas) || orfas.length === 0) return;

  const apagar = await fetch(`${url}/storage/v1/object/mural-imagens`, {
    method: "DELETE",
    headers: cabecalhos,
    body: JSON.stringify({ prefixes: orfas.map((o) => o.path) }),
  });
  if (!apagar.ok) {
    console.log("mural-imagens: falha ao apagar", apagar.status);
    return;
  }
  await fetch(`${url}/rest/v1/rpc/mural_imagens_marcar_apagadas`, {
    method: "POST",
    headers: cabecalhos,
    body: JSON.stringify({ p_ids: orfas.map((o) => o.id) }),
  });
  console.log(`mural-imagens: ${orfas.length} imagem(ns) apagada(s)`);
}

export default {
  fetch: openNextWorker.fetch,
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(limparImagensMural(env));
  },
};
