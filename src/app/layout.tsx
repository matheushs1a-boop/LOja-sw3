import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { Zen_Kaku_Gothic_New } from "next/font/google";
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
import "../../public/garganta-entradas.css";

const ninjaNaruto = localFont({
  src: "../../public/fontes/njnaruto.ttf",
  variable: "--font-naruto",
  display: "swap",
});

const zenKaku = Zen_Kaku_Gothic_New({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-ui",
  display: "swap",
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "Loja SW3 — Shinobi World 3: Ninja Trinity",
    template: "%s · Loja SW3",
  },
  description:
    "Loja do RPG de ninjas no Discord — Shinobi World 3: Ninja Trinity. Armas, pergaminhos, jutsus, missões e equipamentos adquiridos com Ryō.",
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
  const paleta = gerarPaleta(temaInicial.cor, modoSsr);
  const semKana = temaInicial.kana === false;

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
      data-mode={modoSsr}
      style={htmlStyle}
      suppressHydrationWarning
      className={`${ninjaNaruto.variable} ${zenKaku.variable}${semKana ? " sem-kana" : ""}`}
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
