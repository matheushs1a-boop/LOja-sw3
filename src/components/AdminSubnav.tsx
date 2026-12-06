"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NarutoText } from "@/components/NarutoText";

export interface AdminSubnavProps {
  combatesAtivos?: number;
  gargantaAtiva?: boolean;
}

const LINKS_ADMIN = [
  { href: "/admin/combate", label: "Combate" },
  { href: "/admin/cargos", label: "Cargos" },
  { href: "/admin/garganta", label: "Garganta" },
  { href: "/admin/auditoria", label: "Auditoria" },
] as const;

export function AdminSubnav({ combatesAtivos = 0, gargantaAtiva = false }: AdminSubnavProps) {
  const pathname = usePathname();

  return (
    <div className="stf-abas-wrap">
      <nav className="tabs" aria-label="Seções da área da staff">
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
                <span className="stf-aovivo gg-vivo stf-aovivo-garganta" aria-hidden="true" title="Garganta aberta" />
              ) : null}
              <NarutoText>{link.label}</NarutoText>
              {link.href === "/admin/combate" && combatesAtivos > 0 ? (
                <span className="stf-contador" aria-label={`${combatesAtivos} combates ativos`}>
                  {combatesAtivos}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
