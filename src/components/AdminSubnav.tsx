"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NarutoText } from "@/components/NarutoText";

export interface AdminSubnavProps {
  notasPendentes?: number;
  relatosPendentes?: number;
}

const LINKS_ADMIN = [
  { href: "/admin", label: "Visão geral", exato: true },
  { href: "/admin/missoes", label: "Missões", exato: false },
  { href: "/admin/jogadores", label: "Jogadores e notas", exato: false },
  { href: "/admin/itens", label: "Itens", exato: false },
  { href: "/admin/auditoria", label: "Auditoria", exato: false },
];

export function AdminSubnav({
  notasPendentes = 0,
  relatosPendentes = 0,
}: AdminSubnavProps) {
  const pathname = usePathname();

  return (
    <nav className="tabs" aria-label="Seções do painel Staff">
      {LINKS_ADMIN.map((link) => {
        const ativo = link.exato
          ? pathname === link.href
          : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={ativo ? "page" : undefined}
          >
            <NarutoText>{link.label}</NarutoText>
            {link.href === "/admin/jogadores" && notasPendentes > 0 ? (
              <span
                className="badge"
                style={{ marginLeft: 8 }}
                aria-label={`${notasPendentes} notas pendentes`}
              >
                {notasPendentes}
              </span>
            ) : null}
            {link.href === "/admin/missoes" && relatosPendentes > 0 ? (
              <span
                className="badge"
                style={{ marginLeft: 8 }}
                aria-label={`${relatosPendentes} relatos aguardando avaliação`}
              >
                {relatosPendentes}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
