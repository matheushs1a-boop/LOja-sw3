"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { formatarRyo } from "@/lib/format";
import type { IconeUiId } from "@/types";

export interface HeaderProps {
  saldo: number;
  saldoStoken?: number;
  isAdmin: boolean;
  autenticado?: boolean;
  modoSupabase?: boolean;
  notasPendentes: number;
  temMissaoAtiva?: boolean;
  avatarUrl?: string | null;
  inicialAvatar?: string;
  nomeAvatar?: string;
  onAlternarCargo?: () => void;
}

interface NavLinkItem {
  href: string;
  key: "loja" | "missoes" | "golpes" | "eventos" | "mural" | "perfil" | "admin";
  label: string;
  icon: IconeUiId;
  /** Só no menu do topo (a barra de baixo do celular já tem 6 itens). */
  soDesktop?: boolean;
}

const NAV_ITEMS: NavLinkItem[] = [
  { href: "/loja", key: "loja", label: "Loja", icon: "i-loja" },
  { href: "/missoes", key: "missoes", label: "Missões", icon: "i-missoes" },
  { href: "/golpes", key: "golpes", label: "Golpes", icon: "i-search", soDesktop: true },
  { href: "/eventos", key: "eventos", label: "Eventos", icon: "i-eventos" },
  { href: "/mural", key: "mural", label: "Mural", icon: "i-mural" },
  { href: "/perfil", key: "perfil", label: "Meu ninja", icon: "i-perfil" },
  { href: "/admin", key: "admin", label: "Staff", icon: "i-admin" },
];

export function Header({
  saldo,
  saldoStoken = 0,
  isAdmin,
  autenticado = true,
  modoSupabase = false,
  notasPendentes,
  temMissaoAtiva = false,
  avatarUrl = null,
  inicialAvatar = "K",
  nomeAvatar = "Kaito Hayabusa",
  onAlternarCargo,
}: HeaderProps) {
  const pathname = usePathname();
  const itensVisiveis = NAV_ITEMS.filter(
    (item) => item.key !== "admin" || isAdmin,
  );

  const estaAtivo = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`) || (href === "/golpes" && pathname.startsWith("/wiki/"));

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

          <nav className="dnav" aria-label="Navegação superior">
            {itensVisiveis.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={estaAtivo(item.href) ? "page" : undefined}
              >
                <NarutoText>{item.label}</NarutoText>
                {item.key === "admin" && notasPendentes > 0 ? (
                  <span
                    className="nav-badge"
                    aria-label={`${notasPendentes} pendências da staff`}
                  >
                    {notasPendentes}
                  </span>
                ) : null}
                {item.key === "missoes" && temMissaoAtiva ? (
                  <span
                    className="nav-badge nav-badge-on"
                    aria-label="Missão em andamento"
                  >
                    !
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>

          <div className="top-r">
            {!modoSupabase && onAlternarCargo ? (
              <button
                type="button"
                className="proto"
                onClick={onAlternarCargo}
                title="Alternância de visualização local (com Supabase o cargo vem do servidor)"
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
                  aria-label={`Seu saldo: ${formatarRyo(saldo)} S Ryō`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/arte/s-ryo.webp"
                    alt=""
                    aria-hidden="true"
                    className="sryo-ic"
                    width={20}
                    height={20}
                  />
                  <span>{formatarRyo(saldo)}</span>
                  <span className="ryo-u">S Ryō</span>
                </Link>

                <Link
                  href="/perfil"
                  className="purse purse-token"
                  aria-label={`Seu saldo: ${formatarRyo(saldoStoken)} S Token`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/arte/s-token.webp"
                    alt=""
                    aria-hidden="true"
                    className="sryo-ic"
                    width={20}
                    height={20}
                  />
                  <span>{formatarRyo(saldoStoken)}</span>
                  <span className="ryo-u">S Token</span>
                </Link>

                <Link
                  href="/perfil"
                  className="av"
                  aria-label={`Perfil de ${nomeAvatar}`}
                >
                  {avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarUrl}
                      alt=""
                      className="av-img"
                      width={44}
                      height={44}
                    />
                  ) : (
                    inicialAvatar
                  )}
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
        aria-label="Barra de navegação inferior"
        style={{ gridTemplateColumns: `repeat(${itensVisiveis.filter((i) => !i.soDesktop).length}, 1fr)` }}
      >
        {itensVisiveis.filter((i) => !i.soDesktop).map((item) => (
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
                aria-label={`${notasPendentes} pendências da staff`}
              >
                {notasPendentes}
              </span>
            ) : null}
            {item.key === "missoes" && temMissaoAtiva ? (
              <span className="dot dot-on" aria-label="Missão em andamento">
                !
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
    </>
  );
}
