"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Sons } from "@/lib/sons";
import { CATEGORIAS_MODERACAO } from "./categorias";

export function AbasModeracao() {
  const pathname = usePathname();
  // Primeira entrada na Moderação nesta sessão: fumaça (toca depois do 1º toque, se ainda não houve).
  useEffect(() => {
    try {
      if (sessionStorage.getItem("sw3:som-moderacao")) return;
      sessionStorage.setItem("sw3:som-moderacao", "1");
    } catch {
      return;
    }
    Sons.tocar("ninja_fumaca_grande", { volume: 0.8 });
  }, []);
  return (
    <nav className="mod-cats" aria-label="Categorias da Moderação">
      {CATEGORIAS_MODERACAO.map((c) => {
        const ativo = pathname === c.href || pathname.startsWith(`${c.href}/`);
        return (
          <Link key={c.href} href={c.href} className="mod-cat" data-som-aba="" aria-current={ativo ? "page" : undefined} title={c.descricao}>
            {c.label}
          </Link>
        );
      })}
    </nav>
  );
}
