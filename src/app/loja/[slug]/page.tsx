import type { Metadata } from "next";
import { itemVisivelNaLoja } from "@/lib/format";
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
  return {
    title: { absolute: `${item.nome} · Loja SW3` },
    ...(descricao ? { description: descricao } : {}),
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

  return <LojaItemCliente slug={slug} estiloId={estiloId ?? null} />;
}
