"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { ModalGiro } from "@/components/ModalGiro";
import { GIROS, tipoGiroDoItem, type TipoGiro } from "@/lib/giros";
import { CardStat } from "@/components/CardStat";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import { formatarRyo, RARIDADE_LABEL } from "@/lib/format";
import { completarCadastroAction } from "@/app/perfil/cadastro-actions";

const KANJI_RANK: Record<string, string> = {
  Estudante: "生",
  Genin: "下忍",
  "Chūnin": "中忍",
  "Jōnin": "上忍",
  "Jōnin especial": "特上",
  ANBU: "暗部",
  Sannin: "三忍",
  Kage: "影",
};

const ELEMENTO_META: Record<string, { kanji: string; nome: string }> = {
  fogo: { kanji: "火", nome: "Fogo" },
  agua: { kanji: "水", nome: "Água" },
  terra: { kanji: "土", nome: "Terra" },
  vento: { kanji: "風", nome: "Vento" },
  raio: { kanji: "雷", nome: "Raio" },
};

type AbaPerfil = "inv" | "hist";

export default function PerfilPage() {
  const { usuarioAtual, saldo, saldoStoken, inventario, extrato, autenticado } =
    useApp();
  const [aba, setAba] = useState<AbaPerfil>("inv");
  const [giro, setGiro] = useState<TipoGiro | null>(null);
  const [kekkeiDespertada, setKekkeiDespertada] = useState<{
    nome: string;
    raridade: "comum" | "raro" | "epico" | "lendario";
    imagem?: string;
  } | null>(null);
  const router = useRouter();
  const [nomeCadastro, setNomeCadastro] = useState(usuarioAtual?.nome ?? "");
  const [erroCadastro, setErroCadastro] = useState<string | null>(null);
  const [salvandoCadastro, setSalvandoCadastro] = useState(false);

  if (!autenticado || !usuarioAtual) {
    return (
      <section>
        <div className="ph">
          <h1>
            <NarutoText>Cadastre seu ninja</NarutoText>
          </h1>
          <p>
            Seja o primeiro ninja a se registrar! O cadastro é feito com a sua conta do Discord:
            ela liga você ao saldo, ao inventário e à ficha do Shinobi World 3.
          </p>
        </div>
        <a href="/auth/login?next=/perfil" className="btn">
          <NarutoText>Criar cadastro com Discord</NarutoText>
        </a>
        <p className="note-s" style={{ marginTop: 10 }}>
          Já tem cadastro? O mesmo botão faz o login.
        </p>
      </section>
    );
  }

  const confirmarCadastro = async (e: FormEvent) => {
    e.preventDefault();
    const nome = nomeCadastro.trim();
    if (nome.length < 2 || nome.length > 40) {
      setErroCadastro("O nome do ninja precisa ter de 2 a 40 caracteres.");
      return;
    }
    setSalvandoCadastro(true);
    setErroCadastro(null);
    try {
      const r = await completarCadastroAction({ nome });
      if (!r.ok) {
        setErroCadastro(r.mensagem);
        return;
      }
      router.refresh();
    } catch {
      setErroCadastro("Não foi possível salvar agora. Tente de novo em instantes.");
    } finally {
      setSalvandoCadastro(false);
    }
  };

  const perfil = usuarioAtual;

  const compras = extrato.filter((h) => h.valor < 0);
  const totalItens = inventario.reduce((acc, item) => acc + item.quantidade, 0);

  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Meu ninja</NarutoText>
        </h1>
      </div>

      {perfil.cadastroCompleto === false ? (
        <div className="panel cad-ninja" role="region" aria-labelledby="h-cadastro">
          <h2 id="h-cadastro">
            <NarutoText>Complete seu cadastro</NarutoText>
          </h2>
          <p className="note-s">
            Bem-vindo ao Shinobi World 3! Escolha o nome do seu ninja. Vila, clã, rank e elementos
            são definidos pela staff no RP.
          </p>
          <form onSubmit={confirmarCadastro} noValidate>
            <label htmlFor="cad-nome">
              Nome do ninja
              <input
                id="cad-nome"
                maxLength={40}
                autoComplete="off"
                value={nomeCadastro}
                aria-invalid={erroCadastro ? "true" : undefined}
                aria-describedby={erroCadastro ? "erro-cad-nome" : undefined}
                onChange={(e) => {
                  setNomeCadastro(e.target.value);
                  if (erroCadastro) setErroCadastro(null);
                }}
              />
            </label>
            {erroCadastro ? (
              <span id="erro-cad-nome" className="field-err" role="alert">
                {erroCadastro}
              </span>
            ) : null}
            <button type="submit" className="btn" disabled={salvandoCadastro}>
              <NarutoText>{salvandoCadastro ? "Salvando..." : "Confirmar cadastro"}</NarutoText>
            </button>
          </form>
        </div>
      ) : null}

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
              {KANJI_RANK[perfil.rank] ?? "忍"}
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
              <dd>{perfil.cla ?? "—"}</dd>
            </div>
            <div>
              <dt>Elementos</dt>
              <dd>
                {perfil.elementos && perfil.elementos.length > 0
                  ? perfil.elementos.map((el) => (
                      <span key={el} className={`el el-${el}`}>
                        {ELEMENTO_META[el]?.kanji ?? ""} {ELEMENTO_META[el]?.nome ?? el}
                      </span>
                    ))
                  : "A staff define no RP"}
              </dd>
            </div>
            <div>
              <dt>Missões</dt>
              <dd>
                {perfil.missoesTotal ?? 0} {(perfil.missoesTotal ?? 0) === 1 ? "concluída" : "concluídas"}
              </dd>
            </div>
          </dl>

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

          <form
            action="/auth/logout"
            method="post"
            style={{ padding: "0 16px 16px" }}
          >
            <button type="submit" className="btn sec sm full">
              <NarutoText>Sair da conta</NarutoText>
            </button>
          </form>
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
