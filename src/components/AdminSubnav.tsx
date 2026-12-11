"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NarutoText } from "@/components/NarutoText";

export interface AdminSubnavProps {
  combatesAtivos?: number;
  gargantaAtiva?: boolean;
  /** Notas da staff com status "pendente". */
  notasPendentes?: number;
  /** Missões entregues esperando avaliação. */
  missoesPendentes?: number;
}

// Todas as seções da staff ficam no menu (antes Notas, Missões, Jogadores e Itens
// só eram alcançáveis por links soltos, e as pendências do topo não tinham onde ser resolvidas).
const LINKS_ADMIN = [
  { href: "/admin/combate", label: "Combate" },
  { href: "/admin/notas", label: "Notas" },
  { href: "/admin/missoes", label: "Missões" },
  { href: "/admin/jogadores", label: "Jogadores" },
  { href: "/admin/moderacao", label: "Moderação" },
  { href: "/admin/itens", label: "Itens" },
  { href: "/admin/garganta", label: "Garganta" },
  { href: "/admin/cargos", label: "Cargos" },
  { href: "/admin/auditoria", label: "Auditoria" },
] as const;

export function AdminSubnav({
  combatesAtivos = 0,
  gargantaAtiva = false,
  notasPendentes = 0,
  missoesPendentes = 0,
}: AdminSubnavProps) {
  const pathname = usePathname();

  return (
    <div className="stf-abas-wrap">
      <nav className="tabs" aria-label="Seções da área da staff">
        {LINKS_ADMIN.map((link) => {
          const ativo =
            pathname === link.href ||
            pathname.startsWith(`${link.href}/`) ||
            (link.href === "/admin/combate" && pathname === "/admin") ||
            (link.href === "/admin/moderacao" && (pathname.startsWith("/admin/spin") || pathname.startsWith("/admin/cupons")));
          const combateAoVivo = link.href === "/admin/combate" && combatesAtivos > 0;
          const gargantaAberta = link.href === "/admin/garganta" && gargantaAtiva;
          return (
            <Link key={link.href} href={link.href} data-som-aba="" aria-current={ativo ? "page" : undefined}>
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
              {link.href === "/admin/notas" && notasPendentes > 0 ? (
                <span className="stf-contador" aria-label={`${notasPendentes} notas pendentes`}>
                  {notasPendentes}
                </span>
              ) : null}
              {link.href === "/admin/missoes" && missoesPendentes > 0 ? (
                <span className="stf-contador" aria-label={`${missoesPendentes} missões para avaliar`}>
                  {missoesPendentes}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
