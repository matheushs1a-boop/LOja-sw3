import { readFile, writeFile } from "node:fs/promises";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

nextEnv.loadEnvConfig(process.cwd(), true);
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: key } = process.env;
if (!url || !key) throw new Error("Configure a URL e a chave pública do Supabase.");

const supabase = createClient(url, key);
const [catalogo, vitrine] = await Promise.all([
  supabase.from("itens")
    .select("id, leth_item_id, slug, nome, descricao, descricao_longa, raridade, imagem_url, icone, desconto_pct, evento_id, categorias(nome), eventos(ativo, desconto_pct, inicio, fim)")
    .eq("ativo", true)
    .order("id"),
  supabase.rpc("vitrine_iro"),
]);
if (catalogo.error || vitrine.error) throw new Error((catalogo.error ?? vitrine.error).message);

const estoque = new Map(vitrine.data.map((item) => [item.item_id, item]));
const normalizarNome = (nome) => nome.normalize("NFD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^a-z0-9]/g, "");
const conteudo = JSON.parse(await readFile(new URL("../src/data/golpes/itens-loja.json", import.meta.url), "utf8"));
const complementos = JSON.parse(await readFile(new URL("../src/data/golpes/complementos-iro.json", import.meta.url), "utf8"));
const conteudoPorId = new Map(conteudo.map((item) => [item.estiloId, item]));
const conteudoPorNome = new Map();
for (const item of conteudo) {
  conteudoPorNome.set(normalizarNome(item.nome), item);
  conteudoPorNome.set(normalizarNome(item.slug), item);
}
const itens = catalogo.data.map((item) => {
  const dados = estoque.get(item.id);
  const complemento = complementos[item.leth_item_id];
  const extra = conteudoPorId.get(complemento?.estiloId) ??
    conteudoPorNome.get(normalizarNome(item.nome)) ??
    conteudoPorNome.get(normalizarNome(item.slug.replace(/^\d+-/, "")));
  return {
    id: item.id,
    slug: item.slug,
    estiloId: extra?.estiloId ?? null,
    nome: item.nome,
    categoria: item.categorias?.nome ?? "Upgrades",
    raridade: item.raridade,
    descricao: item.descricao?.trim() || item.descricao_longa?.trim() || complemento?.descricao || extra?.descricao || "",
    imagemUrl: item.imagem_url?.trim() || complemento?.imagemUrl || extra?.imagemUrl || null,
    icone: item.icone,
    preco: Math.max(0, Number(dados?.valor) || 0),
    estoque: Math.max(0, Number(dados?.quantidade) || 0),
    ativo: Boolean(dados?.a_venda),
    descontoPct: item.desconto_pct,
    eventoId: item.evento_id,
    evento: item.eventos,
  };
});

const giros = JSON.parse(await readFile(new URL("../src/data/giros.json", import.meta.url), "utf8"));
await writeFile(new URL("../public/catalogo-iro.js", import.meta.url),
  `window.SW3_CATALOGO_IRO = ${JSON.stringify({ atualizadoEm: new Date().toISOString(), itens, giros }, null, 2)};\n`);
console.log(`${itens.length} itens sincronizados. ${itens.filter((item) => item.preco > 0).length} com preço positivo.`);
