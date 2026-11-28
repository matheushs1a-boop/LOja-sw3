"use client";

import Link from "next/link";
import { Countdown } from "@/components/Countdown";

export interface BannerFestivalProps {
  titulo?: string;
  descricao?: string;
  eventoFimMs: number;
  hrefEvento?: string;
}

export function BannerFestival({
  titulo = "Festival da Lua Rubra",
  descricao = "Itens lendários com até 30% de desconto. Cada ninja pode levar um item único.",
  eventoFimMs,
  hrefEvento = "/eventos",
}: BannerFestivalProps) {
  return (
    <div className="festival-banner">
      {/* Ilustração cinematográfica: lua rubra, nuvens, templo, montanhas e sakura */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/ambient/festival-lua-rubra.webp"
        alt=""
        className="festival-art"
        decoding="async"
        aria-hidden="true"
      />
      <div className="festival-moon-pulse" aria-hidden="true" />
      <div className="festival-scrim" aria-hidden="true" />
      <div className="festival-ornaments" aria-hidden="true">
        <span className="f-corner f-tl" />
        <span className="f-corner f-tr" />
        <span className="f-corner f-bl" />
        <span className="f-corner f-br" />
      </div>

      <div className="festival-content">
        <span className="festival-eyebrow">
          <i aria-hidden="true" />
          Evento por tempo limitado
        </span>
        <h2>{titulo}</h2>
        <p>{descricao}</p>

        <div className="festival-actions">
          <span className="festival-clock">
            <Countdown alvoMs={eventoFimMs} prefixo="Termina em " />
          </span>
          <Link href={hrefEvento} className="btn sm">
            Ver evento
          </Link>
        </div>
      </div>
    </div>
  );
}
