"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NotaPlayer } from "@/components/NotaPlayer";
import { Selo } from "@/components/staff/ui";
import {
  ajustarItemJogador,
  carregarDetalheJogador,
  salvarAnotacaoJogador,
  salvarFichaCombateJogador,
} from "@/app/admin/actions";
import { formatarRyo } from "@/lib/format";
import { MOCK_EXTRATO, MOCK_INVENTARIO, MOCK_USUARIO_ATUAL_ID } from "@/lib/mock";
import { MOCK_MAXIMOS } from "@/lib/mock-staff";
import type { DetalheJogadorStaff, JogadorPerfil } from "@/types";

type Modo = null | "dar" | "retirar" | "nota" | "item";

interface Pendente {
  tipo: "ryo" | "item";
  sinal: 1 | -1;
  quantidade: number;
  motivo: string;
  itemId?: number;
}

function detalheMock(j: JogadorPerfil): DetalheJogadorStaff {
  const proprio = j.id === MOCK_USUARIO_ATUAL_ID;
  const base = MOCK_MAXIMOS[j.id] ?? { hpMax: 100, chakraMax: 100, escudoMax: 0 };
  return {
    inventario: proprio ? MOCK_INVENTARIO.map((i, n) => ({ itemId: n + 1, nome: i.nome, quantidade: i.quantidade })) : [],
    extrato: proprio ? MOCK_EXTRATO : [],
    maximos: MOCK_MAXIMOS[j.id] ?? null,
    fichaBase: base,
    anotacaoInterna: "",
  };
}

export function PainelJogador({ jogador, onFechar }: { jogador: JogadorPerfil | null; onFechar: () => void }) {
  const { modoSupabase, itens, ajustarRyoComDesfazer, adicionarNotaJogador, alterarStatusNota, mostrarToast } = useApp();
  const [detalhe, setDetalhe] = useState<DetalheJogadorStaff | null>(null);
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>(null);
  const [qtd, setQtd] = useState("");
  const [motivo, setMotivo] = useState("");
  const [itemId, setItemId] = useState("");
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState<Pendente | null>(null);
  const [enviando, setEnviando] = useState(false);

  const [hpBase, setHpBase] = useState("100");
  const [chBase, setChBase] = useState("100");
  const [esBase, setEsBase] = useState("0");
  const [obsInterna, setObsInterna] = useState("");
  const [salvandoExtra, setSalvandoExtra] = useState(false);

  const recarregar = useCallback(async () => {
    if (!jogador) return;
    if (!modoSupabase) {
      const d = detalheMock(jogador);
      setDetalhe(d);
      setHpBase(String(d.fichaBase?.hpMax ?? 100));
      setChBase(String(d.fichaBase?.chakraMax ?? 100));
      setEsBase(String(d.fichaBase?.escudoMax ?? 0));
      setObsInterna(d.anotacaoInterna ?? "");
      return;
    }
    const r = await carregarDetalheJogador(jogador.id);
    if (r.ok) {
      setDetalhe(r.data);
      setHpBase(String(r.data.fichaBase?.hpMax ?? 100));
      setChBase(String(r.data.fichaBase?.chakraMax ?? 100));
      setEsBase(String(r.data.fichaBase?.escudoMax ?? 0));
      setObsInterna(r.data.anotacaoInterna ?? "");
      setErroDetalhe(null);
    } else setErroDetalhe(r.mensagem);
  }, [jogador, modoSupabase]);

  useEffect(() => {
    setModo(null);
    setPendente(null);
    setErro(null);
    setDetalhe(null);
    void recarregar();
  }, [jogador?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!jogador) return null;
  const pend = jogador.notas.filter((n) => n.status === "pendente").length;

  const abrirModo = (m: Modo) => {
    setModo(m);
    setPendente(null);
    setErro(null);
    setQtd("");
    setMotivo(m === "dar" ? "Recompensa da staff" : m === "retirar" ? "Ajuste removido pela staff" : m === "item" ? "Entregue pela staff" : "");
    setItemId(itens[0] ? String(itens[0].id) : "");
    setTexto("");
  };

  const revisar = (e: FormEvent) => {
    e.preventDefault();
    const n = parseInt(qtd, 10);
    if (!Number.isFinite(n) || n <= 0) return setErro("Digite uma quantidade maior que zero.");
    if (motivo.trim().length < 3) return setErro("Escreva o motivo (mínimo 3 caracteres). Ele vai para a auditoria.");
    if (modo === "retirar" && n > jogador.ryo) return setErro(`${jogador.nome} tem só ${formatarRyo(jogador.ryo)} S Ryō.`);
    if (modo === "item") {
      if (!itemId) return setErro("Escolha um item.");
      if (n > 999) return setErro("Dê no máximo 999 de uma vez.");
    }
    setErro(null);
    setPendente({
      tipo: modo === "item" ? "item" : "ryo",
      sinal: modo === "retirar" ? -1 : 1,
      quantidade: n,
      motivo: motivo.trim(),
      itemId: modo === "item" ? Number(itemId) : undefined,
    });
  };

  const confirmar = async () => {
    if (!pendente) return;
    setEnviando(true);
    try {
      if (pendente.tipo === "ryo") {
        const r = await ajustarRyoComDesfazer(jogador.id, pendente.quantidade, pendente.sinal, pendente.motivo);
        if (!r.ok) return setErro(r.erro ?? "Não foi possível ajustar o saldo.");
        if (modoSupabase) void recarregar();
      } else {
        const item = itens.find((i) => i.id === pendente.itemId);
        if (modoSupabase) {
          const r = await ajustarItemJogador({
            jogadorId: jogador.id,
            itemId: pendente.itemId,
            quantidade: pendente.quantidade,
            motivo: pendente.motivo,
          });
          if (!r.ok) return setErro(r.mensagem);
        } else {
          setDetalhe((d) => {
            if (!d) return d;
            const ja = d.inventario.find((i) => i.itemId === pendente.itemId);
            return {
              ...d,
              inventario: ja
                ? d.inventario.map((i) => (i.itemId === pendente.itemId ? { ...i, quantidade: i.quantidade + pendente.quantidade } : i))
                : [...d.inventario, { itemId: pendente.itemId!, nome: item?.nome ?? "Item", quantidade: pendente.quantidade }],
            };
          });
        }
        mostrarToast(`Você deu ${pendente.quantidade}× ${item?.nome ?? "item"} para ${jogador.usuario}`);
        if (modoSupabase) void recarregar();
      }
      setModo(null);
      setPendente(null);
    } finally {
      setEnviando(false);
    }
  };

  const salvarNota = async (e: FormEvent) => {
    e.preventDefault();
    if (texto.trim().length < 3) return setErro("Escreva uma nota com pelo menos 3 caracteres.");
    setEnviando(true);
    try {
      const r = await adicionarNotaJogador(jogador.id, texto);
      if (!r.ok) return setErro(r.erro ?? "Não foi possível criar a nota.");
      setModo(null);
    } finally {
      setEnviando(false);
    }
  };

  const itemPend = pendente?.itemId ? itens.find((i) => i.id === pendente.itemId) : null;
  const qtdAtualItem = pendente?.itemId ? (detalhe?.inventario.find((i) => i.itemId === pendente.itemId)?.quantidade ?? 0) : 0;

  return (
    <BottomSheet aberto={Boolean(jogador)} tituloId="pj-titulo" onFechar={onFechar} variante="gaveta">
      <div className="stf-gaveta-cab">
        <div className="stf-avatar" aria-hidden="true">
          {jogador.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={jogador.avatarUrl} alt="" />
          ) : (
            jogador.nome.slice(0, 1)
          )}
        </div>
        <div>
          <h2 id="pj-titulo" className="stf-gaveta-t">
            {jogador.nome}
          </h2>
          <p className="stf-meta">
            {jogador.usuario}, {jogador.rank}, {jogador.vila}
            {jogador.cargo !== "jogador" ? (
              <>
                {" "}
                <Selo tom="info">{jogador.cargo === "dono" ? "Dono" : "Staff"}</Selo>
              </>
            ) : null}
          </p>
        </div>
        <button type="button" className="stf-fechar" onClick={onFechar} aria-label="Fechar painel">
          ×
        </button>
      </div>

      <div className="stf-saldo">
        <span>Saldo</span>
        <b className="num">{formatarRyo(jogador.ryo)} S Ryō</b>
      </div>

      <div className="stf-acoes stf-acoes-rapidas" role="group" aria-label="Ações rápidas">
        <button type="button" className="stf-btn sm" aria-pressed={modo === "dar"} onClick={() => abrirModo("dar")}>
          Dar S Ryō
        </button>
        <button type="button" className="stf-btn sec sm" aria-pressed={modo === "retirar"} onClick={() => abrirModo("retirar")}>
          Retirar S Ryō
        </button>
        <button type="button" className="stf-btn sec sm" aria-pressed={modo === "nota"} onClick={() => abrirModo("nota")}>
          Criar nota
        </button>
        <button type="button" className="stf-btn sec sm" aria-pressed={modo === "item"} onClick={() => abrirModo("item")}>
          Dar item
        </button>
      </div>

      {modo && modo !== "nota" && !pendente ? (
        <form className="stf-form stf-caixa" onSubmit={revisar} noValidate>
          {modo === "item" ? (
            <label htmlFor="pj-item">
              Item
              <select id="pj-item" value={itemId} onChange={(e) => setItemId(e.target.value)}>
                {itens.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label htmlFor="pj-qtd">
            {modo === "item" ? "Quantidade" : modo === "dar" ? "Quanto dar (S Ryō)" : "Quanto retirar (S Ryō)"}
            <input id="pj-qtd" data-focus="" type="number" inputMode="numeric" min={1} value={qtd} onChange={(e) => setQtd(e.target.value)} />
          </label>
          <label htmlFor="pj-motivo">
            Motivo (obrigatório, vai para a auditoria)
            <input id="pj-motivo" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </label>
          {erro ? (
            <p className="field-err" role="alert">
              {erro}
            </p>
          ) : null}
          <div className="stf-acoes">
            <button type="button" className="stf-btn sec sm" onClick={() => setModo(null)}>
              Cancelar
            </button>
            <button type="submit" className="stf-btn sm">
              Revisar
            </button>
          </div>
        </form>
      ) : null}

      {pendente ? (
        <div className="stf-caixa stf-confirma" role="region" aria-label="Confirmar alteração">
          <p className="stf-confirma-t">
            {pendente.tipo === "ryo"
              ? `${pendente.sinal > 0 ? "Dar" : "Retirar"} ${formatarRyo(pendente.quantidade)} S Ryō ${pendente.sinal > 0 ? "para" : "de"} ${jogador.nome}`
              : `Dar ${pendente.quantidade}× ${itemPend?.nome ?? "item"} para ${jogador.nome}`}
          </p>
          <p className="stf-antes-depois num">
            {pendente.tipo === "ryo" ? (
              <>
                <span>{formatarRyo(jogador.ryo)}</span> → <b>{formatarRyo(jogador.ryo + pendente.sinal * pendente.quantidade)}</b> S Ryō
              </>
            ) : (
              <>
                <span>{qtdAtualItem}</span> → <b>{qtdAtualItem + pendente.quantidade}</b> no inventário
              </>
            )}
          </p>
          <p className="stf-meta">Motivo: {pendente.motivo}</p>
          {erro ? (
            <p className="field-err" role="alert">
              {erro}
            </p>
          ) : null}
          <div className="stf-acoes">
            <button type="button" className="stf-btn sec sm" onClick={() => setPendente(null)}>
              Voltar
            </button>
            <button type="button" className="stf-btn sm" data-focus="" disabled={enviando} onClick={() => void confirmar()}>
              {enviando ? "Aplicando…" : "Confirmar ajuste"}
            </button>
          </div>
        </div>
      ) : null}

      {modo === "nota" ? (
        <form className="stf-form stf-caixa" onSubmit={salvarNota} noValidate>
          <label htmlFor="pj-nota">
            Nova nota
            <input
              id="pj-nota"
              data-focus=""
              maxLength={300}
              placeholder="Ex.: entregar a kunai no RP"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
          {erro ? (
            <p className="field-err" role="alert">
              {erro}
            </p>
          ) : null}
          <div className="stf-acoes">
            <button type="button" className="stf-btn sec sm" onClick={() => setModo(null)}>
              Cancelar
            </button>
            <button type="submit" className="stf-btn sm" disabled={enviando}>
              Criar nota
            </button>
          </div>
        </form>
      ) : null}

      {erroDetalhe ? (
        <p className="field-err" role="alert">
          {erroDetalhe}
        </p>
      ) : null}

      <section className="stf-sec" aria-labelledby="pj-notas">
        <h3 id="pj-notas" className="stf-h3">
          Notas {pend > 0 ? <span className="stf-contador alerta">{pend}</span> : null}
        </h3>
        {jogador.notas.length ? (
          jogador.notas.map((n) => (
            <NotaPlayer key={n.id} nota={n} onAlterarStatus={(id, st) => void alterarStatusNota(jogador.id, id, st)} />
          ))
        ) : (
          <p className="stf-meta">Sem notas. Use “Criar nota” para registrar uma entrega.</p>
        )}
      </section>

      <section className="stf-sec" aria-labelledby="pj-inv">
        <h3 id="pj-inv" className="stf-h3">
          Inventário
        </h3>
        {!detalhe ? (
          <p className="stf-meta">Carregando…</p>
        ) : detalhe.inventario.length ? (
          <ul className="stf-lista">
            {detalhe.inventario.map((i) => (
              <li key={i.itemId}>
                <span>{i.nome}</span>
                <b className="num">{i.quantidade}×</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="stf-meta">Inventário vazio.</p>
        )}
      </section>

      <section className="stf-sec" aria-labelledby="pj-ficha">
        <h3 id="pj-ficha" className="stf-h3">
          Ficha base de combate
        </h3>
        <div className="stf-form-linha" style={{ marginTop: 8 }}>
          <label htmlFor="pj-hp-max">
            HP máx.
            <input id="pj-hp-max" type="number" min={1} value={hpBase} onChange={(e) => setHpBase(e.target.value)} />
          </label>
          <label htmlFor="pj-ch-max">
            Chakra máx.
            <input id="pj-ch-max" type="number" min={0} value={chBase} onChange={(e) => setChBase(e.target.value)} />
          </label>
          <label htmlFor="pj-es-max">
            Escudo máx.
            <input id="pj-es-max" type="number" min={0} value={esBase} onChange={(e) => setEsBase(e.target.value)} />
          </label>
        </div>
        <div className="stf-acoes" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="stf-btn sec sm"
            disabled={salvandoExtra}
            onClick={async () => {
              const hpN = Math.max(1, parseInt(hpBase, 10) || 100);
              const chN = Math.max(0, parseInt(chBase, 10) || 0);
              const esN = Math.max(0, parseInt(esBase, 10) || 0);
              setSalvandoExtra(true);
              try {
                if (modoSupabase) {
                  const r = await salvarFichaCombateJogador({
                    jogadorId: jogador.id,
                    hpMax: hpN,
                    chakraMax: chN,
                    escudoMax: esN,
                  });
                  if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
                } else {
                  MOCK_MAXIMOS[jogador.id] = { hpMax: hpN, chakraMax: chN, escudoMax: esN };
                }
                setHpBase(String(hpN));
                setChBase(String(chN));
                setEsBase(String(esN));
                mostrarToast("Ficha base de combate salva.");
              } finally {
                setSalvandoExtra(false);
              }
            }}
          >
            Salvar ficha
          </button>
          <span className="stf-meta">Vale a partir do próximo combate.</span>
        </div>

        {detalhe?.maximos ? (
          <p className="stf-meta" style={{ marginTop: 8 }}>
            Status lido do bot Iro: HP {detalhe.maximos.hpMax ?? "—"} · Chakra {detalhe.maximos.chakraMax ?? "—"} · Defesa {detalhe.maximos.escudoMax ?? 0}.
          </p>
        ) : null}
      </section>

      <section className="stf-sec" aria-labelledby="pj-obs">
        <h3 id="pj-obs" className="stf-h3">
          Anotações internas da staff
        </h3>
        <textarea
          aria-label="Anotações internas da staff"
          rows={3}
          maxLength={2000}
          value={obsInterna}
          onChange={(e) => setObsInterna(e.target.value)}
          placeholder="Visível apenas para a staff (nunca aparece para jogadores)"
          style={{ width: "100%", marginTop: 6 }}
        />
        <div className="stf-acoes" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="stf-btn sec sm"
            disabled={salvandoExtra}
            onClick={async () => {
              setSalvandoExtra(true);
              try {
                if (modoSupabase) {
                  const r = await salvarAnotacaoJogador({ jogadorId: jogador.id, texto: obsInterna });
                  if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
                }
                mostrarToast("Anotação interna salva.");
              } finally {
                setSalvandoExtra(false);
              }
            }}
          >
            Salvar anotação
          </button>
        </div>
      </section>

      <section className="stf-sec" aria-labelledby="pj-hist">
        <h3 id="pj-hist" className="stf-h3">
          Histórico de saldo
        </h3>
        {!detalhe ? (
          <p className="stf-meta">Carregando…</p>
        ) : detalhe.extrato.length ? (
          <ul className="stf-lista">
            {detalhe.extrato.map((t) => (
              <li key={t.id}>
                <span>
                  {t.descricao}
                  <small>{t.data}</small>
                </span>
                <b className={`num ${t.valor < 0 ? "neg" : "pos"}`}>
                  {t.valor > 0 ? "+" : "−"}
                  {formatarRyo(Math.abs(t.valor))}
                </b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="stf-meta">Nenhuma movimentação registrada.</p>
        )}
      </section>
    </BottomSheet>
  );
}
