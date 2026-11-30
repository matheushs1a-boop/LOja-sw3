"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties } from "react";
import { useApp } from "@/context/AppContext";
import { ModalGiro } from "@/components/ModalGiro";
import { GIROS, tipoGiroDoItem, type TipoGiro } from "@/lib/giros";
import { CardStat } from "@/components/CardStat";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { formatarRyo, RARIDADE_LABEL } from "@/lib/format";

type AbaPerfil = "inv" | "hist";

export default function PerfilPage() {
  const { usuarioAtual, saldo, saldoStoken, inventario, extrato, autenticado, modoSupabase } =
    useApp();
  const [aba, setAba] = useState<AbaPerfil>("inv");
  const [giro, setGiro] = useState<TipoGiro | null>(null);
  const [kekkeiDespertada, setKekkeiDespertada] = useState<{
    nome: string;
    raridade: "comum" | "raro" | "epico" | "lendario";
    imagem?: string;
  } | null>(null);

  if (modoSupabase && (!autenticado || !usuarioAtual)) {
    return (
      <section>
        <div className="ph">
          <h1>
            <NarutoText>Meu ninja</NarutoText>
          </h1>
          <p>
            Entre com o Discord para consultar seu saldo de Ryō, inventário e
            histórico de compras.
          </p>
        </div>
        <a href="/auth/login" className="btn">
          <NarutoText>Entrar com Discord</NarutoText>
        </a>
      </section>
    );
  }

  const perfil = usuarioAtual ?? {
    id: "kaito",
    nome: "Kaito Hayabusa",
    usuario: "@kaito",
    vila: "Vento Cinzento",
    cla: "Hayabusa",
    rank: "Chūnin",
    cargo: "admin" as const,
    ryo: saldo,
    notas: [],
  };

  const compras = extrato.filter((h) => h.valor < 0);
  const totalItens = inventario.reduce((acc, item) => acc + item.quantidade, 0);

  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Meu ninja</NarutoText>
        </h1>
      </div>

      <div className="two">
        <div className="ficha">
          <div className="ficha-head">
            <svg className="emblem" viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="24" r="20" />
              <path d="M24 24a4 4 0 1 1 4 4 8 8 0 1 1-8-8 12 12 0 1 1 12 12" />
            </svg>
            <div>
              <h2>
                <NarutoText>{perfil.nome}</NarutoText>
              </h2>
              <p>{perfil.usuario} no Discord</p>
            </div>
            <span className="rank-stamp" aria-label={`Rank ${perfil.rank}`}>
              中忍
              <small>{perfil.rank}</small>
            </span>
          </div>

          <dl className="ficha-dl">
            <div>
              <dt>Vila</dt>
              <dd>{perfil.vila}</dd>
            </div>
            <div>
              <dt>Clã</dt>
              <dd>{perfil.cla ?? "Hayabusa"}</dd>
            </div>
            <div>
              <dt>Elementos</dt>
              <dd>
                <span className="el el-fogo">火 Fogo</span>
                <span className="el el-vento">風 Vento</span>
              </dd>
            </div>
            <div>
              <dt>Missões</dt>
              <dd>23 concluídas</dd>
            </div>
          </dl>

          <div className="xp">
            <div className="xp-l">
              <span>Rumo a Jōnin</span>
              <span>68%</span>
            </div>
            <div
              className="xp-bar"
              role="progressbar"
              aria-valuenow={68}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progresso para Jōnin"
            >
              <i style={{ width: "68%" }} />
            </div>
          </div>

          <div className="stats">
            <CardStat
              valor={formatarRyo(saldo)}
              rotulo="S Ryō"
              destaque="gold"
              variante="grid"
            />
            <CardStat
              valor={formatarRyo(saldoStoken)}
              rotulo="S Token"
              variante="grid"
            />
            <CardStat valor={totalItens} rotulo="Itens" variante="grid" />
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
              style={{ padding: "0 16px 16px" }}
            >
              <button type="submit" className="btn sec sm full">
                <NarutoText>Sair da conta</NarutoText>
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
              <NarutoText>Inventário</NarutoText>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={aba === "hist"}
              onClick={() => setAba("hist")}
            >
              <NarutoText>Extrato</NarutoText>
            </button>
          </div>

          {aba === "inv" ? (
            <>
              {kekkeiDespertada ? (
                <div
                  className="kg-atual"
                  style={
                    { "--rc": `var(--${kekkeiDespertada.raridade})` } as CSSProperties
                  }
                >
                  {kekkeiDespertada.imagem ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={kekkeiDespertada.imagem}
                      alt={kekkeiDespertada.nome}
                      width={64}
                      height={64}
                    />
                  ) : null}
                  <span>
                    <small>Kekkei Genkai despertada</small>
                    <b>
                      <NarutoText>{kekkeiDespertada.nome}</NarutoText>
                    </b>
                    <span className="kg-rar">
                      {RARIDADE_LABEL[kekkeiDespertada.raridade]}
                    </span>
                  </span>
                </div>
              ) : null}
              {inventario.length > 0 ? (
              <div className="inv">
                {inventario.map((item) => {
                  const tipo = tipoGiroDoItem(item.lethItemId);
                  return (
                  <div
                    className={tipo ? "inv-item inv-item-giro" : "inv-item"}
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
                    {tipo ? (
                      <button type="button" className="btn sm" onClick={() => setGiro(tipo)}>
                        {GIROS[tipo].titulo}
                      </button>
                    ) : null}
                  </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty">
                <b>
                  <NarutoText>Inventário vazio</NarutoText>
                </b>
                <Link href="/loja" className="btn sm" style={{ marginTop: 10 }}>
                  <NarutoText>Ir para a loja</NarutoText>
                </Link>
              </div>
            )}
            </>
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
              <b>
                <NarutoText>Sem movimentações ainda</NarutoText>
              </b>
              Suas compras e recompensas de Ryō aparecerão aqui.
            </div>
          )}
        </div>
      </div>
      {giro ? (
        <ModalGiro
          key={giro}
          tipo={giro}
          quantidade={inventario.find((item) => item.lethItemId === GIROS[giro].item)?.quantidade ?? 0}
          onFechar={() => setGiro(null)}
          onResultado={(opcao) => {
            if (giro === "kekkei") {
              setKekkeiDespertada({
                nome: opcao.nome,
                raridade: opcao.raridade ?? "raro",
                imagem: opcao.imagem,
              });
            }
          }}
        />
      ) : null}
    </section>
  );
}
