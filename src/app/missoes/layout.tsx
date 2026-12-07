import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Missões",
  description: "Missões diárias, intermediárias e avançadas com recompensas em S Ryō, S Token e XP.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
