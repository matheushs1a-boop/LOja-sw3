"use client";

import Link from "next/link";
import { Countdown } from "@/components/Countdown";
import { NarutoText } from "@/components/NarutoText";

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
    <>
      <div className="hero-wrap">
        <figure className="hero-art">
          <picture>
            <source
              type="image/webp"
              srcSet="/arte/sw3-ninja-trinity-800.webp 800w, /arte/sw3-ninja-trinity-1600.webp 1600w, /arte/sw3-ninja-trinity-2400.webp 2400w"
              sizes="(max-width: 760px) 100vw, 1180px"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/arte/sw3-ninja-trinity-1600.jpg"
              srcSet="/arte/sw3-ninja-trinity-800.jpg 800w, /arte/sw3-ninja-trinity-1600.jpg 1600w, /arte/sw3-ninja-trinity-2400.jpg 2400w"
              sizes="(max-width: 760px) 100vw, 1180px"
              alt="Arte do Shinobi World 3: Ninja Trinity"
              fetchPriority="high"
              decoding="async"
            />
          </picture>
        </figure>

        <Link className="ev-panel" href={hrefEvento}>
          <span className="burst" aria-hidden="true">
            <NarutoText>Evento!</NarutoText>
          </span>
          <h2>
            <NarutoText>{titulo}</NarutoText>
          </h2>
          <p>{descricao}</p>
          <div className="when">
            <span className="clock">
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              <span>
                <small>Termina em</small>
                <b>
                  <Countdown alvoMs={eventoFimMs} />
                </b>
              </span>
            </span>
            <span className="evlink">
              <NarutoText>Ver evento</NarutoText>
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </span>
          </div>
        </Link>
      </div>

      <div className="clouds" aria-hidden="true" />
    </>
  );
}
