"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NotaPlayer } from "@/components/NotaPlayer";
import { Selo } from "@/components/staff/ui";
import {
  ajustarItemJogador,
  ajustarRyo,
  alterarNotaStaff,
  cancelarMissaoJogador,
  carregarDetalheJogador,
  definirCargoStaff,
  definirTimerMissaoJogador,
  ocultarTransacaoStaff,
  salvarAnotacaoJogador,
  salvarFichaCombateJogador,
} from "@/app/admin/actions";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import type { CargoUsuario, DetalheJogadorStaff, JogadorPerfil, MissaoTipo, TimerMissaoJogador } from "@/types";

const TIPO_MISSAO_LABEL: Record<MissaoTipo, string> = {
  diaria: "Diária",
  intermediaria: "Tridiária",
  avancada: "Semanal",
};

function isoParaCampoLocal(iso: string | null, padraoMs: number): string {
  const ms = iso ? Date.parse(iso) : NaN;
  const d = new Date(Number.isFinite(ms) ? ms : padraoMs);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatarRestante(iso: string): string {
  const ms = Math.max(0, Date.parse(iso) - Date.now());
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (d > 0) return `${d}d ${String(h).padStart(2, "0")}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}min`;
  return `${Math.max(1, m)}min`;
}

type Modo = null | "dar" | "retirar" | "nota" | "dar-item" | "retirar-item";

interface Pendente {
  tipo: "moeda" | "item";
  moeda?: "sryo" | "s_token";
  sinal: 1 | -1;
  quantidade: number;
  motivo: string;
  itemId?: number;
}

export function PainelJogador({ jogador, onFechar }: { jogador: JogadorPerfil | null; onFechar: () => void }) {
  const router = useRouter();
  const {
    itens,
    usuarioAtual,
    ajustarRyoComDesfazer,
    adicionarNotaJogador,
    alterarStatusNota,
    mostrarToast,
  } = useApp();
  const ehDono = usuarioAtual?.cargo === "dono";

  const [detalhe, setDetalhe] = useState<DetalheJogadorStaff | null>(null);
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>(null);
  const [moeda, setMoeda] = useState<"sryo" | "s_token">("sryo");
  const [qtd, setQtd] = useState("");
  const [motivo, setMotivo] = useState("");
  const [itemId, setItemId] = useState("");
  const [texto, setTexto] = useState("");
  const [editandoNotaId, setEditandoNotaId] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState<Pendente | null>(null);
  const [enviando, setEnviando] = useState(false);

  const [hpBase, setHpBase] = useState("100");
  const [chBase, setChBase] = useState("100");
  const [esBase, setEsBase] = useState("0");
  const [obsInterna, setObsInterna] = useState("");
  const [salvandoExtra, setSalvandoExtra] = useState(false);
  const [cargoNovo, setCargoNovo] = useState<CargoUsuario>(jogador?.cargo ?? "jogador");
  const [timerEditando, setTimerEditando] = useState<{ missaoId: number; local: string } | null>(null);
  const [salvandoTimer, setSalvandoTimer] = useState(false);

  const recarregar = useCallback(async () => {
    if (!jogador) return;
    const r = await carregarDetalheJogador(jogador.id);
    if (r.ok) {
      setDetalhe(r.data);
      setHpBase(String(r.data.fichaBase?.hpMax ?? 100));
      setChBase(String(r.data.fichaBase?.chakraMax ?? 100));
      setEsBase(String(r.data.fichaBase?.escudoMax ?? 0));
      setObsInterna(r.data.anotacaoInterna ?? "");
      setErroDetalhe(null);
    } else setErroDetalhe(r.mensagem);
  }, [jogador]);

  useEffect(() => {
    setModo(null);
    setPendente(null);
    setErro(null);
    setDetalhe(null);
    setEditandoNotaId(null);
    setTimerEditando(null);
    setCargoNovo(jogador?.cargo ?? "jogador");
    void recarregar();
  }, [jogador?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!jogador) return null;
  const pend = jogador.notas.filter((n) => n.status === "pendente").length;

  const abrirModo = (m: Modo, itemPreSelecionado?: number) => {
    setModo(m);
    setPendente(null);
    setErro(null);
    setEditandoNotaId(null);
    setQtd("");
    setMoeda("sryo");
    setMotivo(
      m === "dar"
        ? "Recompensa da staff"
        : m === "retirar"
          ? "Ajuste removido pela staff"
          : m === "dar-item"
            ? "Entregue pela staff"
            : m === "retirar-item"
              ? "Removido pela staff"
              : "",
    );
    if (itemPreSelecionado !== undefined) {
      setItemId(String(itemPreSelecionado));
    } else if (m === "retirar-item") {
      setItemId(detalhe?.inventario[0] ? String(detalhe.inventario[0].itemId) : (itens[0] ? String(itens[0].id) : ""));
    } else {
      setItemId(itens[0] ? String(itens[0].id) : "");
    }
    setTexto("");
  };

  const revisar = (e: FormEvent) => {
    e.preventDefault();
    const n = parseInt(qtd, 10);
    if (!Number.isFinite(n) || n <= 0) return setErro("Digite uma quantidade maior que zero.");
    if (motivo.trim().length < 3) return setErro("Escreva o motivo (mínimo 3 caracteres). Ele vai para a auditoria.");
    if (modo === "retirar") {
      const saldoAtual = moeda === "s_token" ? jogador.stoken : jogador.ryo;
      const nomeMoeda = moeda === "s_token" ? "S Token" : "S Ryō";
      if (n > saldoAtual) return setErro(`${jogador.nome} tem só ${formatarRyo(saldoAtual)} ${nomeMoeda}.`);
    }
    if (modo === "dar-item" || modo === "retirar-item") {
      if (!itemId) return setErro("Escolha um item.");
      if (n > 999) return setErro("Ajuste no máximo 999 de uma vez.");
      if (modo === "retirar-item") {
        const atual = detalhe?.inventario.find((i) => i.itemId === Number(itemId))?.quantidade ?? 0;
        if (n > atual) return setErro(`${jogador.nome} possui apenas ${atual}× desse item.`);
      }
    }
    setErro(null);
    setPendente({
      tipo: modo === "dar-item" || modo === "retirar-item" ? "item" : "moeda",
      moeda,
      sinal: modo === "retirar" || modo === "retirar-item" ? -1 : 1,
      quantidade: n,
      motivo: motivo.trim(),
      itemId: modo === "dar-item" || modo === "retirar-item" ? Number(itemId) : undefined,
    });
  };

  const confirmar = async () => {
    if (!pendente) return;
    setEnviando(true);
    try {
      if (pendente.tipo === "moeda") {
        if (pendente.moeda === "s_token") {
          const r = await ajustarRyo({
            jogadorId: jogador.id,
            valor: pendente.sinal * pendente.quantidade,
            motivo: pendente.motivo,
            moeda: "s_token",
          });
          if (!r.ok) return setErro(r.mensagem);
          mostrarToast(
            `${pendente.sinal > 0 ? "+" : "−"}${formatarRyo(pendente.quantidade)} S Token para ${jogador.usuario}`,
          );
          router.refresh();
          void recarregar();
        } else {
          const r = await ajustarRyoComDesfazer(jogador.id, pendente.quantidade, pendente.sinal, pendente.motivo);
          if (!r.ok) return setErro(r.erro ?? "Não foi possível ajustar o saldo.");
          void recarregar();
        }
      } else {
        const item = itens.find((i) => i.id === pendente.itemId);
        const r = await ajustarItemJogador({
          jogadorId: jogador.id,
          itemId: pendente.itemId,
          quantidade: pendente.sinal * pendente.quantidade,
          motivo: pendente.motivo,
        });
        if (!r.ok) return setErro(r.mensagem);
        mostrarToast(
          pendente.sinal > 0
            ? `Você deu ${pendente.quantidade}× ${item?.nome ?? "item"} para ${jogador.usuario}`
            : `Você retirou ${pendente.quantidade}× ${item?.nome ?? "item"} de ${jogador.usuario}`,
        );
        void recarregar();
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
      if (editandoNotaId !== null) {
        const r = await alterarNotaStaff({ id: editandoNotaId, texto: texto.trim() });
        if (!r.ok) return setErro(r.mensagem);
        mostrarToast("Nota atualizada.");
        router.refresh();
        setModo(null);
        setEditandoNotaId(null);
        return;
      }
      const r = await adicionarNotaJogador(jogador.id, texto);
      if (!r.ok) return setErro(r.erro ?? "Não foi possível criar a nota.");
      setModo(null);
    } finally {
      setEnviando(false);
    }
  };

  const apagarNota = async (notaDbId: number) => {
    if (!window.confirm("Apagar esta nota do jogador?")) return;
    setEnviando(true);
    try {
      const r = await alterarNotaStaff({ id: notaDbId, texto: null });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast("Nota apagada.");
      router.refresh();
    } finally {
      setEnviando(false);
    }
  };

  const salvarCargo = async () => {
    if (cargoNovo === jogador.cargo) return;
    if (!window.confirm(`Alterar o cargo de ${jogador.nome} para “${cargoNovo}”?`)) return;
    setSalvandoExtra(true);
    try {
      const r = await definirCargoStaff({ jogadorId: jogador.id, cargo: cargoNovo });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(`Cargo de ${jogador.nome} atualizado para ${cargoNovo}.`);
      router.refresh();
    } finally {
      setSalvandoExtra(false);
    }
  };

  const aplicarTimerMissao = async (missao: TimerMissaoJogador, disponivelEmIso: string | null) => {
    setSalvandoTimer(true);
    try {
      const r = await definirTimerMissaoJogador({
        jogadorId: jogador.id,
        missaoId: missao.missaoId,
        disponivelEmIso,
      });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(
        disponivelEmIso
          ? `Timer individual de “${missao.titulo}” definido para ${jogador.nome}.`
          : `Timer de “${missao.titulo}” zerado para ${jogador.nome}.`,
      );
      setTimerEditando(null);
      await recarregar();
    } finally {
      setSalvandoTimer(false);
    }
  };

  const cancelarEmAndamento = async (comRecarga: boolean) => {
    setSalvandoTimer(true);
    try {
      const r = await cancelarMissaoJogador({ jogadorId: jogador.id, comRecarga });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(
        comRecarga
          ? `Missão em andamento de ${jogador.nome} cancelada com recarga.`
          : `Missão em andamento de ${jogador.nome} liberada sem recarga.`,
      );
      await recarregar();
    } finally {
      setSalvandoTimer(false);
    }
  };

  const itemPend = pendente?.itemId ? itens.find((i) => i.id === pendente.itemId) : null;
  const qtdAtualItem = pendente?.itemId
    ? (detalhe?.inventario.find((i) => i.itemId === pendente.itemId)?.quantidade ?? 0)
    : 0;
  const saldoBaseMoeda = pendente?.moeda === "s_token" ? jogador.stoken : jogador.ryo;
  const rotuloMoedaPend = pendente?.moeda === "s_token" ? "S Token" : "S Ryō";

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
        <span>Saldos</span>
        <b className="num">
          {formatarRyo(jogador.ryo)} S Ryō · {formatarRyo(jogador.stoken)} S Token
        </b>
      </div>

      <div className="stf-acoes stf-acoes-rapidas" role="group" aria-label="Ações rápidas">
        <button type="button" className="stf-btn sm" aria-pressed={modo === "dar"} onClick={() => abrirModo("dar")}>
          Dar saldo
        </button>
        <button type="button" className="stf-btn sec sm" aria-pressed={modo === "retirar"} onClick={() => abrirModo("retirar")}>
          Retirar saldo
        </button>
        <button type="button" className="stf-btn sec sm" aria-pressed={modo === "dar-item"} onClick={() => abrirModo("dar-item")}>
          Dar item
        </button>
        <button type="button" className="stf-btn sec sm" aria-pressed={modo === "retirar-item"} onClick={() => abrirModo("retirar-item")}>
          Retirar item
        </button>
        <button type="button" className="stf-btn sec sm" aria-pressed={modo === "nota"} onClick={() => abrirModo("nota")}>
          Criar nota
        </button>
        <Link href={`/ninja/${encodeURIComponent(jogador.id)}`} className="stf-btn sec sm" onClick={onFechar}>
          Ver / editar ficha
        </Link>
      </div>

      {modo && modo !== "nota" && !pendente ? (
        <form className="stf-form stf-caixa" onSubmit={revisar} noValidate>
          {modo === "dar" || modo === "retirar" ? (
            <label htmlFor="pj-moeda">
              Moeda
              <select
                id="pj-moeda"
                value={moeda}
                onChange={(e) => setMoeda(e.target.value as "sryo" | "s_token")}
              >
                <option value="sryo">S Ryō (atual: {formatarRyo(jogador.ryo)})</option>
                <option value="s_token">S Token (atual: {formatarRyo(jogador.stoken)})</option>
              </select>
            </label>
          ) : (
            <label htmlFor="pj-item">
              Item
              <select id="pj-item" value={itemId} onChange={(e) => setItemId(e.target.value)}>
                {(modo === "retirar-item" && detalhe?.inventario.length
                  ? detalhe.inventario.map((i) => ({ id: i.itemId, nome: `${i.nome} (${i.quantidade}×)` }))
                  : itens
                ).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label htmlFor="pj-qtd">
            {modo === "dar-item"
              ? "Quantidade para dar"
              : modo === "retirar-item"
                ? "Quantidade para retirar"
                : modo === "dar"
                  ? `Quanto dar (${moeda === "s_token" ? "S Token" : "S Ryō"})`
                  : `Quanto retirar (${moeda === "s_token" ? "S Token" : "S Ryō"})`}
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
            {pendente.tipo === "moeda"
              ? `${pendente.sinal > 0 ? "Dar" : "Retirar"} ${formatarRyo(pendente.quantidade)} ${rotuloMoedaPend} ${pendente.sinal > 0 ? "para" : "de"} ${jogador.nome}`
              : `${pendente.sinal > 0 ? "Dar" : "Retirar"} ${pendente.quantidade}× ${itemPend?.nome ?? "item"} ${pendente.sinal > 0 ? "para" : "de"} ${jogador.nome}`}
          </p>
          <p className="stf-antes-depois num">
            {pendente.tipo === "moeda" ? (
              <>
                <span>{formatarRyo(saldoBaseMoeda)}</span> →{" "}
                <b>{formatarRyo(saldoBaseMoeda + pendente.sinal * pendente.quantidade)}</b> {rotuloMoedaPend}
              </>
            ) : (
              <>
                <span>{qtdAtualItem}</span> →{" "}
                <b>{Math.max(0, qtdAtualItem + pendente.sinal * pendente.quantidade)}</b> no inventário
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
            {editandoNotaId !== null ? "Editar nota" : "Nova nota"}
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
            <button
              type="button"
              className="stf-btn sec sm"
              onClick={() => {
                setModo(null);
                setEditandoNotaId(null);
              }}
            >
              Cancelar
            </button>
            <button type="submit" className="stf-btn sm" disabled={enviando}>
              {editandoNotaId !== null ? "Salvar nota" : "Criar nota"}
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
            <div key={n.id} style={{ display: "grid", gap: 6, marginBottom: 8 }}>
              <NotaPlayer nota={n} onAlterarStatus={(id, st) => void alterarStatusNota(jogador.id, id, st)} />
              {n.notaDbId !== undefined ? (
                <div className="stf-acoes">
                  <button
                    type="button"
                    className="stf-btn sec sm"
                    disabled={enviando}
                    onClick={() => {
                      setModo("nota");
                      setEditandoNotaId(n.notaDbId ?? null);
                      setTexto(n.texto);
                      setErro(null);
                    }}
                  >
                    Editar nota
                  </button>
                  <button
                    type="button"
                    className="stf-btn perigo sm"
                    disabled={enviando}
                    onClick={() => void apagarNota(n.notaDbId!)}
                  >
                    Apagar nota
                  </button>
                </div>
              ) : null}
            </div>
          ))
        ) : (
          <p className="stf-meta">Sem notas. Use “Criar nota” para registrar uma entrega.</p>
        )}
      </section>

      <section className="stf-sec" aria-labelledby="pj-timers">
        <h3 id="pj-timers" className="stf-h3">
          Timers de missões (individual)
        </h3>
        <p className="stf-meta" style={{ marginTop: 2 }}>
          Cada jogador tem o próprio timer independente. Ajuste ou zere abaixo apenas para {jogador.nome}.
        </p>
        {!detalhe ? (
          <p className="stf-meta">Carregando…</p>
        ) : detalhe.timersMissoes && detalhe.timersMissoes.length > 0 ? (
          <ul className="stf-lista" style={{ marginTop: 8 }}>
            {detalhe.timersMissoes.map((tm) => {
              const aberto = timerEditando?.missaoId === tm.missaoId;
              return (
                <li key={tm.missaoId} style={{ display: "grid", gap: 6, alignItems: "stretch" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span>
                      <b>{tm.titulo}</b>{" "}
                      <small>
                        ({TIPO_MISSAO_LABEL[tm.tipo]} · Rank {tm.rank})
                      </small>
                      <small style={{ display: "block" }}>
                        {tm.estado === "em_andamento"
                          ? "Em andamento agora"
                          : tm.disponivelEm
                            ? `${tm.estado === "aguardando" ? "Aguardando avaliação · " : ""}Volta em ${formatarRestante(tm.disponivelEm)} (${formatarDataBrasilia(tm.disponivelEm)})`
                            : "Disponível agora"}
                      </small>
                    </span>
                    <span className="stf-acoes">
                      {tm.estado === "em_andamento" ? (
                        <>
                          <button
                            type="button"
                            className="stf-btn sec sm"
                            disabled={salvandoTimer}
                            onClick={() => void cancelarEmAndamento(false)}
                          >
                            Destravar
                          </button>
                          <button
                            type="button"
                            className="stf-btn sec sm"
                            disabled={salvandoTimer}
                            onClick={() => void cancelarEmAndamento(true)}
                          >
                            Cancelar c/ recarga
                          </button>
                        </>
                      ) : (
                        <>
                          {tm.disponivelEm ? (
                            <button
                              type="button"
                              className="stf-btn sucesso sm"
                              disabled={salvandoTimer}
                              onClick={() => void aplicarTimerMissao(tm, null)}
                            >
                              Zerar timer
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="stf-btn sec sm"
                            disabled={salvandoTimer}
                            onClick={() =>
                              setTimerEditando(
                                aberto
                                  ? null
                                  : {
                                      missaoId: tm.missaoId,
                                      local: isoParaCampoLocal(tm.disponivelEm, Date.now() + 24 * 3_600_000),
                                    },
                              )
                            }
                          >
                            {aberto ? "Fechar" : tm.disponivelEm ? "Ajustar" : "Definir timer"}
                          </button>
                        </>
                      )}
                    </span>
                  </div>

                  {aberto && timerEditando ? (
                    <div className="stf-caixa" style={{ display: "grid", gap: 8 }}>
                      <div className="stf-acoes">
                        {[
                          { rotulo: "+1h", horas: 1 },
                          { rotulo: "+6h", horas: 6 },
                          { rotulo: "+24h", horas: 24 },
                          { rotulo: "+3d", horas: 72 },
                          { rotulo: "+7d", horas: 168 },
                        ].map((p) => (
                          <button
                            key={p.rotulo}
                            type="button"
                            className="stf-btn sec sm"
                            disabled={salvandoTimer}
                            onClick={() =>
                              void aplicarTimerMissao(
                                tm,
                                new Date(Date.now() + p.horas * 3_600_000).toISOString(),
                              )
                            }
                          >
                            {p.rotulo}
                          </button>
                        ))}
                      </div>
                      <div className="stf-acoes">
                        <input
                          type="datetime-local"
                          aria-label={`Novo prazo de ${tm.titulo}`}
                          value={timerEditando.local}
                          onChange={(e) =>
                            setTimerEditando({ missaoId: tm.missaoId, local: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="stf-btn sm"
                          disabled={salvandoTimer}
                          onClick={() => {
                            const ms = Date.parse(timerEditando.local);
                            if (!Number.isFinite(ms)) {
                              mostrarToast("Escolha uma data e hora válidas.", { erro: true });
                              return;
                            }
                            void aplicarTimerMissao(tm, new Date(ms).toISOString());
                          }}
                        >
                          Salvar prazo
                        </button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="stf-meta">Nenhuma missão ativa cadastrada.</p>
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
                <button
                  type="button"
                  className="stf-btn sec sm"
                  onClick={() => abrirModo("retirar-item", i.itemId)}
                >
                  Retirar
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="stf-meta">Inventário vazio.</p>
        )}
      </section>

      {ehDono ? (
        <section className="stf-sec" aria-labelledby="pj-cargo">
          <h3 id="pj-cargo" className="stf-h3">
            Cargo no site (Dono)
          </h3>
          <div className="stf-acoes" style={{ marginTop: 8 }}>
            <select
              aria-label="Cargo do jogador"
              value={cargoNovo}
              onChange={(e) => setCargoNovo(e.target.value as CargoUsuario)}
            >
              <option value="jogador">Jogador</option>
              <option value="admin">Admin / Staff</option>
              <option value="dono">Dono</option>
            </select>
            <button
              type="button"
              className="stf-btn sec sm"
              disabled={salvandoExtra || cargoNovo === jogador.cargo}
              onClick={() => void salvarCargo()}
            >
              Salvar cargo
            </button>
          </div>
        </section>
      ) : null}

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
                const r = await salvarFichaCombateJogador({
                  jogadorId: jogador.id,
                  hpMax: hpN,
                  chakraMax: chN,
                  escudoMax: esN,
                });
                if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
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
                const r = await salvarAnotacaoJogador({ jogadorId: jogador.id, texto: obsInterna });
                if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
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
                <button type="button" className="stf-btn sec sm" onClick={async () => {
                  if (!window.confirm("Remover esta linha do extrato? O saldo e a compra serão preservados.")) return;
                  const r = await ocultarTransacaoStaff(t.id);
                  if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
                  setDetalhe((prev) => prev && { ...prev, extrato: prev.extrato.filter((linha) => linha.id !== t.id) });
                  mostrarToast("Linha removida do extrato.");
                }}>Remover do extrato</button>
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
