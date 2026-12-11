import { readFileSync } from "node:fs";

// GIFs das técnicas na página de cada item: só os sites de imagem usados pelos estilos (gerado por scripts/golpes/publicar.mjs).
let hostsGolpes = [];
try {
  hostsGolpes = JSON.parse(readFileSync(new URL("./src/data/golpes/hosts.json", import.meta.url), "utf8"));
} catch {
  hostsGolpes = [];
}
const imgGolpes = hostsGolpes.map((h) => `https://${h}`).join(" ");

/** @type {import('next').NextConfig} */
const cspDirectives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https: ${imgGolpes}`.trim(),
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  // O Worker e o navegador já têm fetch: o polyfill do Supabase vira o fetch nativo
  // (ver src/lib/shims/node-fetch-nativo.mjs).
  turbopack: {
    resolveAlias: {
      "@supabase/node-fetch": "./src/lib/shims/node-fetch-nativo.mjs",
    },
  },
  experimental: {
    useTypeScriptCli: false,
    // Página já vista volta na hora por 30 s (o AppContext relê ela em segundo plano).
    // Manter igual a CACHE_PAGINA_MS em src/lib/sincronizacao.ts.
    staleTimes: { dynamic: 30 },
    serverActions: {
      // 1 MB acima do limite de arquivo (8 MB) para a sobra do multipart: assim o
      // arquivo grande demais recebe a mensagem amigável em vez de erro genérico.
      bodySizeLimit: "9mb",
    },
  },
  // Métricas de fontes (4 MB) usadas só pela otimização de fontes do Pages
  // Router; o site usa o App Router com next/font, que resolve isso no build.
  outputFileTracingExcludes: {
    "*": ["node_modules/next/dist/server/capsize-font-metrics.json"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "cdn.discordapp.com" },
      { protocol: "https", hostname: "media.discordapp.net" },
      { protocol: "https", hostname: "**.supabase.co" },
    ],
  },
  // "/" vai direto para a loja na resposta HTTP (307), sem montar a página
  // duas vezes como acontecia com o redirect() dentro do componente.
  async redirects() {
    return [{ source: "/", destination: "/loja", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: cspDirectives },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
