"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { Header } from "@/components/Header";
import { Toast } from "@/components/Toast";
import { JapaneseAmbientBackground } from "@/components/ambient/JapaneseAmbientBackground";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const shellRef = useRef<HTMLDivElement | null>(null);

  const {
    modoSupabase,
    autenticado,
    saldo,
    isAdmin,
    usuarioAtual,
    notasPendentesCount,
    alternarCargoPreview,
    fundoInerte,
    toast,
    fecharToast,
  } = useApp();

  // Aplica o atributo DOM nativo `inert` no fundo quando um BottomSheet está aberto
  useEffect(() => {
    const el = shellRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (!el) return;
    if (fundoInerte) {
      el.setAttribute("inert", "");
      el.inert = true;
    } else {
      el.removeAttribute("inert");
      el.inert = false;
    }
  }, [fundoInerte]);

  const handleAlternarCargo = () => {
    const proximoEhAdmin = !isAdmin;
    alternarCargoPreview();
    if (!proximoEhAdmin && pathname.startsWith("/admin")) {
      router.push("/loja");
    }
  };

  return (
    <>
      {/* Cenário panorâmico japonês noturno — Japanese Dark Fantasy: Crimson Sakura */}
      <JapaneseAmbientBackground />

      <div
        ref={shellRef}
        id="sw-app-shell"
        className="sw-shell"
        aria-hidden={fundoInerte || undefined}
      >
        <Header
          saldo={saldo}
          isAdmin={isAdmin}
          autenticado={autenticado}
          modoSupabase={modoSupabase}
          notasPendentes={notasPendentesCount}
          inicialAvatar={(usuarioAtual?.nome ?? "N").charAt(0).toUpperCase()}
          nomeAvatar={usuarioAtual?.nome ?? "Visitante"}
          onAlternarCargo={modoSupabase ? undefined : handleAlternarCargo}
        />

        <main className="sw-main">{children}</main>
      </div>

      <Toast
        visivel={toast.visivel}
        mensagem={toast.mensagem}
        erro={toast.erro}
        acao={toast.acao}
        onFechar={fecharToast}
      />
    </>
  );
}
