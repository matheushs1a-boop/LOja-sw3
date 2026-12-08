"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Musica } from "@/lib/musica";
import { NarutoText } from "./NarutoText";
import "./tela-entrada.css";

const nuncaBloqueada = () => false;

/**
 * Tela de abertura que só aparece quando o navegador bloqueou a música de fundo
 * (todos os navegadores exigem um clique/toque/tecla antes de tocar som). O clique em
 * "Entrar" é esse gesto: a música começa junto com o site. Se o navegador já deixa tocar
 * (Chrome com "Som: permitir" ou site muito visitado), a tela nem aparece.
 */
export function TelaEntrada() {
  const bloqueada = useSyncExternalStore(Musica.assinar, Musica.estaBloqueada, nuncaBloqueada);
  const botao = useRef<HTMLButtonElement>(null);

  const entrar = () => {
    Musica.destravar(); // ainda dentro do gesto: o Safari exige o play() aqui
    Musica.dispensar();
  };

  useEffect(() => {
    if (!bloqueada) return;
    botao.current?.focus({ preventScroll: true });
    // Qualquer tecla também entra (Tab, Enter, Esc...): ninguém fica preso na tela.
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === "Enter" || e.key === " ") e.preventDefault();
      entrar();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [bloqueada]);

  if (!bloqueada || typeof document === "undefined") return null;

  return createPortal(
    <div className="te-ov" role="dialog" aria-modal="true" aria-labelledby="teTitulo" onClick={entrar}>
      <div className="te-caixa">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="te-logo"
          src="/arte/logo-sw3-200.webp"
          alt=""
          width={130}
          height={92}
          decoding="async"
        />
        <h2 id="teTitulo">
          <NarutoText>Loja SW3</NarutoText>
        </h2>
        <button ref={botao} type="button" className="btn te-btn" onClick={entrar}>
          <NarutoText>Entrar</NarutoText>
        </button>
        <p className="te-dica">♪ A música começa ao entrar. Volume em Ajustes → Sons.</p>
      </div>
    </div>,
    document.body,
  );
}
