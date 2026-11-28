"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useStore } from "@/context/StoreContext";
import { formatRyo } from "@/lib/format";
import { SwIcon } from "@/components/Icons";
import type { UiIconId } from "@/types/sw3";

interface NavItem {
  href: string;
  key: "loja" | "eventos" | "mural" | "perfil" | "admin";
  label: string;
  icon: UiIconId;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", key: "loja", label: "Loja", icon: "i-loja" },
  { href: "/eventos", key: "eventos", label: "Eventos", icon: "i-eventos" },
  { href: "/mural", key: "mural", label: "Mural", icon: "i-mural" },
  { href: "/perfil", key: "perfil", label: "Meu ninja", icon: "i-perfil" },
  { href: "/admin", key: "admin", label: "Staff", icon: "i-admin" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { saldo, isAdmin, pendingNotesCount, toggleRole, toast } = useStore();

  const visibleNav = NAV_ITEMS.filter((item) => item.key !== "admin" || isAdmin);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/" || pathname.startsWith("/item/");
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleToggleRole = () => {
    const willBeAdmin = !isAdmin;
    toggleRole();
    if (!willBeAdmin && pathname.startsWith("/admin")) {
      router.push("/");
    }
  };

  return (
    <>
      <header className="top">
        <div className="top-in">
          <Link href="/" className="brand">
            <span className="hanko" aria-hidden="true">
              忍
            </span>
            Loja SW3
          </Link>

          <nav className="dnav" aria-label="Seções">
            {visibleNav.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="top-r">
            <button
              type="button"
              className="proto"
              onClick={handleToggleRole}
              title="Alternância temporária de visualização (no ar será validado pelo cargo no servidor)"
            >
              <SwIcon name="i-eye" />
              <span>
                {isAdmin ? "Vendo como staff" : "Vendo como jogador"}
              </span>
            </button>

            <Link href="/perfil" className="purse" aria-label="Seu saldo">
              <span className="ryo-g">両</span>
              <span>{formatRyo(saldo)}</span>
            </Link>

            <Link
              href="/perfil"
              className="av"
              aria-label="Perfil de Kaito Hayabusa"
            >
              K
            </Link>
          </div>
        </div>
      </header>

      <main className="sw-main">{children}</main>

      <nav
        className="tabbar"
        aria-label="Seções"
        style={{ gridTemplateColumns: `repeat(${visibleNav.length}, 1fr)` }}
      >
        {visibleNav.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={isActive(item.href) ? "page" : undefined}
          >
            <SwIcon name={item.icon} />
            {item.label}
            {item.key === "admin" && pendingNotesCount > 0 && (
              <span className="dot" aria-label={`${pendingNotesCount} pendentes`}>
                {pendingNotesCount}
              </span>
            )}
          </Link>
        ))}
      </nav>

      <div
        className={`toast${toast.visible ? " on" : ""}${toast.error ? " err" : ""}`}
        role="status"
        aria-live="polite"
      >
        {toast.message}
      </div>
    </>
  );
}
