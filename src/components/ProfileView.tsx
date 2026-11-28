"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";
import { useStore } from "@/context/StoreContext";
import { SwIcon } from "@/components/Icons";
import { formatRyo } from "@/lib/format";

type ProfileTab = "inv" | "hist";

export function ProfileView() {
  const { saldo, inv, hist } = useStore();
  const [tab, setTab] = useState<ProfileTab>("inv");

  const compras = hist.filter((h) => h.valor < 0);
  const totalItens = inv.reduce((acc, item) => acc + item.quantidade, 0);
  const totalGasto = compras.reduce((acc, item) => acc - item.valor, 0);

  return (
    <section>
      <div className="ph">
        <h1>Meu ninja</h1>
      </div>

      <div className="two">
        <div className="panel">
          <div className="card-ninja">
            <span className="big" aria-hidden="true">
              K
            </span>
            <div>
              <h2>Kaito Hayabusa</h2>
              <p>@kaito, Vila do Vento Cinzento</p>
              <p>Chūnin</p>
            </div>
          </div>

          <div className="stats">
            <div>
              <b className="gold">{formatRyo(saldo)}</b>
              <small>Ryō disponíveis</small>
            </div>
            <div>
              <b>{totalItens}</b>
              <small>Itens</small>
            </div>
            <div>
              <b>{formatRyo(totalGasto)}</b>
              <small>Ryō gastos</small>
            </div>
            <div>
              <b>{compras.length}</b>
              <small>Compras</small>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="tabs" role="tablist" aria-label="Abas do perfil">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "inv"}
              onClick={() => setTab("inv")}
            >
              Inventário
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "hist"}
              onClick={() => setTab("hist")}
            >
              Extrato
            </button>
          </div>

          {tab === "inv" ? (
            inv.length > 0 ? (
              <div className="inv">
                {inv.map((item) => (
                  <div
                    className="inv-item"
                    key={item.nome}
                    style={
                      { "--rc": `var(--${item.raridade})` } as CSSProperties
                    }
                  >
                    <SwIcon name={item.icone} className="" />
                    <span>
                      {item.nome}
                      <small>
                        {item.quantidade}{" "}
                        {item.quantidade > 1 ? "unidades" : "unidade"}
                      </small>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty">
                <b>Inventário vazio</b>
                <Link href="/" className="btn sm" style={{ marginTop: 10 }}>
                  Ir para a loja
                </Link>
              </div>
            )
          ) : (
            <div className="rows">
              {hist.map((row) => (
                <div className="row" key={row.id}>
                  <span className="t">
                    <b>{row.descricao}</b>
                    <small>{row.data}</small>
                  </span>
                  <span className={`v ${row.valor > 0 ? "plus" : "minus"}`}>
                    {row.valor > 0 ? "+" : "−"}
                    {formatRyo(Math.abs(row.valor))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
