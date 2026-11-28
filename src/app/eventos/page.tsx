"use client";

import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { Countdown } from "@/components/Countdown";

export default function EventosPage() {
  const { eventos, cupomAtivo, descontoCupom, eventoFimMs, aplicarCupom } =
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
        <h1>Eventos</h1>
        <p>Promoções com prazo e cupons liberados pela staff.</p>
      </div>

      <div className="two">
        <div className="panel">
          <h2>Usar cupom</h2>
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
              {validando ? "Validando..." : "Aplicar cupom"}
            </button>

            <p id="dica-cupom" className="note-s">
              {cupomAtivo
                ? `Cupom ${cupomAtivo} ativo: ${descontoCupom}% de desconto em toda a loja.`
                : "Códigos de teste: LUARUBRA (10%) e NOVATO (5%)."}
            </p>
          </form>
        </div>

        <div className="panel">
          <h2>Agenda</h2>
          {eventos.map((ev) => (
            <div className="post" key={ev.id}>
              <div className="who">
                <span
                  className={`kind${ev.ativo ? " live" : ""}`}
                  style={
                    ev.ativo
                      ? undefined
                      : ({ "--kc": "var(--info)" } as CSSProperties)
                  }
                >
                  {ev.ativo ? "Acontecendo agora" : "Em breve"}
                </span>
                <span>
                  {ev.ativo ? (
                    <>
                      {ev.faixa}
                      <Countdown
                        alvoMs={
                          ev.fimIso ? new Date(ev.fimIso).getTime() : eventoFimMs
                        }
                      />
                    </>
                  ) : (
                    ev.faixa
                  )}
                </span>
              </div>
              <h3>{ev.nome}</h3>
              <p>{ev.descricao}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
