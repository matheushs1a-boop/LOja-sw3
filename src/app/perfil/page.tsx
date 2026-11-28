"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";
import { useApp } from "@/context/AppContext";
import { CardStat } from "@/components/CardStat";
import { SwIcon } from "@/components/Icons";
import { formatarRyo } from "@/lib/format";

type AbaPerfil = "inv" | "hist";

export default function PerfilPage() {
  const { usuarioAtual, saldo, inventario, extrato } = useApp();
  const [aba, setAba] = useState<AbaPerfil>("inv");

  const compras = extrato.filter((h) => h.valor < 0);
  const totalItens = inventario.reduce((acc, item) => acc + item.quantidade, 0);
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
              {usuarioAtual.nome.charAt(0).toUpperCase()}
            </span>
            <div>
              <h2>{usuarioAtual.nome}</h2>
              <p>
                {usuarioAtual.usuario}, {usuarioAtual.vila}
              </p>
              <p>{usuarioAtual.rank}</p>
            </div>
          </div>

          <div className="stats">
            <CardStat
              valor={formatarRyo(saldo)}
              rotulo="Ryō disponíveis"
              destaque="gold"
              variante="grid"
            />
            <CardStat valor={totalItens} rotulo="Itens" variante="grid" />
            <CardStat
              valor={formatarRyo(totalGasto)}
              rotulo="Ryō gastos"
              variante="grid"
            />
            <CardStat
              valor={compras.length}
              rotulo="Compras"
              variante="grid"
            />
          </div>
        </div>

        <div className="panel">
          <div className="tabs" role="tablist" aria-label="Abas do perfil">
            <button
              type="button"
              role="tab"
              aria-selected={aba === "inv"}
              onClick={() => setAba("inv")}
            >
              Inventário
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={aba === "hist"}
              onClick={() => setAba("hist")}
            >
              Extrato
            </button>
          </div>

          {aba === "inv" ? (
            inventario.length > 0 ? (
              <div className="inv">
                {inventario.map((item) => (
                  <div
                    className="inv-item"
                    key={item.id}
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
                <Link href="/loja" className="btn sm" style={{ marginTop: 10 }}>
                  Ir para a loja
                </Link>
              </div>
            )
          ) : (
            <div className="rows">
              {extrato.map((row) => (
                <div className="row" key={row.id}>
                  <span className="t">
                    <b>{row.descricao}</b>
                    <small>{row.data}</small>
                  </span>
                  <span className={`v ${row.valor > 0 ? "plus" : "minus"}`}>
                    {row.valor > 0 ? "+" : "−"}
                    {formatarRyo(Math.abs(row.valor))}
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
