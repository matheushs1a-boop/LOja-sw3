import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ajustes",
  description: "Tema, cores e preferências da Loja SW3.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
