"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { useDiscordAuth } from "@/hooks/useDiscordAuth";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Toast } from "@/components/Toast";
import { KanaFundo } from "@/components/KanaFundo";
import { LateraisDecorativas } from "@/components/LateraisDecorativas";
import { AvisoNavegadorDiscord } from "@/components/AvisoNavegadorDiscord";
import { SonsGlobais } from "@/components/SonsGlobais";

// Balão de convite de equipe: só para quem está logado, carregado à parte.
const ConvitesEquipe = dynamic(
  () => import("@/components/equipe/ConvitesEquipe").then((m) => m.ConvitesEquipe),
  { ssr: false },
);
const FendaGarganta = dynamic(
  () => import("@/components/garganta/FendaGarganta").then((m) => m.FendaGarganta),
  { ssr: false },
);
const GargantaHorrorLayer = dynamic(
  () => import("@/components/garganta/GargantaHorrorLayer").then((m) => m.GargantaHorrorLayer),
  { ssr: false },
);
const GargantaTransicao = dynamic(
  () => import("@/components/garganta/GargantaTransicao").then((m) => m.GargantaTransicao),
  { ssr: false },
);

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
    isAdminPainel,
    podeUsarStaff,
    alternarModoStaff,
    usuarioAtual,
    notasPendentesCount,
    relatosPendentesCount,
    temMissaoAtiva,
    fundoInerte,
    gargantaConfig,
    dentroDaGarganta,
    transicaoGarganta,
    sairDaGarganta,
    notificarBloqueioGarganta,
    toast,
    mostrarToast,
    pausarToast,
    retomarToast,
    fecharToast,
  } = useApp();

  const handleSupabaseVinculado = useCallback(() => {
    router.refresh();
  }, [router]);

  const {
    usuarioDiscord,
    carregandoDiscord,
    saindoDiscord,
    sairDiscord,
  } = useDiscordAuth({ onSupabaseJustLinked: handleSupabaseVinculado });

  const handleSairConta = useCallback(async () => {
    const ok = await sairDiscord();
    if (ok) {
      mostrarToast("Você saiu da sua conta.");
      router.refresh();
    } else {
      mostrarToast("Não foi possível sair da conta agora. Tente novamente.", { erro: true });
    }
  }, [mostrarToast, router, sairDiscord]);

  // Exibe aviso amigável em caso de erro/cancelamento no retorno do Discord OAuth2 e limpa a URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const erroAuth = url.searchParams.get("auth_erro");
    if (!erroAuth) return;

    const mensagens: Record<string, string> = {
      acesso_negado: "Autorização no Discord cancelada. Você pode entrar novamente quando quiser.",
      estado_invalido: "A sessão de login expirou ou ficou inválida. Tente entrar novamente.",
      codigo_ausente: "Retorno incompleto do Discord. Tente entrar novamente.",
      configuracao: "Login com Discord temporariamente indisponível.",
      discord_falha: "Não foi possível comunicar com o Discord agora. Tente novamente em instantes.",
    };

    mostrarToast(
      mensagens[erroAuth] ?? "Não foi possível concluir o login com o Discord.",
      { erro: true },
    );

    url.searchParams.delete("auth_erro");
    const proximaUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", proximaUrl);
  }, [mostrarToast, pathname]);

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
      <SonsGlobais
        dentroDaGarganta={modoGargantaVisivel}
        pendenciasStaff={totalPendenciasStaff}
        ehStaff={podeUsarStaff}
        saldo={saldo}
        saldoStoken={saldoStoken}
      />
      {autenticado && !modoGargantaVisivel ? <ConvitesEquipe /> : null}
      <KanaFundo />
      {!modoGargantaVisivel ? <LateraisDecorativas /> : null}
      {modoGargantaVisivel ? <GargantaHorrorLayer /> : null}

      <div
        ref={shellRef}
        id="sw-app-shell"
        className="sw-shell"
        aria-hidden={fundoInerte || undefined}
      >
        <Header
          saldo={saldo}
          saldoStoken={saldoStoken}
          saldoRyoBot={usuarioAtual?.ryoBot}
          isAdmin={isAdmin}
          isAdminPainel={isAdminPainel}
          podeUsarStaff={podeUsarStaff}
          onAlternarStaff={alternarModoStaff}
          autenticado={autenticado}
          usuarioDiscord={usuarioDiscord}
          carregandoDiscord={carregandoDiscord}
          saindoDiscord={saindoDiscord}
          onSairDiscord={handleSairConta}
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
          <AvisoNavegadorDiscord autenticado={autenticado} carregando={carregandoDiscord} />
          {bancoIndisponivel ? (
            <div className="empty sw-aviso-banco" role="alert">
              <b>A loja está temporariamente sem conexão com o banco</b>
              Não foi possível carregar os dados agora. Clique para tentar de novo em instantes; se o aviso
              continuar, chame a staff no Discord.
              <div style={{ marginTop: 10 }}>
                <button type="button" className="btn sm" onClick={() => router.refresh()}>
                  Tentar novamente
                </button>
              </div>
            </div>
          ) : null}
          {children}
        </main>

        <Footer />
      </div>

      {!emAdmin && !dentroDaGarganta && transicaoGarganta === "idle" && gargantaConfig.ativa ? (
        <FendaGarganta />
      ) : null}
      {transicaoGarganta !== "idle" ? <GargantaTransicao /> : null}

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
