import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Eventos",
  description: "Festivais, torneios e promoções oficiais do servidor Shinobi World 3.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
