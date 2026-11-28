import type { Metadata, Viewport } from "next";
import { Shippori_Mincho, Zen_Kaku_Gothic_New } from "next/font/google";
import { AppProvider } from "@/context/AppContext";
import { AppShell } from "@/components/AppShell";
import { SCRIPT_TEMA_PRE_PINTURA } from "@/lib/tema";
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      data-mode="escuro"
      data-accent="vermelho"
      suppressHydrationWarning
      className={`${shipporiMincho.variable} ${zenKaku.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA_PRE_PINTURA }}
        />
      </head>
      <body>
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
