"use client";

import { useEffect, useState } from "react";
import { NarutoText } from "@/components/NarutoText";

interface PedidoInstalacao extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<unknown>;
}

/** Painel "Usar como app" (portado de loja-sw3.html:19408-19421). */
export function UsarComoApp() {
  const [pedido, setPedido] = useState<PedidoInstalacao | null>(null);
  const [ios, setIos] = useState(false);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const ehIos =
      /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const ehStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;

    setIos(ehIos);
    setStandalone(ehStandalone);
    document.documentElement.classList.toggle("ios", ehIos);
    document.documentElement.classList.toggle("standalone", ehStandalone);

    const aoPedir = (e: Event) => {
      e.preventDefault();
      setPedido(e as PedidoInstalacao);
    };
    const aoInstalar = () => {
      setPedido(null);
      setStandalone(true);
      document.documentElement.classList.add("standalone");
    };
    window.addEventListener("beforeinstallprompt", aoPedir);
    window.addEventListener("appinstalled", aoInstalar);
    return () => {
      window.removeEventListener("beforeinstallprompt", aoPedir);
      window.removeEventListener("appinstalled", aoInstalar);
    };
  }, []);

  const instalar = async () => {
    if (!pedido) return;
    await pedido.prompt();
    await pedido.userChoice.catch(() => null);
    setPedido(null);
  };

  const mostrarIos = ios && !standalone;
  const vazio = !mostrarIos && !pedido;

  if (vazio) return null;

  return (
    <div className="panel app-inst" id="appInst" style={{ marginTop: 18 }}>
      <h2>
        <NarutoText>Usar como app</NarutoText>
      </h2>
      {mostrarIos ? (
        <p className="dica-ios note-s">
          No iPhone ou iPad: toque em <b>Compartilhar</b> e depois em{" "}
          <b>Adicionar à Tela de Início</b>.
        </p>
      ) : null}
      {pedido ? (
        <button
          type="button"
          className="btn sm"
          onClick={() => void instalar()}
        >
          Instalar a Loja SW3
        </button>
      ) : null}
    </div>
  );
}
