"use client";

import { useEffect, useState } from "react";
import { NarutoText } from "@/components/NarutoText";

interface PedidoInstalacao extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<unknown>;
}

/** Painel "Usar como app" (como no protótipo): instala a loja na tela inicial. */
export function UsarComoApp() {
  const [pedido, setPedido] = useState<PedidoInstalacao | null>(null);
  const [instalado, setInstalado] = useState(false);

  useEffect(() => {
    const aoPedir = (e: Event) => {
      e.preventDefault();
      setPedido(e as PedidoInstalacao);
    };
    const aoInstalar = () => {
      setPedido(null);
      setInstalado(true);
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

  return (
    <div className="panel app-inst" style={{ marginTop: 18 }}>
      <h2>
        <NarutoText>Usar como app</NarutoText>
      </h2>
      <p className="dica-ios note-s">
        No iPhone ou iPad: toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>.
        No Android e no computador, use o botão abaixo (ou o menu do navegador → Instalar app).
      </p>
      {instalado ? (
        <p className="note-s">A Loja SW3 já está instalada neste aparelho.</p>
      ) : (
        <button type="button" className="btn sm" disabled={!pedido} onClick={() => void instalar()}>
          <NarutoText>Instalar a Loja SW3</NarutoText>
        </button>
      )}
    </div>
  );
}
