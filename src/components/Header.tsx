"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { formatarRyo } from "@/lib/format";
import type { IconeUiId } from "@/types";

export interface HeaderProps {
  saldo: number;
  isAdmin: boolean;
  autenticado?: boolean;
  modoSupabase?: boolean;
  notasPendentes: number;
  inicialAvatar?: string;
  nomeAvatar?: string;
  onAlternarCargo?: () => void;
}

interface NavLinkItem {
  href: string;
  key: "loja" | "eventos" | "mural" | "perfil" | "admin";
  label: string;
  icon: IconeUiId;
}

const NAV_ITEMS: NavLinkItem[] = [
  { href: "/loja", key: "loja", label: "Loja", icon: "i-loja" },
  { href: "/eventos", key: "eventos", label: "Eventos", icon: "i-eventos" },
  { href: "/mural", key: "mural", label: "Mural", icon: "i-mural" },
  { href: "/perfil", key: "perfil", label: "Meu ninja", icon: "i-perfil" },
  { href: "/admin", key: "admin", label: "Staff", icon: "i-admin" },
];

export function Header({
  saldo,
  isAdmin,
  autenticado = true,
  modoSupabase = false,
  notasPendentes,
  inicialAvatar = "K",
  nomeAvatar = "Kaito Hayabusa",
  onAlternarCargo,
}: HeaderProps) {
  const pathname = usePathname();
  const itensVisiveis = NAV_ITEMS.filter(
    (item) => item.key !== "admin" || isAdmin,
  );

  const estaAtivo = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <header className="top">
        <div className="top-in">
          <Link href="/loja" className="brand">
            <span className="logo-sw3" aria-hidden="true">
              SW3
            </span>
            <span className="brand-t">
              <NarutoText>Loja</NarutoText>
              <span className="brand-sub">Shinobi World 3 · Ninja Trinity</span>
            </span>
          </Link>

          <nav className="dnav" aria-label="Seções">
            {itensVisiveis.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={estaAtivo(item.href) ? "page" : undefined}
              >
                <NarutoText>{item.label}</NarutoText>
              </Link>
            ))}
          </nav>

          <div className="top-r">
            {!modoSupabase && onAlternarCargo ? (
              <button
                type="button"
                className="proto"
                onClick={onAlternarCargo}
                title="Alternância de visualização do protótipo (com Supabase o cargo vem do servidor)"
              >
                <SwIcon name="i-eye" />
                <span>
                  {isAdmin ? "Vendo como staff" : "Vendo como jogador"}
                </span>
              </button>
            ) : null}

            <Link
              href="/ajustes"
              className="icon-btn"
              aria-label="Ajustes de aparência"
              aria-current={estaAtivo("/ajustes") ? "page" : undefined}
              title="Ajustes"
            >
              <SwIcon name="i-ajustes" />
            </Link>

            {autenticado ? (
              <>
                <Link
                  href="/perfil"
                  className="purse"
                  aria-label="Seu saldo de Ryō"
                >
                  <span className="ryo-g" aria-hidden="true">
                    両
                  </span>
                  <span>{formatarRyo(saldo)}</span>
                  <span className="ryo-u">Ryō</span>
                </Link>

                <Link
                  href="/perfil"
                  className="av"
                  aria-label={`Perfil de ${nomeAvatar}`}
                >
                  {inicialAvatar}
                </Link>
              </>
            ) : (
              <a href="/auth/login" className="btn sm">
                <NarutoText>Entrar</NarutoText>
              </a>
            )}
          </div>
        </div>
      </header>

      <nav
        className="tabbar"
        aria-label="Navegação principal"
        style={{ gridTemplateColumns: `repeat(${itensVisiveis.length}, 1fr)` }}
      >
        {itensVisiveis.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={estaAtivo(item.href) ? "page" : undefined}
          >
            <SwIcon name={item.icon} />
            <NarutoText>{item.label}</NarutoText>
            {item.key === "admin" && notasPendentes > 0 ? (
              <span
                className="dot"
                aria-label={`${notasPendentes} notas pendentes`}
              >
                {notasPendentes}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
    </>
  );
}
