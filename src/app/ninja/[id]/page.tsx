"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { CarteirinhaNinja } from "@/components/CarteirinhaNinja";
import { RecompensaJogadorStaff } from "@/components/staff/RecompensaJogadorStaff";
import "@/app/cartao-player.css";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import {
  carregarFichaPublicaAction,
  type MembroEquipeResumo,
} from "@/app/perfil/ficha-actions";
import type { calcularProgressao } from "@/lib/discord/roles/progressao";
import type { JogadorPerfil } from "@/types";

export default function FichaPublicaNinjaPage() {
  const params = useParams<{ id: string }>();
  const { isAdmin, autenticado, usuarioAtual } = useApp();
  const [dados, setDados] = useState<{
    jogador: JogadorPerfil;
    progressao: ReturnType<typeof calcularProgressao> | null;
    membrosEquipe: MembroEquipeResumo[];
  } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [versaoFicha, setVersaoFicha] = useState(0);

  const idParam = typeof params?.id === "string" ? params.id : "";

  useEffect(() => {
    if (!idParam) {
      setCarregando(false);
      setErro("Ficha não encontrada.");
      return;
    }
    let vivo = true;
    setCarregando(true);
    void carregarFichaPublicaAction(idParam).then((r) => {
      if (!vivo) return;
      if (r.ok) {
        setDados(r.data);
        setErro(null);
      } else {
        setDados(null);
        setErro(r.mensagem);
      }
      setCarregando(false);
    });
    return () => {
      vivo = false;
    };
  }, [idParam, versaoFicha]);

  const primeiroNome = dados?.jogador.nome.split(/\s+/)[0] ?? "Ninja";

  return (
    <section aria-labelledby="ninjaPublicTitle">
      <div style={{ marginBottom: 16 }}>
        <Link href="/perfil" className="btn sec sm">
          <SwIcon name="i-back" />
          <NarutoText>Voltar para meu ninja</NarutoText>
        </Link>
      </div>

      <div className="ph">
        <h1 id="ninjaPublicTitle" tabIndex={-1} className="sr-focus">
          <NarutoText>
            {dados ? `Ficha de ${primeiroNome}` : "Ficha shinobi"}
          </NarutoText>
        </h1>
        <p>
          Ficha pública shinobi. Saldo, inventário e extrato são privados e
          visíveis apenas para o dono.
        </p>
      </div>

      {carregando ? (
        <div className="sk-manga" style={{ height: 340 }} />
      ) : dados ? (
        <div className="perfil-stack">
          <CarteirinhaNinja
            jogador={dados.jogador}
            progressaoPublica={dados.progressao ?? undefined}
            membrosEquipeIniciais={dados.membrosEquipe}
            podeEditar={isAdmin}
            onFichaSalva={() => setVersaoFicha((versao) => versao + 1)}
          />
          {isAdmin && usuarioAtual?.id !== dados.jogador.id ? (
            <RecompensaJogadorStaff jogadorId={dados.jogador.id} jogadorNome={dados.jogador.nome} />
          ) : null}
        </div>
      ) : (
        <div className="empty">
          <b>
            <NarutoText>Ficha indisponível</NarutoText>
          </b>
          {erro || "Não foi possível carregar esta ficha shinobi."}
          {!autenticado ? (
            <div style={{ marginTop: 12 }}>
              <a href="/auth/discord" className="btn sm">
                <NarutoText>Entrar com Discord</NarutoText>
              </a>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
