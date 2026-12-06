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
  notasPendentes: number;
  temMissaoAtiva?: boolean;
  avatarUrl?: string | null;
  inicialAvatar?: string;
  nomeAvatar?: string;
  dentroDaGarganta?: boolean;
  onAbaBloqueada?: (rotulo: string) => void;
}

interface NavLinkItem {
  href: string;
  key: "loja" | "missoes" | "eventos" | "mural" | "perfil" | "admin";
  label: string;
  icon: IconeUiId;
  /** Só no menu do topo (a barra de baixo do celular já tem 6 itens). */
  soDesktop?: boolean;
  soMobile?: boolean;
}

const NAV_ITEMS: NavLinkItem[] = [
  { href: "/loja", key: "loja", label: "Loja", icon: "i-loja" },
  { href: "/eventos", key: "eventos", label: "Eventos", icon: "i-eventos" },
  { href: "/mural", key: "mural", label: "Mural", icon: "i-mural" },
  { href: "/perfil", key: "perfil", label: "Meu ninja", icon: "i-perfil" },
  // Staff: no topo é o botão "Modo Staff" (como no HTML); a aba fica só na barra do celular.
  { href: "/admin", key: "admin", label: "Staff", icon: "i-admin", soMobile: true },
];

export function Header({
  saldo,
  saldoStoken = 0,
  isAdmin,
  autenticado = true,
  notasPendentes,
  temMissaoAtiva = false,
  avatarUrl = null,
  inicialAvatar = "K",
  nomeAvatar = "Visitante",
  dentroDaGarganta = false,
  onAbaBloqueada,
}: HeaderProps) {
  const pathname = usePathname();
  const itensVisiveis = NAV_ITEMS.filter(
    (item) => item.key !== "admin" || isAdmin,
  );

  const estaAtivo = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const bloqueadoNaGarganta = (key: string) =>
    dentroDaGarganta && key !== "loja" && !(key === "admin" && isAdmin);

  const tentarIrBloqueado = (e: React.MouseEvent, rotulo: string) => {
    e.preventDefault();
    onAbaBloqueada?.(rotulo);
  };

  const botaoAjustes = (
    <Link
      href="/ajustes"
      className={`icon-btn${dentroDaGarganta ? " gg-nav-bloq" : ""}`}
      aria-label="Ajustes de aparência"
      aria-disabled={dentroDaGarganta || undefined}
      aria-current={estaAtivo("/ajustes") ? "page" : undefined}
      title={dentroDaGarganta ? "Bloqueado pela Garganta" : "Ajustes"}
      onClick={dentroDaGarganta ? (e) => tentarIrBloqueado(e, "Ajustes") : undefined}
    >
      <SwIcon name="i-ajustes" />
    </Link>
  );

  return (
    <>
      <header className="top">
        <div className="top-in">
          <Link
            href="/loja"
            className="brand"
            aria-label="Loja SW3, voltar para a loja"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/arte/logo-sw3.webp"
              alt="Shinobi World 3: Ninja Trinity"
              className="brand-logo"
              width={130}
              height={92}
            />
            <span className="brand-t">
              <NarutoText>Loja</NarutoText>
              <span className="brand-sub">Shinobi World 3</span>
            </span>
          </Link>

          <nav className="dnav" aria-label="Seções">
            {itensVisiveis.filter((i) => !i.soMobile).map((item) => {
              const bloq = bloqueadoNaGarganta(item.key);
              if (bloq) {
                return (
                  <button
                    key={item.key}
                    type="button"
                    className="gg-nav-bloq"
                    aria-disabled="true"
                    title={`${item.label} bloqueado pela Garganta`}
                    onClick={(e) => tentarIrBloqueado(e, item.label)}
                  >
                    <span className="gg-lock-ic" aria-hidden="true">✕</span>
                    <span>{item.label}</span>
                  </button>
                );
              }
              return (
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
                  {item.key === "loja" && temMissaoAtiva ? (
                    <span
                      className="nav-badge nav-badge-on"
                      aria-label="Missão em andamento"
                    >
                      !
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="top-r">
            {isAdmin ? (
              <Link
                href="/admin"
                className="proto"
                aria-current={estaAtivo("/admin") ? "page" : undefined}
                title="Painel da staff"
              >
                <SwIcon name="i-admin" />
                <span className="proto-lbl">Modo Staff</span>
                {notasPendentes > 0 ? (
                  <span className="nav-badge" aria-label={`${notasPendentes} pendências da staff`}>
                    {notasPendentes}
                  </span>
                ) : null}
              </Link>
            ) : null}

            {autenticado ? (
              <>
                <Link
                  href="/perfil"
                  className="purse"
                  aria-label={`Seu saldo: ${formatarRyo(saldo)} S Ryō`}
                  onClick={dentroDaGarganta ? (e) => tentarIrBloqueado(e, "Meu ninja") : undefined}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/arte/s-ryo.webp"
                    alt=""
                    aria-hidden="true"
                    className="sryo-ic"
                    width={22}
                    height={22}
                  />
                  <span>{formatarRyo(saldo)}</span>
                  <span className="ryo-u">S Ryō</span>
                </Link>

                <Link
                  href="/perfil"
                  className="purse purse-token"
                  aria-label={`Seu saldo: ${formatarRyo(saldoStoken)} S Token`}
                  onClick={dentroDaGarganta ? (e) => tentarIrBloqueado(e, "Meu ninja") : undefined}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/arte/s-token.webp"
                    alt=""
                    aria-hidden="true"
                    className="sryo-ic"
                    width={22}
                    height={22}
                  />
                  <span>{formatarRyo(saldoStoken)}</span>
                  <span className="ryo-u">S Token</span>
                </Link>

                {botaoAjustes}

                <Link
                  href="/perfil"
                  className={`av${dentroDaGarganta ? " gg-nav-bloq" : ""}`}
                  aria-label={`Perfil de ${nomeAvatar}`}
                  onClick={dentroDaGarganta ? (e) => tentarIrBloqueado(e, "Meu ninja") : undefined}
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
              <>
                {botaoAjustes}
                <a href="/auth/login" className="btn sm">
                  <NarutoText>Entrar</NarutoText>
                </a>
              </>
            )}
          </div>
        </div>
      </header>

      <nav
        className="tabbar"
        aria-label="Navegação principal"
        style={{ gridTemplateColumns: `repeat(${itensVisiveis.filter((i) => !i.soDesktop).length}, 1fr)` }}
      >
        {itensVisiveis.filter((i) => !i.soDesktop).map((item) => {
          const bloq = bloqueadoNaGarganta(item.key);
          if (bloq) {
            return (
              <button
                key={item.key}
                type="button"
                className="gg-tab-bloq"
                aria-disabled="true"
                onClick={(e) => tentarIrBloqueado(e, item.label)}
              >
                <span className="gg-lock-ic" aria-hidden="true">✕</span>
                <span>{item.label}</span>
              </button>
            );
          }
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={estaAtivo(item.href) ? "page" : undefined}
            >
              <SwIcon name={item.icon} />
              <span>
                <NarutoText>{item.label}</NarutoText>
              </span>
              {item.key === "admin" && notasPendentes > 0 ? (
                <span
                  className="dot"
                  aria-label={`${notasPendentes} pendências da staff`}
                >
                  {notasPendentes}
                </span>
              ) : null}
              {item.key === "loja" && temMissaoAtiva ? (
                <span className="dot dot-on" aria-label="Missão em andamento">
                  !
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
