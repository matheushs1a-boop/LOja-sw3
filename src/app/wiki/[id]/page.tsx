import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { WikiEstilo } from "@/components/golpes/WikiEstilo";
import estilosJson from "@/data/golpes/estilos.json";
import type { Estilo } from "@/lib/golpes";

const estilos = estilosJson as Estilo[];
const porId = new Map(estilos.map((e) => [e.id, e]));

export const dynamicParams = false;

export function generateStaticParams() {
  return estilos.map((e) => ({ id: e.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const e = porId.get(id);
  if (!e) return { title: "Estilo não encontrado" };
  return {
    title: `${e.nome} — Wiki de golpes`,
    description: `${e.golpes.length} golpes de ${e.nome} (${e.gatilhos.join(" / ") || "botão"}) com dano, gasto e efeitos.`,
  };
}

export default async function WikiPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const estilo = porId.get(id);
  if (!estilo) notFound();
  return (
    <section>
      <nav className="wk-trilha" aria-label="Você está em">
        <Link href="/golpes">Golpes</Link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{estilo.nome}</span>
      </nav>
      <WikiEstilo estilo={estilo} />
    </section>
  );
}
