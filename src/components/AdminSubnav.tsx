"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface AdminSubnavProps {
  combatesAtivos?: number;
  gargantaAtiva?: boolean;
}

const LINKS_ADMIN = [
  { href: "/admin/combate", label: "Combate" },
  { href: "/admin/garganta", label: "Garganta" },
  { href: "/admin/auditoria", label: "Auditoria" },
] as const;

export function AdminSubnav({ combatesAtivos = 0, gargantaAtiva = false }: AdminSubnavProps) {
  const pathname = usePathname();

  return (
    <nav className="stf-abas" aria-label="Seções da área da staff">
      {LINKS_ADMIN.map((link) => {
        const ativo =
          pathname === link.href ||
          pathname.startsWith(`${link.href}/`) ||
          (link.href === "/admin/combate" && pathname === "/admin");
        const combateAoVivo = link.href === "/admin/combate" && combatesAtivos > 0;
        const gargantaAberta = link.href === "/admin/garganta" && gargantaAtiva;
        return (
          <Link key={link.href} href={link.href} aria-current={ativo ? "page" : undefined}>
            {combateAoVivo ? (
              <span className="stf-aovivo" aria-hidden="true" title="Combate em andamento" />
            ) : null}
            {gargantaAberta ? (
              <span className="stf-aovivo stf-aovivo-garganta" aria-hidden="true" title="Garganta aberta" />
            ) : null}
            {link.label}
            {link.href === "/admin/combate" && combatesAtivos > 0 ? (
              <span className="stf-contador neutro" aria-label={`${combatesAtivos} combates ativos`}>
                {combatesAtivos}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
