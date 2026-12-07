import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Mural",
  description: "Anúncios de venda, troca e procura entre os ninjas do Shinobi World 3.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
