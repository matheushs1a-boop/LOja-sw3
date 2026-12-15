"use client";

import { useState } from "react";
import { MoedaRyoBot } from "@/components/MoedaRyo";
import { NarutoText } from "@/components/NarutoText";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import { meuHistoricoRyoBot, type MovimentoRyoBot } from "@/app/perfil/ryo-historico-actions";

/** Movimentações da moeda Ryō do bot no site (compras na Loja de Ryō e ajustes da staff). Só carrega ao abrir. */
export function HistoricoRyoBot() {
  const [linhas, setLinhas] = useState<MovimentoRyoBot[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const abrir = async () => {
    if (carregando) return;
    setCarregando(true);
    setErro(null);
    try {
      const r = await meuHistoricoRyoBot();
      if (r.ok) setLinhas(r.data);
      else setErro(r.mensagem);
    } catch {
      setErro("Falha de conexão. Tente de novo.");
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="hist-ryo-bot" style={{ marginTop: 18 }}>
      <h3 style={{ display: "flex", alignItems: "center", gap: 8, margin: "0 0 8px" }}>
        <MoedaRyoBot /> <NarutoText>Ryō do bot</NarutoText>
      </h3>
      {linhas === null ? (
        <>
          <button type="button" className="btn sec sm" onClick={() => void abrir()} disabled={carregando}>
            <NarutoText>{carregando ? "Carregando…" : "Ver movimentações de Ryō"}</NarutoText>
          </button>
          {erro ? (
            <p className="field-err" role="alert" style={{ marginTop: 8 }}>
              {erro}
            </p>
          ) : null}
        </>
      ) : linhas.length === 0 ? (
        <div className="empty">
          Nenhuma movimentação de Ryō pelo site ainda. Compras feitas no Discord aparecem no <code>!historico</code> do bot.
        </div>
      ) : (
        <div className="rows">
          {linhas.map((l) => (
            <div className="row" key={l.id}>
              <span className="t">
                <b>{l.descricao}</b>
                <small>{formatarDataBrasilia(l.quando)}</small>
              </span>
              <span className={`v ${l.valor > 0 ? "plus" : "minus"}`} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                {l.valor > 0 ? "+" : "−"}
                <MoedaRyoBot />
                {formatarRyo(Math.abs(l.valor))}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
