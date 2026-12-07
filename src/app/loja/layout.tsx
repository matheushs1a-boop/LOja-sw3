import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Loja",
  description: "Armas, pergaminhos, jutsus e equipamentos do Shinobi World 3, comprados com S Ryō e S Token.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
