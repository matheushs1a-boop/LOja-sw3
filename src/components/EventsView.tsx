"use client";

import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useStore } from "@/context/StoreContext";
import { EventCountdown } from "@/components/Countdown";

export function EventsView() {
  const { events, cupom, desconto, applyCoupon } = useStore();
  const [code, setCode] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (applyCoupon(code)) {
      setCode("");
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
          <form className="form" onSubmit={handleSubmit}>
            <label>
              Código
              <input
                placeholder="Ex.: LUARUBRA"
                autoCapitalize="characters"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button className="btn" type="submit">
              Aplicar cupom
            </button>
            <p className="note-s">
              {cupom
                ? `Cupom ${cupom} ativo: ${desconto}% de desconto em toda a loja.`
                : "Códigos de teste: LUARUBRA (10%) e NOVATO (5%)."}
            </p>
          </form>
        </div>

        <div className="panel">
          <h2>Agenda</h2>
          {events.map((ev) => (
            <div className="post" key={ev.id}>
              <div className="who">
                <span
                  className="kind"
                  style={
                    {
                      "--kc": ev.ativo ? "var(--shu)" : "var(--info)",
                    } as CSSProperties
                  }
                >
                  {ev.ativo ? "Acontecendo agora" : "Em breve"}
                </span>
                <span>
                  {ev.ativo ? (
                    <>
                      {ev.faixa}
                      <EventCountdown />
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
