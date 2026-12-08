import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import {
  Bangers,
  Zen_Kaku_Gothic_New,
} from "next/font/google";
import localFont from "next/font/local";
import { AppProvider } from "@/context/AppContext";
import { AppShell } from "@/components/AppShell";
import {
  carregarDadosIniciais,
  lerTemaCookieServer,
} from "@/lib/supabase/bootstrap";
import { SCRIPT_TEMA_PRE_PINTURA, TEMA_PADRAO } from "@/lib/tema";
import { gerarPaleta } from "@/lib/tema/paleta";
import "./globals.css";
import "./paridade-prototipo.css";

const ninjaNaruto = localFont({
  src: "../../public/fontes/njnaruto.woff2",
  variable: "--font-naruto",
  display: "swap",
});

const zenKaku = Zen_Kaku_Gothic_New({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-ui",
  display: "swap",
  // Fonte japonesa: o Google divide em ~180 pedaços. Sem preload, o navegador
  // baixa só os pedaços com os caracteres usados na página (com preload: true o
  // Next pré-carrega os 73 pedaços, mesmo com subsets: ["latin"]).
  preload: false,
});

const bangers = Bangers({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-bangers",
  display: "swap",
  // Fallback de título: Ninja Naruto já recebe preload acima da dobra.
  preload: false,
});

export const dynamic = "force-dynamic";

/** Base das URLs absolutas (og:image). Nunca derruba o build se a variável vier sem "https://". */
function urlBaseDoSite(): URL {
  const padrao = "https://loja-sw3.matheushs1a.workers.dev";
  const bruto = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_ORIGIN || padrao).trim();
  try {
    return new URL(/^https?:\/\//.test(bruto) ? bruto : `https://${bruto}`);
  } catch {
    return new URL(padrao);
  }
}

export const metadata: Metadata = {
  title: {
    default: "Loja SW3 — Shinobi World 3: Ninja Trinity",
    template: "%s · Loja SW3",
  },
  description:
    "Loja do RPG de ninjas no Discord — Shinobi World 3: Ninja Trinity. Armas, pergaminhos, jutsus, missões e equipamentos adquiridos com S Ryō.",
  // Prévia do link quando colado no Discord (embed): título, texto e arte 1200×630.
  metadataBase: urlBaseDoSite(),
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Loja SW3 · Shinobi World 3",
    title: "Loja SW3 — Shinobi World 3: Ninja Trinity",
    description:
      "Armas, pergaminhos, jutsus, missões e lootboxes do RPG de ninjas no Discord. Compre com S Ryō e S Token.",
    images: [{ url: "/arte/og-sw3.jpg", width: 1200, height: 630, alt: "Shinobi World 3: Ninja Trinity" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Loja SW3 — Shinobi World 3: Ninja Trinity",
    description: "Armas, pergaminhos, jutsus, missões e lootboxes do RPG de ninjas no Discord.",
    images: ["/arte/og-sw3.jpg"],
  },
  icons: {
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "Loja SW3", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F26954",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialData = await carregarDadosIniciais();
  const temaInicial =
    initialData?.temaInicial ?? (await lerTemaCookieServer()) ?? TEMA_PADRAO;
  const modoSsr = temaInicial.mode === "escuro" ? "escuro" : "claro";
  const paleta = gerarPaleta(temaInicial.cor, modoSsr, temaInicial.nivel);
  const semKana = temaInicial.kana === false;

  const htmlStyle = Object.fromEntries(
    Object.entries(paleta).filter(([k]) => k.startsWith("--")),
  ) as CSSProperties;

  return (
    <html
      lang="pt-BR"
      data-mode={modoSsr}
      data-adapt={temaInicial.nivel ?? "harmonica"}
      style={htmlStyle}
      suppressHydrationWarning
      className={`${ninjaNaruto.variable} ${zenKaku.variable} ${bangers.variable}${semKana ? " sem-kana" : ""}`}
    >
      <head>
        {/* Supabase: uma conexão CORS (fetch/realtime) e outra sem CORS (imagens dos itens). */}
        {process.env.NEXT_PUBLIC_SUPABASE_URL ? (
          <>
            <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="" />
            <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />
          </>
        ) : null}
        {/* Avatares do Discord são <img> (sem CORS): o preconnect não pode ter crossOrigin. */}
        <link rel="preconnect" href="https://cdn.discordapp.com" />
        <link rel="dns-prefetch" href="https://cdn.discordapp.com" />
        <script
          dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA_PRE_PINTURA }}
        />
      </head>
      <body>
        <AppProvider initialData={initialData}>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
