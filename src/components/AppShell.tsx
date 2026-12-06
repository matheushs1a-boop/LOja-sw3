"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Toast } from "@/components/Toast";
import { KanaFundo } from "@/components/KanaFundo";
import { LateraisDecorativas } from "@/components/LateraisDecorativas";
import { FendaGarganta } from "@/components/garganta/FendaGarganta";
import { GargantaHorrorLayer } from "@/components/garganta/GargantaHorrorLayer";
import { GargantaTransicao } from "@/components/garganta/GargantaTransicao";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const shellRef = useRef<HTMLDivElement | null>(null);

  const {
    autenticado,
    bancoIndisponivel,
    saldo,
    saldoStoken,
    isAdmin,
    usuarioAtual,
    notasPendentesCount,
    relatosPendentesCount,
    temMissaoAtiva,
    fundoInerte,
    dentroDaGarganta,
    sairDaGarganta,
    notificarBloqueioGarganta,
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

  const totalPendenciasStaff = notasPendentesCount + relatosPendentesCount;
  const emAdmin = pathname?.startsWith("/admin");
  const modoGargantaVisivel = dentroDaGarganta && !emAdmin;

  // Bloqueia navegação direta para qualquer outra aba enquanto preso na Garganta
  useEffect(() => {
    if (!dentroDaGarganta) return;
    if (pathname === "/loja" || pathname?.startsWith("/admin")) return;
    notificarBloqueioGarganta();
    router.replace("/loja");
  }, [dentroDaGarganta, notificarBloqueioGarganta, pathname, router]);

  return (
    <>
      <KanaFundo />
      {!modoGargantaVisivel ? <LateraisDecorativas /> : null}
      <GargantaHorrorLayer />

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
          notasPendentes={totalPendenciasStaff}
          temMissaoAtiva={temMissaoAtiva}
          avatarUrl={usuarioAtual?.avatarUrl ?? null}
          inicialAvatar={(usuarioAtual?.nome ?? "N").charAt(0).toUpperCase()}
          nomeAvatar={usuarioAtual?.nome ?? "Visitante"}
          dentroDaGarganta={modoGargantaVisivel}
          onAbaBloqueada={notificarBloqueioGarganta}
        />

        {modoGargantaVisivel && pathname !== "/loja" ? (
          <div className="gg-faixa-ativa" role="status">
            <span>👁️ VOCÊ AINDA ESTÁ DENTRO DA GARGANTA</span>
            <div className="gg-faixa-acoes">
              <Link href="/loja" className="gg-faixa-link">
                Voltar à Loja Negra
              </Link>
              <button type="button" className="gg-faixa-sair" onClick={sairDaGarganta}>
                Sair
              </button>
            </div>
          </div>
        ) : null}

        <main className="sw-main">
          {bancoIndisponivel ? (
            <div className="empty sw-aviso-banco" role="alert">
              <b>A loja está sem conexão com o banco</b>
              Não foi possível carregar os dados agora. Atualize a página em alguns instantes; se o aviso
              continuar, chame a staff no Discord.
            </div>
          ) : null}
          {children}
        </main>

        <Footer />
      </div>

      <FendaGarganta />
      <GargantaTransicao />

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
