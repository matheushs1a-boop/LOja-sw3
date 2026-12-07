"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { Countdown } from "@/components/Countdown";
import { NarutoText } from "@/components/NarutoText";
import { useApp } from "@/context/AppContext";
import { LIMITES } from "@/lib/limites";

import type { EventoAgenda } from "@/types";

export interface BannerFestivalProps {
  /** Evento acontecendo agora (vem do Supabase). Sem evento, o painel mostra a agenda. */
  evento: EventoAgenda | null;
  hrefEvento?: string;
}

export function BannerFestival({ evento, hrefEvento = "/eventos" }: BannerFestivalProps) {
  const { aplicarCupom, cupomAtivo, descontoCupom } = useApp();
  const [cuponsAberto, setCuponsAberto] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [aplicando, iniciarAplicacao] = useTransition();

  function enviarCupom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (aplicando) return;
    setErro("");
    iniciarAplicacao(async () => {
      try {
        const resultado = await aplicarCupom(codigo);
        if (!resultado.ok) {
          setErro(resultado.erro ?? "Não foi possível aplicar o cupom.");
          return;
        }
        setCuponsAberto(false);
      } catch {
        setErro("Não foi possível validar o cupom. Tente novamente.");
      }
    });
  }

  const fimMs = evento?.fimIso ? new Date(evento.fimIso).getTime() : NaN;
  const titulo = evento?.nome ?? "Agenda de eventos";
  const descricao =
    evento?.descricao ||
    (evento
      ? "Evento da staff acontecendo agora."
      : "Nenhum evento acontecendo agora. Quando a staff abrir um, ele aparece aqui.");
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
            <img
              src="/arte/sw3-ninja-trinity-1600.jpg"
              srcSet="/arte/sw3-ninja-trinity-800.jpg 800w, /arte/sw3-ninja-trinity-1600.jpg 1600w, /arte/sw3-ninja-trinity-2400.jpg 2400w"
              sizes="(max-width: 760px) 100vw, 1180px"
              alt="Arte do Shinobi World 3: Ninja Trinity"
              width={1600}
              height={887}
              fetchPriority="high"
              decoding="async"
            />
          </picture>
        </figure>

        <div className="hero-paineis">
          <Link className="ev-panel" href={hrefEvento}>
            {evento ? (
              <div className="ev-panel-top">
                <span className="burst">
                  <NarutoText>Evento!</NarutoText>
                </span>
              </div>
            ) : null}
            <h2>
              <NarutoText>{titulo}</NarutoText>
            </h2>
            <p>{descricao}</p>
            <div className="when">
              {evento && Number.isFinite(fimMs) ? (
                <span className="clock">
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  <span>
                    <small>Termina em</small>
                    <b>
                      <Countdown alvoMs={fimMs} />
                    </b>
                  </span>
                </span>
              ) : null}
              <span className="evlink">
                <NarutoText>{evento ? "Ver evento" : "Ver agenda"}</NarutoText>
              </span>
            </div>
          </Link>
          <button
            type="button"
            className="ev-panel hero-cupons"
            aria-haspopup="dialog"
            onClick={() => {
              setCodigo(cupomAtivo);
              setErro("");
              setCuponsAberto(true);
            }}
          >
            <span className="hero-cupons-titulo"><NarutoText>Cupons</NarutoText></span>
            <span>{cupomAtivo ? `${descontoCupom}% de desconto aplicado` : "Use um código de desconto na loja."}</span>
            <span className="evlink"><NarutoText>{cupomAtivo ? "Trocar cupom" : "Aplicar cupom"}</NarutoText></span>
          </button>
        </div>
      </div>

      <div className="clouds" aria-hidden="true" />
      <BottomSheet
        aberto={cuponsAberto}
        tituloId="h-cupons-loja"
        onFechar={() => {
          if (!aplicando) setCuponsAberto(false);
        }}
      >
        <form className="cupom-loja-form" onSubmit={enviarCupom}>
          <h2 id="h-cupons-loja"><NarutoText>Cupons</NarutoText></h2>
          {cupomAtivo ? <p>Cupom ativo: <strong>{cupomAtivo}</strong> ({descontoCupom}% de desconto)</p> : null}
          <label htmlFor="codigo-cupom-loja">Código do cupom</label>
          <input
            id="codigo-cupom-loja"
            value={codigo}
            onChange={(event) => {
              setCodigo(event.target.value.toUpperCase());
              setErro("");
            }}
            minLength={LIMITES.CUPOM_CODIGO.min}
            maxLength={LIMITES.CUPOM_CODIGO.max}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(erro)}
            aria-describedby={erro ? "erro-cupom-loja" : undefined}
            disabled={aplicando}
            required
            data-focus
          />
          {erro ? <p className="field-err" id="erro-cupom-loja" role="alert">{erro}</p> : null}
          <div className="acts">
            <button type="button" className="btn sec" disabled={aplicando} onClick={() => setCuponsAberto(false)}>Fechar</button>
            <button type="submit" className="btn" disabled={aplicando}>{aplicando ? "Validando…" : "Aplicar cupom"}</button>
          </div>
        </form>
      </BottomSheet>
    </>
  );
}
