// Migração das imagens do Supabase Storage para o Cloudflare R2 (REGRAS L3).
//
// Uso:
//   node scripts/migrar-imagens-r2.mjs                  → só MEDE (baixa, converte em memória, mostra antes/depois)
//   node scripts/migrar-imagens-r2.mjs --executar       → envia o WebP ao R2 e grava supabase/desfazer/r2-urls.sql
//
// Precisa de: .env.local (NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY, nunca impressos),
// R2 ativado na conta, bucket R2_BUCKET criado e domínio público R2_PUBLICO (ex.: https://midia.exemplo.com).
//
// Seguro por construção:
//   * não apaga nada no Supabase (o original fica até alguém conferir e apagar à mão);
//   * NÃO muda o banco: gera r2-trocar-urls.sql (troca as URLs) e r2-desfazer-urls.sql (volta);
//   * confere que cada arquivo novo abre pelo domínio público antes de pôr a URL no SQL.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const EXECUTAR = process.argv.includes("--executar");
const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n").filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]),
);
const URL_SB = env.NEXT_PUBLIC_SUPABASE_URL;
const CHAVE = env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET_R2 = process.env.R2_BUCKET || "sw3-midia";
const PUBLICO = (process.env.R2_PUBLICO || "").replace(/\/$/, "");
if (!URL_SB || !CHAVE) throw new Error("Faltam NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY no .env.local");
if (EXECUTAR && !PUBLICO) throw new Error("Defina R2_PUBLICO (domínio público do bucket R2) para executar.");

// Lado máximo (px) por bucket: 2× o maior tamanho em que a imagem aparece no site.
const LADO = { "item-midia": 512, "avatares-perfil": 256, "retratos": 512, "boss-midia": 512, "mural-imagens": 1280 };
const sharp = (await import("sharp")).default;
const cab = { apikey: CHAVE, Authorization: `Bearer ${CHAVE}` };

async function listar(bucket, prefixo = "") {
  const r = await fetch(`${URL_SB}/storage/v1/object/list/${bucket}`, {
    method: "POST", headers: { ...cab, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: prefixo, limit: 1000 }),
  });
  if (!r.ok) return [];
  const saida = [];
  for (const o of await r.json()) {
    const caminho = prefixo ? `${prefixo}/${o.name}` : o.name;
    if (o.id === null) saida.push(...(await listar(bucket, caminho)));  // pasta
    else saida.push(caminho);
  }
  return saida;
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
let antes = 0, depois = 0, n = 0;
const trocar = [], desfazer = [];
for (const bucket of Object.keys(LADO)) {
  for (const caminho of await listar(bucket)) {
    const original = `${URL_SB}/storage/v1/object/public/${bucket}/${caminho.split("/").map(encodeURIComponent).join("/")}`;
    const r = await fetch(original);
    if (!r.ok) { console.log(`! ${bucket}/${caminho}: ${r.status}`); continue; }
    const bruto = Buffer.from(await r.arrayBuffer());
    const webp = await sharp(bruto, { animated: true })
      .resize(LADO[bucket], LADO[bucket], { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80, effort: 6 }).toBuffer();
    antes += bruto.length; depois += webp.length; n++;
    console.log(`${bucket}/${caminho}: ${kb(bruto.length)} → ${kb(webp.length)}`);
    if (!EXECUTAR) continue;
    const chaveR2 = `${bucket}/${caminho.replace(/\.[a-z0-9]+$/i, "")}.webp`;
    const tmp = `/tmp/sw3-r2-${n}.webp`;
    writeFileSync(tmp, webp);
    execFileSync("npx", ["wrangler", "r2", "object", "put", `${BUCKET_R2}/${chaveR2}`, "--file", tmp,
      "--content-type", "image/webp", "--cache-control", "public, max-age=31536000, immutable", "--remote"], { stdio: "inherit" });
    const nova = `${PUBLICO}/${chaveR2}`;
    const teste = await fetch(nova, { method: "HEAD" });
    if (!teste.ok) { console.log(`! não abriu pelo R2: ${nova} (${teste.status}) — URL não trocada`); continue; }
    const q = (s) => `'${s.replace(/'/g, "''")}'`;
    for (const [tabela, coluna] of [["itens", "imagem_url"], ["profiles", "avatar_url"], ["player_status", "fotodorgshinobi"], ["garganta_itens", "imagem_url"]]) {
      trocar.push(`update public.${tabela} set ${coluna} = ${q(nova)} where ${coluna} = ${q(original)};`);
      desfazer.push(`update public.${tabela} set ${coluna} = ${q(original)} where ${coluna} = ${q(nova)};`);
    }
  }
}
console.log(`\n${n} imagens: ${kb(antes)} → ${kb(depois)} (${antes ? Math.round((1 - depois / antes) * 100) : 0}% menor)`);
if (EXECUTAR) {
  writeFileSync("supabase/desfazer/r2-trocar-urls.sql", `begin;\n${trocar.join("\n")}\ncommit;\n`);
  writeFileSync("supabase/desfazer/r2-desfazer-urls.sql", `begin;\n${desfazer.join("\n")}\ncommit;\n`);
  console.log("Gerados supabase/desfazer/r2-trocar-urls.sql e r2-desfazer-urls.sql (o banco NÃO foi alterado).");
}
