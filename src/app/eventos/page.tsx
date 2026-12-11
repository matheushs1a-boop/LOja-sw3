"use client";

import "@/components/arquivo-arkham.css";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { Countdown } from "@/components/Countdown";
import { formatarDataBrasilia } from "@/lib/format";
import { NarutoText } from "@/components/NarutoText";
import { SwIcon } from "@/components/Icons";
import type { EventoAgenda } from "@/types";

const RaidEventosScroll = dynamic(
  () => import("@/components/RaidEventosScroll").then((m) => m.RaidEventosScroll),
  { ssr: false },
);
const ArquivoShinobiArkham = dynamic(
  () => import("@/components/ArquivoShinobiArkham").then((m) => m.ArquivoShinobiArkham),
  { ssr: false },
);
const EditorEventoStaff = dynamic(
  () => import("@/components/staff/EditorEventoStaff").then((m) => m.EditorEventoStaff),
  { ssr: false },
);

const THUMB_CLASSE: Record<string, string> = {
  coral: "ev-v-coral",
  azul: "ev-v-azul",
  torii: "ev-v-torii",
  floresta: "ev-v-floresta",
  ouro: "ev-v-ouro",
  noite: "ev-v-noite",
  custom: "ev-v-custom",
};

function statusDoEvento(ev: EventoAgenda): "live" | "soon" | "ended" {
  if (ev.status) return ev.status;
  if (ev.ativo) return "live";
  if (/encerrado/i.test(ev.faixa)) return "ended";
  return "soon";
}

function classeCapa(ev: EventoAgenda, idx: number): string {
  if (ev.thumbImg) return "ev-v-custom";
  if (ev.thumb && THUMB_CLASSE[ev.thumb]) return THUMB_CLASSE[ev.thumb];
  const st = statusDoEvento(ev);
  if (st === "live") return "ev-v-coral";
  if (st === "ended") return "ev-v-noite";
  return idx % 2 === 1 ? "ev-v-azul" : "ev-v-ouro";
}

function kanjiDoEvento(ev: EventoAgenda): string {
  if (ev.kanji) return ev.kanji;
  const st = statusDoEvento(ev);
  if (st === "live") return "祭";
  if (st === "ended") return "終";
  return "忍";
}

function labelStatus(st: "live" | "soon" | "ended"): string {
  if (st === "live") return "Acontecendo agora";
  if (st === "ended") return "Encerrado";
  return "Em breve";
}

function estiloStatus(st: "live" | "soon" | "ended"): CSSProperties | undefined {
  if (st === "soon") return { "--kc": "var(--azul)" } as CSSProperties;
  if (st === "ended") return { "--kc": "var(--comum)" } as CSSProperties;
  return undefined;
}

export default function EventosPage() {
  const { eventos, isAdmin, mostrarToast } = useApp();
  const [eventoAberto, setEventoAberto] = useState<EventoAgenda | null>(null);
  // Modo Staff: null = fechado; { evento: null } = novo evento.
  const [editor, setEditor] = useState<{ evento: EventoAgenda | null; chave: number } | null>(null);

  const requisicaoDetalhe = useRef<AbortController | null>(null);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(false);
  useEffect(() => () => requisicaoDetalhe.current?.abort(), []);

  const cancelarDetalhe = () => {
    requisicaoDetalhe.current?.abort();
    requisicaoDetalhe.current = null;
    setCarregandoDetalhe(false);
  };
  const abrirEvento = async (evento: EventoAgenda, editar = false) => {
    cancelarDetalhe();
    const controller = new AbortController();
    requisicaoDetalhe.current = controller;
    if (editar) setEventoAberto(null);
    else setEventoAberto(evento);
    setCarregandoDetalhe(true);
    try {
      const res = await fetch(`/api/sincronizar?escopo=detalhe-evento&id=${encodeURIComponent(evento.id)}`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Falha ao carregar o evento.");
      const detalhes = await res.json() as Pick<EventoAgenda, "requisito" | "localRp" | "detalhes">;
      if (controller.signal.aborted) return;
      const completo = { ...evento, ...detalhes };
      if (editar) setEditor({ evento: completo, chave: Date.now() });
      else setEventoAberto(completo);
    } catch {
      if (!controller.signal.aborted) mostrarToast("Não foi possível carregar os detalhes do evento.", { erro: true });
    } finally {
      if (!controller.signal.aborted) setCarregandoDetalhe(false);
    }
  };
  const fecharEvento = () => {
    cancelarDetalhe();
    setEventoAberto(null);
  };

  const abrirPorTeclado = (e: KeyboardEvent, ev: EventoAgenda) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      void abrirEvento(ev);
    }
  };

  const stAberto = eventoAberto ? statusDoEvento(eventoAberto) : null;

  return (
    <section>
      <div className="ev-head-row">
        <div className="ph">
          <h1>
            <NarutoText>Eventos</NarutoText>
          </h1>
          <p>
            Eventos oficiais, festivais e torneios do servidor. Clique em
            qualquer anúncio para abrir a janela com todos os detalhes.
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            className="btn sm"
            onClick={() => { cancelarDetalhe(); setEditor({ evento: null, chave: Date.now() }); }}
          >
            <SwIcon name="i-plus" />
            <NarutoText>Novo evento</NarutoText>
          </button>
        ) : null}
      </div>

      {eventos.length === 0 ? (
        <div className="empty">
          <b>
            <NarutoText>Nenhum evento marcado</NarutoText>
          </b>
          Quando a staff anunciar um festival ou promoção, ele aparece aqui com
          a contagem regressiva.
        </div>
      ) : (
        <div className="ev-grid-cards" id="eventList">
          {eventos.map((ev, idx) => {
            const st = statusDoEvento(ev);
            const clsCapa = classeCapa(ev, idx);
            const fimMs = ev.fimIso ? new Date(ev.fimIso).getTime() : NaN;
            return (
              <article
                className="evc clickable"
                key={ev.id}
                tabIndex={0}
                role="button"
                aria-label={`Abrir detalhes do evento ${ev.nome}`}
                data-som="ninja_whoosh_rapido"
                onClick={() => void abrirEvento(ev)}
                onKeyDown={(e) => abrirPorTeclado(e, ev)}
              >
                <div className={`band ${clsCapa}`}>
                  {ev.thumbImg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className="band-img"
                      src={ev.thumbImg}
                      alt=""
                      loading="lazy"
                    />
                  ) : null}
                  <span className="k" aria-hidden="true">
                    {kanjiDoEvento(ev)}
                  </span>
                  {isAdmin ? (
                    <button
                      type="button"
                      className="band-edit-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        void abrirEvento(ev, true);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <SwIcon name="i-edit" />
                      <NarutoText>Editar</NarutoText>
                    </button>
                  ) : null}
                </div>
                <div className="bd">
                  <div className="who">
                    <span
                      className={`kind${st === "live" ? " live" : ""}`}
                      style={estiloStatus(st)}
                    >
                      <NarutoText>{labelStatus(st)}</NarutoText>
                    </span>
                    <span>
                      {st === "live" && Number.isFinite(fimMs) ? (
                        <>
                          {ev.faixa}
                          <Countdown alvoMs={fimMs} />
                        </>
                      ) : (
                        ev.faixa
                      )}
                    </span>
                  </div>
                  <h3>
                    <NarutoText>{ev.nome}</NarutoText>
                  </h3>
                  <p>{ev.descricao}</p>
                  <div className="evc-foot">
                    <span className="evc-pill">
                      {ev.recompensa || "Evento oficial"}
                    </span>
                    <span className="evc-cta">Ver detalhes →</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <RaidEventosScroll temEventoAtivo={eventos.some((ev) => ev.ativo)} />

      <ArquivoShinobiArkham />

      {isAdmin && editor ? (
        <EditorEventoStaff
          key={editor.chave}
          evento={editor.evento}
          onFechar={() => setEditor(null)}
        />
      ) : null}

      <BottomSheet
        aberto={Boolean(eventoAberto)}
        tituloId="h-evento-detalhe"
        onFechar={fecharEvento}
      >
        {eventoAberto && stAberto ? (
          <>
            <div
              className={`ev-det-hero band ${classeCapa(eventoAberto, 0)}`}
            >
              {eventoAberto.thumbImg ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="band-img"
                  src={eventoAberto.thumbImg}
                  alt=""
                />
              ) : null}
              <span className="k" aria-hidden="true">
                {kanjiDoEvento(eventoAberto)}
              </span>
            </div>

            <div className="ev-det-meta">
              <span
                className={`kind${stAberto === "live" ? " live" : ""}`}
                style={estiloStatus(stAberto)}
              >
                <NarutoText>{labelStatus(stAberto)}</NarutoText>
              </span>
              <span className="evclock">
                {stAberto === "live" && eventoAberto.fimIso ? (
                  <>
                    {eventoAberto.faixa}
                    <Countdown
                      alvoMs={new Date(eventoAberto.fimIso).getTime()}
                    />
                  </>
                ) : (
                  eventoAberto.faixa
                )}
              </span>
            </div>

            <h2
              id="h-evento-detalhe"
              style={{ fontSize: "1.6rem", margin: "4px 0 8px" }}
            >
              <NarutoText>{eventoAberto.nome}</NarutoText>
            </h2>
            <p className="ev-det-lead">{eventoAberto.descricao}</p>

            {carregandoDetalhe && <p role="status">Carregando detalhes…</p>}
            <div className="ev-det-specs" aria-busy={carregandoDetalhe}>
              <div className="ev-det-spec">
                <small>Recompensa / Benefício</small>
                <b>{eventoAberto.recompensa || "Evento oficial do servidor"}</b>
              </div>
              <div className="ev-det-spec">
                <small>Requisito</small>
                <b>{carregandoDetalhe ? "…" : eventoAberto.requisito || "Aberto a todos os ninjas"}</b>
              </div>
              <div className="ev-det-spec">
                <small>Local no RP</small>
                <b>{carregandoDetalhe ? "…" : eventoAberto.localRp || "Servidor Discord SW3"}</b>
              </div>
              <div className="ev-det-spec">
                <small>Prazo</small>
                <b>
                  {stAberto === "live" && eventoAberto.fimIso
                    ? `Até ${formatarDataBrasilia(new Date(eventoAberto.fimIso))}`
                    : eventoAberto.faixa}
                </b>
              </div>
            </div>

            {eventoAberto.detalhes ? (
              <div className="ev-det-body md-body">
                {eventoAberto.detalhes.split(/\n\s*\n/).map((bloco, i) => (
                  <p key={i}>{bloco}</p>
                ))}
              </div>
            ) : null}

            <div className="acts" style={{ marginTop: 16 }}>
              <button
                type="button"
                className="btn sec"
                onClick={fecharEvento}
              >
                <NarutoText>Fechar</NarutoText>
              </button>
              <Link
                href="/loja"
                className="btn"
                onClick={fecharEvento}
              >
                <NarutoText>Ir para a loja</NarutoText>
              </Link>
            </div>
          </>
        ) : null}
      </BottomSheet>
    </section>
  );
}
