import type { MetadataRoute } from "next";
import { createPublicSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { comTimeout, lerOuCarregarCachePublico } from "@/lib/supabase/cache-publico";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://loja-sw3.matheushs1a.workers.dev";
  const agora = new Date();

  const rotasFixas: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/loja`, lastModified: agora, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}/eventos`, lastModified: agora, changeFrequency: "daily", priority: 0.8 },
    { url: `${baseUrl}/ajuda`, lastModified: agora, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}/privacidade`, lastModified: agora, changeFrequency: "monthly", priority: 0.3 },
    { url: `${baseUrl}/termos`, lastModified: agora, changeFrequency: "monthly", priority: 0.3 },
  ];

  if (!isSupabaseConfigured()) return rotasFixas;

  try {
    const { dados } = await lerOuCarregarCachePublico<{ slug: string; updated_at?: string | null }[]>(
      "sitemap",
      async () => {
        const supabase = createPublicSupabase();
        const { valor, esgotado } = await comTimeout(
          supabase
            .from("itens")
            .select("slug, updated_at")
            .eq("ativo", true)
            .order("id", { ascending: true })
            .limit(300),
          4000,
          null,
        );
        return { ok: !esgotado && Boolean(valor) && !valor?.error, dados: valor?.data ?? [] };
      },
      { ttlMemoriaMs: 300_000, ttlEdgeSeg: 3600 },
    );

    const rotasItens: MetadataRoute.Sitemap = (dados ?? []).map((item) => ({
      url: `${baseUrl}/loja/${item.slug}`,
      lastModified: item.updated_at ? new Date(String(item.updated_at)) : agora,
      changeFrequency: "weekly",
      priority: 0.7,
    }));

    return [...rotasFixas, ...rotasItens];
  } catch {
    return rotasFixas;
  }
}
