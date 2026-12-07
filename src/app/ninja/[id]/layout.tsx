import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ficha ninja",
  description: "Ficha pública de um ninja do Shinobi World 3.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
