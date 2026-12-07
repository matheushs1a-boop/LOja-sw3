import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Meu ninja",
  description: "Sua ficha shinobi, inventário e extrato de S Ryō.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
