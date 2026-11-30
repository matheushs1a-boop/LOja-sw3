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
  params: { slug: string };
}) {
  let chave = params.slug;
  try {
    chave = decodeURIComponent(params.slug);
  } catch {
    chave = params.slug;
  }
  const dados = await carregarDadosIniciais();
  const item = dados?.itens.find(
    (i) => itemVisivelNaLoja(i) &&
      (i.slug === chave || i.estiloId === chave || String(i.id) === chave),
  );
  const estilo = porId.get(item?.estiloId ?? (dados ? "" : chave)) ?? null;

  return <LojaItemCliente slug={params.slug} estilo={estilo} />;
}
