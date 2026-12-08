"use client";

import { Sons } from "@/lib/sons";
import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { Vazio } from "@/components/staff/ui";
import { alterarNotaStaff, entregarTodasNotasAction } from "@/app/admin/actions";

const MSG_FALHA_REDE = "Falha de conexão com o servidor. Confira a internet e tente de novo.";

export default function AdminNotasPage() {
  const router = useRouter();
  const { jogadores, alterarStatusNota, adicionarNotaJogador, mostrarToast } = useApp();
  const [ocupado, setOcupado] = useState(false);
  const [novaAberta, setNovaAberta] = useState(false);
  const [jogadorId, setJogadorId] = useState(() => jogadores[0]?.id ?? "");
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [verEntregues, setVerEntregues] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  const notas = jogadores.flatMap((jogador) => jogador.notas.map((nota) => ({ jogador, nota })));
  const pendentes = notas.filter(({ nota }) => nota.status === "pendente");
  const visiveis = verEntregues ? notas.filter(({ nota }) => nota.status !== "pendente") : pendentes;

  const excluir = async (id: number) => {
    if (!window.confirm("Apagar esta nota do jogador?")) return;
    setOcupado(true);
    try {
      const r = await alterarNotaStaff({ id, texto: null });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast("Nota apagada.");
      router.refresh();
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const entregarTodas = async () => {
    if (pendentes.length === 0) return;
    if (
      !window.confirm(
        `Marcar TODAS as ${pendentes.length} entregas pendentes como entregues? Confira se todas já foram entregues no Discord.`,
      )
    )
      return;
    setOcupado(true);
    try {
      const r = await entregarTodasNotasAction();
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return;
      }
      if (r.data.quantidade > 0) Sons.tocar("missao_selo");
      mostrarToast(`${r.data.quantidade} entregas marcadas como concluídas.`);
      router.refresh();
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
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
      if (editandoId !== null) {
        const r = await alterarNotaStaff({ id: editandoId, texto });
        if (!r.ok) return setErro(r.mensagem);
        router.refresh();
        mostrarToast("Nota atualizada.");
        setNovaAberta(false);
        return;
      }
      const r = await adicionarNotaJogador(alvo, texto.trim());
      if (!r.ok) {
        setErro(r.erro ?? "Não foi possível criar a nota.");
        return;
      }
      setTexto("");
      setErro(null);
      setNovaAberta(false);
    } catch {
      setErro(MSG_FALHA_REDE);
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
              setEditandoId(null);
              setJogadorId(jogadores[0]?.id ?? "");
              setTexto("");
              setErro(null);
              setNovaAberta(true);
            }}
          >
            + Nova nota
          </button>
          <button type="button" className="stf-btn sec sm" aria-pressed={verEntregues}
            onClick={() => setVerEntregues(!verEntregues)}>
            {verEntregues ? "Ver pendentes" : "Ver finalizadas"}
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

      {visiveis.length === 0 ? (
        <Vazio titulo={verEntregues ? "Nenhuma nota finalizada" : "Nenhuma entrega pendente"} />
      ) : (
        <ul className="stf-fila">
          {visiveis.map(({ jogador, nota }) => (
            <li key={`${jogador.id}-${nota.id}`} className="stf-caixa stf-nota-card">
              <div className="stf-nota-info">
                <span className="stf-avatar sm" aria-hidden="true">
                  {jogador.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={jogador.avatarUrl} alt="" loading="lazy" decoding="async" />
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
                {nota.notaDbId !== undefined && (
                  <>
                    <button type="button" className="stf-btn sec sm" disabled={ocupado} onClick={() => {
                      setEditandoId(nota.notaDbId ?? null);
                      setJogadorId(jogador.id);
                      setTexto(nota.texto);
                      setErro(null);
                      setNovaAberta(true);
                    }}>Editar</button>
                    <button type="button" className="stf-btn sec sm" disabled={ocupado}
                      onClick={() => void excluir(nota.notaDbId!)}>Apagar</button>
                  </>
                )}
                {nota.status === "pendente" && <button
                  type="button"
                  className="stf-btn sucesso sm"
                  disabled={ocupado}
                  onClick={() =>
                    void alterarStatusNota(jogador.id, nota.id, "feito").catch(() =>
                      mostrarToast(MSG_FALHA_REDE, { erro: true }),
                    )
                  }
                >
                  Marcar como entregue
                </button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <BottomSheet aberto={novaAberta} tituloId="h-nova-nota" onFechar={() => setNovaAberta(false)} className="stf-sheet">
        <form className="stf-form" onSubmit={criarNova} noValidate>
          <h2 id="h-nova-nota" className="stf-h2">
            {editandoId === null ? "Nova nota de entrega" : "Editar nota"}
          </h2>
          <label htmlFor="nn-jog">
            Jogador
            <select id="nn-jog" disabled={editandoId !== null} value={jogadorId} onChange={(e) => setJogadorId(e.target.value)}>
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
              {editandoId === null ? "Criar nota" : "Salvar nota"}
            </button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
