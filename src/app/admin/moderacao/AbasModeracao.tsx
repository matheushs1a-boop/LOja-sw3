"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CATEGORIAS_MODERACAO } from "./categorias";

export function AbasModeracao() {
  const pathname = usePathname();
  return (
    <nav className="mod-cats" aria-label="Categorias da Moderação">
      {CATEGORIAS_MODERACAO.map((c) => {
        const ativo = pathname === c.href || pathname.startsWith(`${c.href}/`);
        return (
          <Link key={c.href} href={c.href} className="mod-cat" aria-current={ativo ? "page" : undefined} title={c.descricao}>
            {c.label}
          </Link>
        );
      })}
    </nav>
  );
}
