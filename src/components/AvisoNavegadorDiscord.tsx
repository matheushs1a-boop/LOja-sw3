"use client";

import { useState, useSyncExternalStore } from "react";

const CHAVE_FECHADO = "sw3:aviso-discord-webview-fechado";
const noop = () => () => {};

function lerAmbienteDiscord(): "" | "android" | "ios" | "outro" {
  if (typeof navigator === "undefined") return "";
  const ua = navigator.userAgent || "";
  if (!/\bDiscord(?:Mobile|Android|iOS)?\b/i.test(ua)) return "";
  try {
    if (window.sessionStorage.getItem(CHAVE_FECHADO) === "1") return "";
  } catch {
    // sessionStorage pode estar bloqueado na WebView
  }
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  return "outro";
}

/**
 * Aviso exibido SOMENTE dentro do navegador interno do Discord quando o jogador
 * ainda não está autenticado: o OAuth pode ser bloqueado ou perder cookies em WebViews.
 */
export function AvisoNavegadorDiscord({
  autenticado,
  carregando,
}: {
  autenticado: boolean;
  carregando: boolean;
}) {
  const plataforma = useSyncExternalStore(noop, lerAmbienteDiscord, () => "");
  const [fechado, setFechado] = useState(false);
  const [copiado, setCopiado] = useState(false);

  if (autenticado || carregando || fechado || !plataforma) return null;

  const abrirExterno = async () => {
    try {
      const atual = window.location.href;
      if (plataforma === "android") {
        const semProto = atual.replace(/^https?:\/\//i, "");
        window.location.href = `intent://${semProto}#Intent;scheme=https;action=android.intent.action.VIEW;end`;
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(atual);
        setCopiado(true);
        return;
      }
    } catch {
      // fallback abaixo
    }
    setCopiado(true);
  };

  const dispensar = () => {
    setFechado(true);
    try {
      window.sessionStorage.setItem(CHAVE_FECHADO, "1");
    } catch {
      // ignore
    }
  };

  return (
    <div className="sw-discord-wv" role="status">
      <div className="sw-discord-wv-txt">
        <strong>Navegador interno do Discord detectado</strong>
        <span>
          {copiado
            ? "Link copiado! Toque no ícone do navegador (Safari/Chrome) no canto da tela para entrar sem erro."
            : "Se o login com Discord não funcionar aqui, abra o site no navegador do celular."}
        </span>
      </div>
      <div className="sw-discord-wv-acoes">
        <button type="button" className="btn sm" onClick={() => void abrirExterno()}>
          Abrir no navegador
        </button>
        <button
          type="button"
          className="btn sec sm"
          aria-label="Fechar aviso"
          onClick={dispensar}
        >
          ✕
        </button>
      </div>
    </div>
  );
}
