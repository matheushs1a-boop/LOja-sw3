import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Combate",
  description: "Acompanhe o combate em andamento: turnos, HP, Chakra e Escudo.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
