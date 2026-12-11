import type { Metadata } from "next";
import { itemVisivelNaLoja } from "@/lib/format";
import { carregarDetalhesItem } from "@/lib/supabase/catalogo";
import { getSupabaseSession } from "@/lib/supabase/server";
import { carregarDadosIniciais } from "@/lib/supabase/bootstrap";
import { LojaItemCliente } from "./LojaItemCliente";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  let chave = slug;
  try {
    chave = decodeURIComponent(slug);
  } catch {
    chave = slug;
  }
  // carregarDadosIniciais usa cache(): a página reaproveita a mesma leitura.
  const dados = await carregarDadosIniciais();
  const item = dados?.itens.find(
    (i) => itemVisivelNaLoja(i) && (i.slug === chave || i.estiloId === chave || String(i.id) === chave),
  );
  // "absolute": o layout de /loja não repassa o modelo "%s · Loja SW3" do layout raiz.
  if (!item) return { title: { absolute: "Item da loja · Loja SW3" } };
  const descricao = (item.descricaoCatalogo || item.descricao || "").replace(/\s+/g, " ").trim().slice(0, 160);
  const imagem = item.imagemUrl && /^https?:\/\//.test(item.imagemUrl) ? item.imagemUrl : null;
  const tituloOg = `${item.nome} · Loja SW3`;
  return {
    title: { absolute: tituloOg },
    ...(descricao ? { description: descricao } : {}),
    // Prévia no Discord: nome e descrição do item; arte do item quando houver.
    openGraph: {
      type: "website",
      locale: "pt_BR",
      siteName: "Loja SW3 · Shinobi World 3",
      title: tituloOg,
      ...(descricao ? { description: descricao } : {}),
      url: `/loja/${item.slug}`,
      images: imagem ? [{ url: imagem, alt: item.nome }] : [{ url: "/arte/og-sw3.jpg", width: 1200, height: 630 }],
    },
    twitter: { card: imagem ? "summary" : "summary_large_image", title: tituloOg },
  };
}

export default async function LojaItemDetalhePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let chave = slug;
  try {
    chave = decodeURIComponent(slug);
  } catch {
    chave = slug;
  }
  const dados = await carregarDadosIniciais();
  const isStaff =
    dados?.usuarioAtual?.cargo === "admin" ||
    dados?.usuarioAtual?.cargo === "dono" ||
    dados?.usuarioAtual?.cargo === "staff";
  const item = dados?.itens.find(
    (i) =>
      (isStaff || itemVisivelNaLoja(i)) &&
      (i.slug === chave || i.estiloId === chave || String(i.id) === chave),
  );
  // A ficha completa do estilo (golpes e GIFs) fica em /public/estilos/<id>.json,
  // fora do Worker, e é carregada pelo navegador (salvo quando a staff já assumiu a gestão no banco).
  const estiloId = item?.tecnicasGerenciadas ? null : (item?.estiloId ?? (dados ? null : chave));
  // Notas e técnicas do banco são carregadas sob demanda só para o item aberto (fora do bootstrap global).

  const detalhes = item
    ? await getSupabaseSession().then(({ supabase }) => carregarDetalhesItem(supabase, item.id, item.estiloId))
    : null;
  return <LojaItemCliente slug={slug} estiloId={estiloId ?? null} detalhes={detalhes} />;
}
