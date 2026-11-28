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
  const { usuarioAtual, saldo, inventario, extrato, autenticado, modoSupabase } =
    useApp();
  const [aba, setAba] = useState<AbaPerfil>("inv");

  if (modoSupabase && (!autenticado || !usuarioAtual)) {
    return (
      <section>
        <div className="ph">
          <h1>Meu ninja</h1>
          <p>
            Entre com o Discord para consultar seu saldo de Ryō, inventário e
            histórico de compras.
          </p>
        </div>
        <a href="/auth/login" className="btn">
          Entrar com Discord
        </a>
      </section>
    );
  }

  const perfil = usuarioAtual ?? {
    id: "kaito",
    nome: "Kaito Hayabusa",
    usuario: "@kaito",
    vila: "Vila do Vento Cinzento",
    rank: "Chūnin",
    cargo: "admin" as const,
    ryo: saldo,
    notas: [],
  };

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
              {perfil.nome.charAt(0).toUpperCase()}
            </span>
            <div>
              <h2>{perfil.nome}</h2>
              <p>
                {perfil.usuario}, {perfil.vila}
              </p>
              <p>{perfil.rank}</p>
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

          {modoSupabase ? (
            <form
              action="/auth/logout"
              method="post"
              style={{ marginTop: 14 }}
            >
              <button type="submit" className="btn sec sm full">
                Sair da conta
              </button>
            </form>
          ) : null}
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
          ) : extrato.length > 0 ? (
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
          ) : (
            <div className="empty">
              <b>Sem movimentações ainda</b>
              Suas compras e recompensas de Ryō aparecerão aqui.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
