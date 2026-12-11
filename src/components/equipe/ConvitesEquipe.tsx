"use client";

import { atualizarPeriodicamente } from "@/lib/atualizacao-periodica";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { Sons } from "@/lib/sons";
import { MAX_MEMBROS_EQUIPE } from "@/lib/equipe";
import {
  meusConvitesEquipeAction,
  responderConviteEquipeAction,
  type ConviteRecebido,
} from "@/app/perfil/equipe-actions";
import { EVENTO_EQUIPE_MUDOU } from "./EditorEquipe";
import "./equipe.css";

/** Confere convites a cada 2 min, só com a aba visível (1 RPC leve). Enviar
 * ou responder um convite neste navegador avisa na hora (EVENTO_EQUIPE_MUDOU). */
const INTERVALO_MS = 120_000;

/** Balão por cima do site: "X te convidou para a equipe Y" com Aceitar / Recusar. */
export function ConvitesEquipe() {
  const router = useRouter();
  const { mostrarToast } = useApp();
  const [convites, setConvites] = useState<ConviteRecebido[]>([]);
  const [ocupado, setOcupado] = useState(false);

  const buscar = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    void meusConvitesEquipeAction()
      .then((r) => {
        if (!r.ok) return;
        setConvites((antes) => {
          if (r.data.some((c) => !antes.some((a) => a.id === c.id))) Sons.tocar("ui_toast_sino");
          return r.data;
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const primeira = window.setTimeout(buscar, 1500);
    const desligar = atualizarPeriodicamente(buscar, INTERVALO_MS, { imediato: false });
    window.addEventListener(EVENTO_EQUIPE_MUDOU, buscar);
    return () => {
      window.clearTimeout(primeira);
      desligar();
      window.removeEventListener(EVENTO_EQUIPE_MUDOU, buscar);
    };
  }, [buscar]);

  const convite = convites[0];
  if (!convite) return null;

  const responder = async (aceitar: boolean) => {
    if (aceitar && convite.minhaEquipe && convite.minhaEquipe !== convite.equipeNome
      && !window.confirm(`Aceitar tira você da equipe ${convite.minhaEquipe}. Continuar?`)) return;
    setOcupado(true);
    try {
      const r = await responderConviteEquipeAction({ conviteId: convite.id, aceitar });
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
      } else {
        Sons.tocar(aceitar ? "ui_sucesso" : "ui_modal_fechar");
        mostrarToast(aceitar ? `Você entrou na equipe ${convite.equipeNome}!` : "Convite recusado.");
        window.dispatchEvent(new Event(EVENTO_EQUIPE_MUDOU));
        if (aceitar) router.refresh();
      }
      setConvites((lista) => lista.filter((c) => c.id !== convite.id));
    } catch {
      mostrarToast("Sem conexão com o servidor. Tente de novo.", { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="eqx-balao" role="dialog" aria-live="polite" aria-labelledby="eqx-balao-titulo">
      <div className="eqx-balao-topo">
        <span className="eqx-av" aria-hidden="true">
          {convite.convidouAvatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={convite.convidouAvatar} alt="" referrerPolicy="no-referrer" />
          ) : (
            convite.convidouNome.slice(0, 1).toUpperCase()
          )}
        </span>
        <h2 id="eqx-balao-titulo">Convite de equipe</h2>
      </div>
      <p>
        <b>{convite.convidouNome}</b> convidou você para a equipe <b>{convite.equipeNome}</b>{" "}
        ({convite.membros}/{MAX_MEMBROS_EQUIPE} membros).
      </p>
      {convite.minhaEquipe && convite.minhaEquipe !== convite.equipeNome ? (
        <p className="eqx-aviso">Você está na equipe {convite.minhaEquipe}. Se aceitar, sai dela.</p>
      ) : null}
      <div className="eqx-linha">
        <button type="button" className="eqx-btn sec" disabled={ocupado} onClick={() => void responder(false)}>Recusar</button>
        <button type="button" className="eqx-btn" disabled={ocupado} onClick={() => void responder(true)}>Aceitar</button>
      </div>
      {convites.length > 1 ? <p className="eqx-balao-mais">+{convites.length - 1} convite(s) esperando.</p> : null}
    </div>
  );
}
