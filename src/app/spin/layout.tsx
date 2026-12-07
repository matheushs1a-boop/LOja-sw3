import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Spin de Clãs",
  description: "Abra o Tubo de Células e descubra o clã do seu ninja.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
