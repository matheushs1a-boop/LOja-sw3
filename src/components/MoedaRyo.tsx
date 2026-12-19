"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { ICONE_RYO_PADRAO } from "@/lib/loja-ryo";

/** Ícone da moeda S Ryō (igual ao protótipo loja-sw3.html). */
export function MoedaRyo({ token = false }: { token?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={token ? "/arte/s-token.webp" : "/arte/s-ryo.webp"}
      alt=""
      aria-hidden="true"
      className="sryo-ic"
      width={20}
      height={20}
      decoding="async"
    />
  );
}

/**
 * Ícone da moeda Ryō do bot (`player_vars.vars->>'ryo'`). A staff troca a imagem na Loja de Ryō. É outra moeda:
 * nunca use para S Ryō nem para S Token, e nunca troque estes ícones entre si.
 */
export function MoedaRyoBot({ className = "" }: { className?: string }) {
  const { ryoImagemUrl } = useApp();
  const [falhou, setFalhou] = useState<string | null>(null);
  const src = ryoImagemUrl && ryoImagemUrl !== falhou ? ryoImagemUrl : ICONE_RYO_PADRAO;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      onError={() => { if (src !== ICONE_RYO_PADRAO) setFalhou(src); }}
      alt=""
      aria-hidden="true"
      className={`ryo-bot-ic${className ? ` ${className}` : ""}`}
      width={22}
      height={22}
      decoding="async"
    />
  );
}
