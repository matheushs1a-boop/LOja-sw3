import { itemVisivelNaLoja } from "@/lib/format";
import { carregarDadosIniciais } from "@/lib/supabase/bootstrap";
import { LojaItemCliente } from "./LojaItemCliente";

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
  const item = dados?.itens.find(
    (i) => itemVisivelNaLoja(i) &&
      (i.slug === chave || i.estiloId === chave || String(i.id) === chave),
  );
  // A ficha completa do estilo (golpes e GIFs) fica em /public/estilos/<id>.json,
  // fora do Worker, e é carregada pelo navegador.
  const estiloId = item?.estiloId ?? (dados ? null : chave);

  return <LojaItemCliente slug={slug} estiloId={estiloId ?? null} />;
}
