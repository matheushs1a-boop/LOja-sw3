import type { MetadataRoute } from "next";
import { MOCK_ITENS } from "@/lib/mock";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://sw3.vercel.app";
  const agora = new Date();

  const rotasFixas: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/loja`, lastModified: agora, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}/eventos`, lastModified: agora, changeFrequency: "daily", priority: 0.8 },
    { url: `${baseUrl}/ajuda`, lastModified: agora, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}/privacidade`, lastModified: agora, changeFrequency: "monthly", priority: 0.3 },
    { url: `${baseUrl}/termos`, lastModified: agora, changeFrequency: "monthly", priority: 0.3 },
  ];

  const rotasItens: MetadataRoute.Sitemap = MOCK_ITENS.map((item) => ({
    url: `${baseUrl}/loja/${item.slug}`,
    lastModified: agora,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  return [...rotasFixas, ...rotasItens];
}
