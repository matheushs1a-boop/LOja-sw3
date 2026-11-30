import type { MetadataRoute } from "next";
import { carregarDadosIniciais } from "@/lib/supabase/bootstrap";
import { itemVisivelNaLoja } from "@/lib/format";
import { MOCK_ITENS } from "@/lib/mock";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://l-joga.vercel.app";
  const agora = new Date();

  const rotasFixas: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/loja`, lastModified: agora, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}/eventos`, lastModified: agora, changeFrequency: "daily", priority: 0.8 },
    { url: `${baseUrl}/ajuda`, lastModified: agora, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}/privacidade`, lastModified: agora, changeFrequency: "monthly", priority: 0.3 },
    { url: `${baseUrl}/termos`, lastModified: agora, changeFrequency: "monthly", priority: 0.3 },
  ];

  const dados = await carregarDadosIniciais();
  const itens = (dados?.itens ?? MOCK_ITENS).filter(itemVisivelNaLoja);
  const rotasItens: MetadataRoute.Sitemap = itens.map((item) => ({
    url: `${baseUrl}/loja/${item.slug}`,
    lastModified: agora,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  return [...rotasFixas, ...rotasItens];
}
