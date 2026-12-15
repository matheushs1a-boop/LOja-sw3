"use client";

import { MoedaRyoBot } from "@/components/MoedaRyo";
import { memo, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { formatarRyo } from "@/lib/format";
import type { UsuarioDiscord } from "@/lib/discord/types";
import type { IconeUiId } from "@/types";

const DISCORD_AVATAR_PADRAO = "https://cdn.discordapp.com/embed/avatars/0.png";
const CHAVE_CONTAS_DISCORD = "sw3-contas-discord-v1";

interface ContaDiscordLembrada {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
}

export interface HeaderProps {
  saldo: number;
  saldoStoken?: number;
  /** Ryō do bot (outra moeda). Ausente = não mostra. */
  saldoRyoBot?: number;
  /** Modo Staff ligado. */
  isAdmin: boolean;
  /** Modo Staff de DONO/ADM: mostra o link do painel /admin. */
  isAdminPainel?: boolean;
  /** Cargo DONO/ADM: mostra o botão "Modo Staff". */
  podeUsarStaff?: boolean;
  onAlternarStaff?: () => void;
  autenticado?: boolean;
  usuarioDiscord?: UsuarioDiscord | null;
  carregandoDiscord?: boolean;
  saindoDiscord?: boolean;
  onSairDiscord?: () => void | Promise<void>;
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
  // Staff: aparece no menu só com o Modo Staff ligado (como no loja-sw3.html).
  { href: "/admin", key: "admin", label: "Staff", icon: "i-admin" },
];

export const Header = memo(function Header({
  saldo,
  saldoStoken = 0,
  saldoRyoBot,
  isAdmin,
  isAdminPainel = false,
  podeUsarStaff = false,
  onAlternarStaff,
  autenticado = true,
  usuarioDiscord = null,
  carregandoDiscord = false,
  saindoDiscord = false,
  onSairDiscord,
  notasPendentes,
  temMissaoAtiva = false,
  avatarUrl = null,
  inicialAvatar = "K",
  nomeAvatar = "Visitante",
  dentroDaGarganta = false,
  onAbaBloqueada,
}: HeaderProps) {
  const pathname = usePathname();
  const menuId = useId();
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const [menuAbertoEmRota, setMenuAbertoEmRota] = useState<string | null>(null);
  const [avatarFalhouUrl, setAvatarFalhouUrl] = useState<string | null>(null);
  const [contasLembradas, setContasLembradas] = useState<ContaDiscordLembrada[]>([]);
  const usuarioId = usuarioDiscord?.id;
  const usuarioNome = usuarioDiscord?.displayName;
  const usuarioUsername = usuarioDiscord?.username;
  const usuarioAvatar = usuarioDiscord?.avatarUrl;

  useEffect(() => {
    let contas: ContaDiscordLembrada[] = [];
    try {
      const salvo: unknown = JSON.parse(localStorage.getItem(CHAVE_CONTAS_DISCORD) ?? "[]");
      if (Array.isArray(salvo)) {
        contas = salvo.filter((conta): conta is ContaDiscordLembrada =>
          conta && typeof conta.id === "string" && /^\d{17,20}$/.test(conta.id) &&
          typeof conta.username === "string" && typeof conta.displayName === "string" &&
          typeof conta.avatarUrl === "string",
        ).slice(0, 5);
      }
    } catch {
      contas = [];
    }

    if (usuarioId && usuarioNome && usuarioUsername && usuarioAvatar) {
      const atual: ContaDiscordLembrada = {
        id: usuarioId,
        username: usuarioUsername,
        displayName: usuarioNome,
        avatarUrl: usuarioAvatar,
      };
      contas = [atual, ...contas.filter((conta) => conta.id !== atual.id)].slice(0, 5);
      try {
        localStorage.setItem(CHAVE_CONTAS_DISCORD, JSON.stringify(contas));
      } catch {
        // Slots opcionais não afetam o login quando o armazenamento local está indisponível.
      }
    }
    setContasLembradas((anteriores) =>
      anteriores.length === contas.length && anteriores.every((conta, index) =>
        conta.id === contas[index]?.id && conta.username === contas[index]?.username &&
        conta.displayName === contas[index]?.displayName && conta.avatarUrl === contas[index]?.avatarUrl,
      ) ? anteriores : contas,
    );
  }, [usuarioAvatar, usuarioId, usuarioNome, usuarioUsername]);

  const menuAberto = menuAbertoEmRota !== null && menuAbertoEmRota === pathname;
  const fecharMenu = () => setMenuAbertoEmRota(null);
  const alternarMenu = () =>
    setMenuAbertoEmRota((atual) => (atual === pathname ? null : pathname));

  useEffect(() => {
    if (!menuAberto) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuWrapRef.current) return;
      if (!menuWrapRef.current.contains(event.target as Node)) {
        setMenuAbertoEmRota(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuAbertoEmRota(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuAberto]);

  const itensVisiveis = NAV_ITEMS.filter(
    (item) => item.key !== "admin" || isAdminPainel,
  );

  const estaAtivo = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const bloqueadoNaGarganta = (key: string) =>
    dentroDaGarganta && key !== "loja" && !(key === "admin" && isAdminPainel);

  const tentarIrBloqueado = (e: React.MouseEvent, rotulo: string) => {
    e.preventDefault();
    onAbaBloqueada?.(rotulo);
  };

  const destinoPosLogin =
    pathname && pathname.startsWith("/") && !pathname.startsWith("/auth/") && pathname !== "/loja"
      ? `/auth/discord?next=${encodeURIComponent(pathname)}`
      : "/auth/discord";

  const avatarPerfil = avatarUrl ?? usuarioDiscord?.avatarUrl ?? null;
  const avatarMenuSrc =
    avatarPerfil && avatarFalhouUrl !== avatarPerfil
      ? avatarPerfil
      : usuarioDiscord
        ? DISCORD_AVATAR_PADRAO
        : null;
  const nomeMenuExibido = usuarioDiscord?.displayName ?? nomeAvatar;
  const handleMenuDiscord = usuarioDiscord ? `@${usuarioDiscord.username}` : null;

  const blocoMenuPerfil = (
    <div className="auth-user-wrap" ref={menuWrapRef}>
      <button
        type="button"
        className="auth-user-btn"
        aria-haspopup="menu"
        aria-expanded={menuAberto}
        aria-controls={menuAberto ? menuId : undefined}
        aria-label={`Conta de ${nomeMenuExibido}`}
        onClick={alternarMenu}
      >
        <span className="auth-user-av" aria-hidden="true">
          {avatarMenuSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarMenuSrc}
              alt=""
              width={32}
              height={32}
              referrerPolicy="no-referrer"
              onError={() => {
                if (avatarPerfil) setAvatarFalhouUrl(avatarPerfil);
              }}
            />
          ) : (
            <span className="auth-user-ini">{inicialAvatar}</span>
          )}
        </span>
        <span className="auth-user-name">{nomeMenuExibido}</span>
        <span className={`auth-user-chev${menuAberto ? " open" : ""}`} aria-hidden="true">
          ▾
        </span>
      </button>

      {menuAberto ? (
        <div id={menuId} className="auth-menu" role="menu" aria-label="Menu da conta">
          <div className="auth-menu-head">
            <span className="auth-menu-av" aria-hidden="true">
              {avatarMenuSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarMenuSrc}
                  alt=""
                  width={36}
                  height={36}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (avatarPerfil) setAvatarFalhouUrl(avatarPerfil);
                  }}
                />
              ) : (
                <span className="auth-user-ini">{inicialAvatar}</span>
              )}
            </span>
            <div className="auth-menu-id">
              <strong className="auth-menu-nome">{nomeMenuExibido}</strong>
              {handleMenuDiscord ? (
                <span className="auth-menu-tag">{handleMenuDiscord}</span>
              ) : null}
            </div>
          </div>

          <div className="auth-menu-sep" role="separator" />

          <Link
            href="/perfil"
            className={`auth-menu-item${dentroDaGarganta ? " gg-nav-bloq" : ""}`}
            role="menuitem"
            onClick={(e) => {
              fecharMenu();
              if (dentroDaGarganta) tentarIrBloqueado(e, "Meu ninja");
            }}
          >
            <SwIcon name="i-perfil" />
            <span>Meu ninja</span>
          </Link>

          <Link
            href="/ajustes"
            className={`auth-menu-item${dentroDaGarganta ? " gg-nav-bloq" : ""}`}
            role="menuitem"
            onClick={(e) => {
              fecharMenu();
              if (dentroDaGarganta) tentarIrBloqueado(e, "Ajustes");
            }}
          >
            <SwIcon name="i-ajustes" />
            <span>Ajustes</span>
          </Link>

          {contasLembradas.length > 1 ? (
            <>
              <div className="auth-menu-sep" role="separator" />
              <div className="auth-menu-tag" style={{ padding: "4px 12px" }}>Contas lembradas</div>
              {contasLembradas.map((conta) => (
                conta.id === usuarioDiscord?.id ? (
                  <div key={conta.id} className="auth-menu-item" role="menuitem" aria-current="true">
                    <SwIcon name="i-perfil" />
                    <span>{conta.displayName} · atual</span>
                  </div>
                ) : (
                  <a
                    key={conta.id}
                    href={`/auth/discord?reauth=1&account=${encodeURIComponent(conta.id)}&next=${encodeURIComponent(pathname || "/loja")}`}
                    className="auth-menu-item"
                    role="menuitem"
                    onClick={fecharMenu}
                  >
                    <SwIcon name="i-perfil" />
                    <span>{conta.displayName}</span>
                  </a>
                )
              ))}
            </>
          ) : null}

          {contasLembradas.length < 5 ? (
            <a
              href={`/auth/discord?reauth=1&next=${encodeURIComponent(pathname || "/loja")}`}
              className="auth-menu-item"
              role="menuitem"
              onClick={fecharMenu}
            >
              <SwIcon name="i-plus" />
              <span>Adicionar outra conta</span>
            </a>
          ) : null}

          <div className="auth-menu-sep" role="separator" />

          <button
            type="button"
            className="auth-menu-item auth-menu-sair"
            role="menuitem"
            disabled={saindoDiscord}
            onClick={() => {
              fecharMenu();
              void onSairDiscord?.();
            }}
          >
            <span>{saindoDiscord ? "Saindo..." : "Sair da conta"}</span>
          </button>
        </div>
      ) : null}
    </div>
  );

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
              src="/arte/logo-sw3-200.webp"
              alt="Shinobi World 3: Ninja Trinity"
              className="brand-logo"
              width={130}
              height={92}
              decoding="async"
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
                  data-som-aba=""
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
            {podeUsarStaff ? (
              <button
                type="button"
                className="proto"
                onClick={onAlternarStaff}
                aria-pressed={isAdmin}
                title="Alternar entre visão de Jogador e painel Staff"
              >
                <SwIcon name="i-admin" />
                <span className="proto-lbl">{isAdmin ? "Sair da Staff" : "Modo Staff"}</span>
              </button>
            ) : null}

            {autenticado || usuarioDiscord ? (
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

                {typeof saldoRyoBot === "number" ? (
                  <Link
                    href="/perfil"
                    className="purse purse-ryo-bot"
                    aria-label={`Seu saldo: ${formatarRyo(saldoRyoBot)} Ryō`}
                    onClick={dentroDaGarganta ? (e) => tentarIrBloqueado(e, "Meu ninja") : undefined}
                  >
                    <MoedaRyoBot />
                    <span>{formatarRyo(saldoRyoBot)}</span>
                    <span className="ryo-u">Ryō</span>
                  </Link>
                ) : null}

                {botaoAjustes}

                {blocoMenuPerfil}
              </>
            ) : (
              <>
                {botaoAjustes}
                {carregandoDiscord ? (
                  <span
                    className="auth-loading"
                    role="status"
                    aria-live="polite"
                    aria-label="Verificando sessão"
                  >
                    <span className="auth-loading-dot" aria-hidden="true" />
                    <span className="auth-loading-txt">Conta</span>
                  </span>
                ) : (
                  <a href={destinoPosLogin} className="btn sm">
                    <NarutoText>Entrar</NarutoText>
                  </a>
                )}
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
              data-som-aba=""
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
});
