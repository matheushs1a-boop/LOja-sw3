import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://loja-sw3.matheushs1a.workers.dev";
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/loja", "/loja/", "/eventos", "/ajuda", "/privacidade", "/termos"],
      disallow: ["/admin", "/perfil", "/missoes", "/ninja", "/ajustes", "/api/", "/auth/"],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
