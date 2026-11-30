"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Toast } from "@/components/Toast";
import { KanaFundo } from "@/components/KanaFundo";
import { LateraisDecorativas } from "@/components/LateraisDecorativas";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const shellRef = useRef<HTMLDivElement | null>(null);

  const {
    modoSupabase,
    autenticado,
    saldo,
    saldoStoken,
    isAdmin,
    usuarioAtual,
    notasPendentesCount,
    relatosPendentesCount,
    temMissaoAtiva,
    alternarCargoPreview,
    fundoInerte,
    toast,
    pausarToast,
    retomarToast,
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

  const totalPendenciasStaff = notasPendentesCount + relatosPendentesCount;

  return (
    <>
      <KanaFundo />
      <LateraisDecorativas />

      <div
        ref={shellRef}
        id="sw-app-shell"
        className="sw-shell"
        aria-hidden={fundoInerte || undefined}
      >
        <Header
          saldo={saldo}
          saldoStoken={saldoStoken}
          isAdmin={isAdmin}
          autenticado={autenticado}
          modoSupabase={modoSupabase}
          notasPendentes={totalPendenciasStaff}
          temMissaoAtiva={temMissaoAtiva}
          avatarUrl={usuarioAtual?.avatarUrl ?? null}
          inicialAvatar={(usuarioAtual?.nome ?? "N").charAt(0).toUpperCase()}
          nomeAvatar={usuarioAtual?.nome ?? "Visitante"}
          onAlternarCargo={modoSupabase ? undefined : handleAlternarCargo}
        />

        <main className="sw-main">{children}</main>

        <Footer />
      </div>

      <Toast
        visivel={toast.visivel}
        mensagem={toast.mensagem}
        erro={toast.erro}
        acao={toast.acao}
        onPausar={pausarToast}
        onRetomar={retomarToast}
        onFechar={fecharToast}
      />
    </>
  );
}
