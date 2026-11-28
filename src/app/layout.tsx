import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { Shippori_Mincho, Zen_Kaku_Gothic_New } from "next/font/google";
import { AppProvider } from "@/context/AppContext";
import { AppShell } from "@/components/AppShell";
import { carregarDadosIniciais } from "@/lib/supabase/bootstrap";
import { SCRIPT_TEMA_PRE_PINTURA, TEMA_PADRAO } from "@/lib/tema";
import { gerarPaleta } from "@/lib/tema/paleta";
import "./globals.css";

const shipporiMincho = Shippori_Mincho({
  subsets: ["latin"],
  weight: ["600", "800"],
  variable: "--font-display",
  display: "swap",
});

const zenKaku = Zen_Kaku_Gothic_New({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-ui",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Loja SW3 — Shinobi World 3",
  description:
    "Mercado noturno oficial do RPG Shinobi World 3. Armas, pergaminhos, jutsus e equipamentos adquiridos com Ryō.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#09090D",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialData = await carregarDadosIniciais();
  const temaInicial = initialData?.temaInicial ?? TEMA_PADRAO;
  const modoSsr = temaInicial.mode === "claro" ? "claro" : "escuro";
  const paleta = gerarPaleta(temaInicial.cor, modoSsr);

  const htmlStyle = {
    "--acc": paleta["--acc"],
    "--acc-2": paleta["--acc-2"],
    "--acc-l": paleta["--acc-l"],
    "--acc-t": paleta["--acc-t"],
    "--acc-b": paleta["--acc-b"],
    "--on-acc": paleta["--on-acc"],
    "--accent": paleta["--accent"],
    "--accent-2": paleta["--accent-2"],
    "--accent-rgb": paleta["--accent-rgb"],
  } as CSSProperties;

  return (
    <html
      lang="pt-BR"
      data-mode={temaInicial.mode}
      style={htmlStyle}
      suppressHydrationWarning
      className={`${shipporiMincho.variable} ${zenKaku.variable}`}
    >
      <head>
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
