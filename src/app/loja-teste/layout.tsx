import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Loja SW3 · Ambiente de Teste",
  description: "Página isolada de teste da Loja SW3 (não indexada).",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function LojaTesteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
