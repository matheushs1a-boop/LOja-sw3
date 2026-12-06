"use client";

import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { Countdown } from "@/components/Countdown";
import { NarutoText } from "@/components/NarutoText";
import { RaidEventosScroll } from "@/components/RaidEventosScroll";

export default function EventosPage() {
  const { eventos, cupomAtivo, descontoCupom, aplicarCupom } =
    useApp();
  const [codigo, setCodigo] = useState("");
  const [erroCupom, setErroCupom] = useState<string | null>(null);
  const [validando, setValidando] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidando(true);
    try {
      const res = await aplicarCupom(codigo);
      if (!res.ok) {
        setErroCupom(res.erro ?? "Código inválido.");
        return;
      }
      setErroCupom(null);
      setCodigo("");
    } finally {
      setValidando(false);
    }
  };

  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Eventos</NarutoText>
        </h1>
        <p>Promoções com prazo e cupons liberados pela staff.</p>
      </div>

      <div className="two">
        <div className="ticket">
          <div className="ticket-top">
            <span className="ticket-k" aria-hidden="true">
              券
            </span>
            <div>
              <h2>
                <NarutoText>Usar cupom</NarutoText>
              </h2>
              <p>
                O desconto vale na sua próxima compra enquanto o cupom estiver
                ativo.
              </p>
            </div>
          </div>

          <form className="form" onSubmit={handleSubmit} noValidate>
            <label htmlFor="campo-cupom">
              Código
              <input
                id="campo-cupom"
                placeholder="Ex.: LUARUBRA"
                autoCapitalize="characters"
                maxLength={24}
                value={codigo}
                aria-invalid={erroCupom ? "true" : undefined}
                aria-describedby={erroCupom ? "erro-cupom" : "dica-cupom"}
                onChange={(e) => {
                  setCodigo(e.target.value);
                  if (erroCupom) setErroCupom(null);
                }}
              />
              {erroCupom ? (
                <span id="erro-cupom" className="field-err" role="alert">
                  {erroCupom}
                </span>
              ) : null}
            </label>

            <button className="btn" type="submit" disabled={validando}>
              <NarutoText>
                {validando ? "Validando..." : "Aplicar cupom"}
              </NarutoText>
            </button>

            <p id="dica-cupom" className="note-s">
              {cupomAtivo
                ? `Cupom ${cupomAtivo} ativo: ${descontoCupom}% de desconto na sua próxima compra.`
                : "Informe o código divulgado pela staff no Discord para aplicar na sua próxima compra."}
            </p>
          </form>
        </div>

        <div>
          {eventos.length === 0 ? (
            <div className="empty">
              <b>
                <NarutoText>Nenhum evento marcado</NarutoText>
              </b>
              Quando a staff anunciar um festival ou promoção, ele aparece aqui com a contagem regressiva.
            </div>
          ) : null}
          {eventos.map((ev) => (
            <article className="evc" key={ev.id}>
              <div className={`band${ev.ativo ? "" : " soon"}`}>
                <span className="k" aria-hidden="true">
                  {ev.ativo ? "祭" : "忍"}
                </span>
              </div>
              <div className="bd">
                <div className="who">
                  <span
                    className={`kind${ev.ativo ? " live" : ""}`}
                    style={
                      ev.ativo
                        ? undefined
                        : ({ "--kc": "var(--azul)" } as CSSProperties)
                    }
                  >
                    <NarutoText>
                      {ev.ativo ? "Acontecendo agora" : "Em breve"}
                    </NarutoText>
                  </span>
                  <span>
                    {ev.ativo ? (
                      <>
                        {ev.faixa}
                        <Countdown
                          alvoMs={ev.fimIso ? new Date(ev.fimIso).getTime() : Date.now()}
                        />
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
              </div>
            </article>
          ))}
        </div>
      </div>

      <RaidEventosScroll temEventoAtivo={eventos.some((ev) => ev.ativo)} />
    </section>
  );
}
