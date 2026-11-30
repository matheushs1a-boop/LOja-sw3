"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { Vazio } from "@/components/staff/ui";
import { entregarTodasNotasAction } from "@/app/admin/actions";

export default function AdminNotasPage() {
  const { modoSupabase, jogadores, alterarStatusNota, adicionarNotaJogador, mostrarToast } = useApp();
  const [ocupado, setOcupado] = useState(false);
  const [novaAberta, setNovaAberta] = useState(false);
  const [jogadorId, setJogadorId] = useState(() => jogadores[0]?.id ?? "");
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  const pendentes = jogadores.flatMap((j) =>
    j.notas
      .filter((n) => n.status === "pendente")
      .map((n) => ({ jogador: j, nota: n })),
  );

  const entregarTodas = async () => {
    if (pendentes.length === 0) return;
    setOcupado(true);
    try {
      if (modoSupabase) {
        const r = await entregarTodasNotasAction();
        if (!r.ok) {
          mostrarToast(r.mensagem, { erro: true });
          return;
        }
        for (const { jogador, nota } of pendentes) {
          await alterarStatusNota(jogador.id, nota.id, "feito");
        }
        mostrarToast(`${r.data.quantidade} entregas marcadas como concluídas.`);
      } else {
        for (const { jogador, nota } of pendentes) {
          await alterarStatusNota(jogador.id, nota.id, "feito");
        }
        mostrarToast(`${pendentes.length} entregas marcadas como concluídas.`);
      }
    } finally {
      setOcupado(false);
    }
  };

  const criarNova = async (e: FormEvent) => {
    e.preventDefault();
    const alvo = jogadorId || jogadores[0]?.id;
    if (!alvo) return setErro("Escolha um jogador.");
    if (texto.trim().length < 3) return setErro("Escreva o conteúdo da nota (mín. 3 caracteres).");
    setOcupado(true);
    try {
      const r = await adicionarNotaJogador(alvo, texto.trim());
      if (!r.ok) {
        setErro(r.erro ?? "Não foi possível criar a nota.");
        return;
      }
      setTexto("");
      setErro(null);
      setNovaAberta(false);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="stf-pilha">
      <div className="stf-sec-cab">
        <p className="stf-meta" style={{ margin: 0 }}>
          Itens comprados na loja e pendências que ainda precisam ser entregues no Discord.
        </p>
        <div className="stf-acoes">
          <button
            type="button"
            className="stf-btn sec sm"
            onClick={() => {
              setJogadorId(jogadores[0]?.id ?? "");
              setTexto("");
              setErro(null);
              setNovaAberta(true);
            }}
          >
            + Nova nota
          </button>
          <button
            type="button"
            className="stf-btn sm"
            disabled={ocupado || pendentes.length === 0}
            onClick={() => void entregarTodas()}
          >
            Marcar todas como entregues
          </button>
        </div>
      </div>

      {pendentes.length === 0 ? (
        <Vazio titulo="Nenhuma entrega pendente">
          Tudo entregue no Discord. Novas compras na loja aparecem aqui automaticamente.
        </Vazio>
      ) : (
        <ul className="stf-fila">
          {pendentes.map(({ jogador, nota }) => (
            <li key={`${jogador.id}-${nota.id}`} className="stf-caixa stf-nota-card">
              <div className="stf-nota-info">
                <span className="stf-avatar sm" aria-hidden="true">
                  {jogador.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={jogador.avatarUrl} alt="" />
                  ) : (
                    jogador.nome.slice(0, 1).toUpperCase()
                  )}
                </span>
                <div>
                  <b>{nota.texto}</b>
                  <p className="stf-meta" style={{ margin: "2px 0 0" }}>
                    Para{" "}
                    <Link href={`/admin/jogadores?j=${encodeURIComponent(jogador.id)}`} className="stf-link">
                      {jogador.nome}
                    </Link>{" "}
                    ({jogador.usuario}) · {nota.alteradoEm}
                  </p>
                </div>
              </div>
              <div className="stf-acoes">
                <button
                  type="button"
                  className="stf-btn sucesso sm"
                  disabled={ocupado}
                  onClick={() => void alterarStatusNota(jogador.id, nota.id, "feito")}
                >
                  Marcar como entregue
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <BottomSheet aberto={novaAberta} tituloId="h-nova-nota" onFechar={() => setNovaAberta(false)} className="stf-sheet">
        <form className="stf-form" onSubmit={criarNova} noValidate>
          <h2 id="h-nova-nota" className="stf-h2">
            Nova nota de entrega
          </h2>
          <label htmlFor="nn-jog">
            Jogador
            <select id="nn-jog" value={jogadorId} onChange={(e) => setJogadorId(e.target.value)}>
              {jogadores.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.nome} ({j.usuario})
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="nn-txt">
            Descrição da entrega
            <textarea
              id="nn-txt"
              rows={3}
              data-focus=""
              maxLength={300}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                setErro(null);
              }}
              placeholder="Ex.: Entregar Pergaminho de Selamento no canal #entregas"
            />
          </label>
          {erro ? (
            <p className="field-err" role="alert">
              {erro}
            </p>
          ) : null}
          <div className="stf-acoes">
            <button type="button" className="stf-btn sec" onClick={() => setNovaAberta(false)}>
              Cancelar
            </button>
            <button type="submit" className="stf-btn" disabled={ocupado}>
              Criar nota
            </button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
