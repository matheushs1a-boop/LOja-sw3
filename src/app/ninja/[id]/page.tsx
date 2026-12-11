"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { CarteirinhaNinja } from "@/components/CarteirinhaNinja";
import "@/app/cartao-player.css";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import {
  carregarFichaPublicaAction,
  type MembroEquipeResumo,
} from "@/app/perfil/ficha-actions";
import type { CartaoPlayer } from "@/lib/discord/roles/cartao";
import type { calcularProgressao } from "@/lib/discord/roles/progressao";
import type { JogadorPerfil } from "@/types";

// Só a staff vê o painel de recompensa: o código não vai para o navegador do jogador.
const RecompensaJogadorStaff = dynamic(
  () => import("@/components/staff/RecompensaJogadorStaff").then((m) => m.RecompensaJogadorStaff),
  { ssr: false },
);

export default function FichaPublicaNinjaPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { isAdmin, isAdminPainel, autenticado, usuarioAtual } = useApp();
  const [dados, setDados] = useState<{
    jogador: JogadorPerfil;
    progressao: ReturnType<typeof calcularProgressao> | null;
    membrosEquipe: MembroEquipeResumo[];
    cartao: CartaoPlayer | null;
  } | null>(null);
  const [cartaoLocal, setCartaoLocal] = useState<CartaoPlayer | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [versaoFicha, setVersaoFicha] = useState(0);

  const idParam = typeof params?.id === "string" ? params.id : "";
  const abrirEditorInicial = searchParams.get("editar") === "1";

  useEffect(() => {
    if (!idParam) return;
    let vivo = true;
    void carregarFichaPublicaAction(idParam).then((r) => {
      if (!vivo) return;
      if (r.ok) {
        setDados(r.data);
        setCartaoLocal(r.data.cartao);
        setErro(null);
      } else {
        setDados(null);
        setCartaoLocal(null);
        setErro(r.mensagem);
      }
      setCarregando(false);
    }).catch(() => {
      if (!vivo) return;
      setErro("Não foi possível carregar a ficha. Confira sua conexão e tente de novo.");
      setCarregando(false);
    });
    return () => {
      vivo = false;
    };
  }, [idParam, versaoFicha]);

  const carregandoEfetivo = Boolean(idParam) && carregando;
  const erroEfetivo = idParam ? erro : "Ficha não encontrada.";

  const primeiroNome = (cartaoLocal?.nome ?? dados?.jogador.nome ?? "").split(/\s+/)[0] || "Ninja";
  const podeEditarFicha = Boolean(
    dados && (isAdminPainel || (isAdmin && usuarioAtual?.id !== dados.jogador.id)),
  );

  return (
    <section aria-labelledby="ninjaPublicTitle">
      <div style={{ marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 8 }}>
        <Link href="/perfil" className="btn sec sm">
          <SwIcon name="i-back" />
          <NarutoText>Voltar para meu ninja</NarutoText>
        </Link>
        {isAdminPainel && dados ? (
          <Link href={`/admin/jogadores?j=${encodeURIComponent(dados.jogador.id)}&aba=inventario`} className="btn sec sm">
            <NarutoText>Gerenciar inventário</NarutoText>
          </Link>
        ) : null}
      </div>

      <div className="ph">
        <h1 id="ninjaPublicTitle" tabIndex={-1} className="sr-focus">
          <NarutoText>
            {dados ? `Ficha de ${primeiroNome}` : "Ficha shinobi"}
          </NarutoText>
        </h1>
        <p>
          Ficha shinobi. Saldo, inventário e extrato ficam no perfil privado.
        </p>
      </div>

      {carregandoEfetivo ? (
        <div className="carregamento-painel" style={{ minHeight: 340 }}>
          <IndicadorCarregamento texto="Carregando ficha…" />
        </div>
      ) : dados ? (
        <div className="perfil-stack">
          <CarteirinhaNinja
            jogador={dados.jogador}
            cartao={cartaoLocal?.jogadorId === dados.jogador.id ? cartaoLocal : dados.cartao ?? undefined}
            progressaoPublica={dados.progressao ?? undefined}
            membrosEquipeIniciais={dados.membrosEquipe}
            podeEditar={podeEditarFicha}
            abrirEditorInicial={abrirEditorInicial}
            onCartaoAtualizado={setCartaoLocal}
            onFichaSalva={() => setVersaoFicha((versao) => versao + 1)}
          />
          {isAdmin && usuarioAtual?.id !== dados.jogador.id ? (
            <RecompensaJogadorStaff
              jogadorId={dados.jogador.id}
              jogadorNome={dados.jogador.nome}
              onConcluido={() => setVersaoFicha((v) => v + 1)}
            />
          ) : null}
        </div>
      ) : (
        <div className="empty">
          <b>
            <NarutoText>Ficha indisponível</NarutoText>
          </b>
          {erroEfetivo || "Não foi possível carregar esta ficha shinobi."}
          {!autenticado ? (
            <div style={{ marginTop: 12 }}>
              <a href={`/auth/discord?next=${encodeURIComponent(`/ninja/${idParam}`)}`} className="btn sm">
                <NarutoText>Entrar com Discord</NarutoText>
              </a>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
