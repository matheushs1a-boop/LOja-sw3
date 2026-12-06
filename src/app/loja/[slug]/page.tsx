import estilosJson from "@/data/golpes/estilos.json";
import { itemVisivelNaLoja } from "@/lib/format";
import { carregarDadosIniciais } from "@/lib/supabase/bootstrap";
import type { Estilo } from "@/lib/golpes";
import { LojaItemCliente } from "./LojaItemCliente";

const estilos = estilosJson as Estilo[];
const porId = new Map(estilos.map((e) => [e.id, e]));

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
  const estilo = porId.get(item?.estiloId ?? (dados ? "" : chave)) ?? null;

  return <LojaItemCliente slug={slug} estilo={estilo} />;
}
