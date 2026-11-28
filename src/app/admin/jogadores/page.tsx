"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NotaPlayer } from "@/components/NotaPlayer";
import { formatarRyo } from "@/lib/format";

interface ConfirmacaoRyo {
  jogadorId: string;
  jogadorNome: string;
  jogadorUsuario: string;
  saldoAtual: number;
  quantidade: number;
  sinal: 1 | -1;
}

export default function AdminJogadoresPage() {
  const {
    jogadores,
    ajustarRyoComDesfazer,
    adicionarNotaJogador,
    alterarStatusNota,
  } = useApp();

  const [jogadorSelecionadoId, setJogadorSelecionadoId] = useState(
    jogadores[0]?.id ?? "kaito",
  );
  const [valorRyo, setValorRyo] = useState("");
  const [erroRyo, setErroRyo] = useState<string | null>(null);
  const [confirmacaoRyo, setConfirmacaoRyo] = useState<ConfirmacaoRyo | null>(
    null,
  );

  const [textoNota, setTextoNota] = useState("");
  const [erroNota, setErroNota] = useState<string | null>(null);

  const jogadorAtual =
    jogadores.find((j) => j.id === jogadorSelecionadoId) ?? jogadores[0];

  const handleSubmitRyo = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement | null;
    const sinal: 1 | -1 = submitter?.dataset.s === "-1" ? -1 : 1;
    const quantidade = parseInt(valorRyo, 10);

    if (!Number.isFinite(quantidade) || quantidade <= 0) {
      setErroRyo("Digite uma quantidade de Ryō maior que zero.");
      return;
    }

    if (sinal < 0 && jogadorAtual.ryo < quantidade) {
      setErroRyo(
        `${jogadorAtual.nome.split(" ")[0]} tem só 両 ${formatarRyo(jogadorAtual.ryo)}.`,
      );
      return;
    }

    setErroRyo(null);
    setConfirmacaoRyo({
      jogadorId: jogadorAtual.id,
      jogadorNome: jogadorAtual.nome,
      jogadorUsuario: jogadorAtual.usuario,
      saldoAtual: jogadorAtual.ryo,
      quantidade,
      sinal,
    });
  };

  const confirmarAjusteRyo = () => {
    if (!confirmacaoRyo) return;
    ajustarRyoComDesfazer(
      confirmacaoRyo.jogadorId,
      confirmacaoRyo.quantidade,
      confirmacaoRyo.sinal,
    );
    setValorRyo("");
    setConfirmacaoRyo(null);
  };

  const handleSubmitNota = (e: FormEvent) => {
    e.preventDefault();
    if (!textoNota.trim()) {
      setErroNota("Escreva o texto da nota antes de anotar.");
      return;
    }
    setErroNota(null);
    adicionarNotaJogador(jogadorAtual.id, textoNota);
    setTextoNota("");
  };

  const novoSaldoPrevisto = confirmacaoRyo
    ? confirmacaoRyo.saldoAtual +
      confirmacaoRyo.sinal * confirmacaoRyo.quantidade
    : 0;

  return (
    <>
      <div className="players">
        <div className="plist" role="group" aria-label="Jogadores">
          {jogadores.map((player) => {
            const pendentes = player.notas.filter(
              (n) => n.status === "pendente",
            ).length;
            return (
              <button
                key={player.id}
                type="button"
                className="pbtn"
                aria-pressed={player.id === jogadorAtual.id}
                onClick={() => {
                  setJogadorSelecionadoId(player.id);
                  setErroRyo(null);
                  setErroNota(null);
                }}
              >
                <span>
                  {player.nome}
                  <small>
                    {player.usuario}, 両 {formatarRyo(player.ryo)}
                  </small>
                </span>
                {pendentes > 0 ? (
                  <span className="badge" aria-label={`${pendentes} pendentes`}>
                    {pendentes}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div>
          <div className="ph2">
            <div>
              <h2>{jogadorAtual.nome}</h2>
              <p className="note-s">
                {jogadorAtual.usuario} · {jogadorAtual.vila} ·{" "}
                {jogadorAtual.rank}
              </p>
            </div>

            <form
              className="ryo-adj"
              onSubmit={handleSubmitRyo}
              noValidate
              aria-label="Ajustar Ryō do jogador"
            >
              <div>
                <label className="sr" htmlFor="campo-ryo-ajuste">
                  Quantidade de Ryō
                </label>
                <input
                  id="campo-ryo-ajuste"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder="Ryō"
                  value={valorRyo}
                  aria-invalid={erroRyo ? "true" : undefined}
                  aria-describedby={erroRyo ? "erro-ryo-ajuste" : undefined}
                  onChange={(e) => {
                    setValorRyo(e.target.value);
                    if (erroRyo) setErroRyo(null);
                  }}
                />
                {erroRyo ? (
                  <p id="erro-ryo-ajuste" className="field-err" role="alert">
                    {erroRyo}
                  </p>
                ) : null}
              </div>

              <button className="btn sm" type="submit" data-s="1">
                Dar
              </button>
              <button className="btn sec sm" type="submit" data-s="-1">
                Tirar
              </button>
            </form>
          </div>

          <form className="addnote" onSubmit={handleSubmitNota} noValidate>
            <div className="field-wrap">
              <label className="sr" htmlFor="campo-nova-nota">
                Nova nota
              </label>
              <input
                id="campo-nova-nota"
                placeholder="Nova nota, ex.: entregar a kunai no RP"
                value={textoNota}
                aria-invalid={erroNota ? "true" : undefined}
                aria-describedby={erroNota ? "erro-nova-nota" : undefined}
                onChange={(e) => {
                  setTextoNota(e.target.value);
                  if (erroNota) setErroNota(null);
                }}
              />
              {erroNota ? (
                <p id="erro-nova-nota" className="field-err" role="alert">
                  {erroNota}
                </p>
              ) : null}
            </div>
            <button className="btn sm" type="submit">
              Anotar
            </button>
          </form>

          <div>
            {jogadorAtual.notas.length > 0 ? (
              jogadorAtual.notas.map((nota) => (
                <NotaPlayer
                  key={nota.id}
                  nota={nota}
                  onAlterarStatus={(notaId, status) =>
                    alterarStatusNota(jogadorAtual.id, notaId, status)
                  }
                />
              ))
            ) : (
              <div className="empty">
                <b>Sem notas para {jogadorAtual.nome.split(" ")[0]}</b>
                Use o campo acima para registrar uma entrega ou tarefa.
              </div>
            )}
          </div>
        </div>
      </div>

      <BottomSheet
        aberto={confirmacaoRyo !== null}
        tituloId="confirmarRyoTitulo"
        onFechar={() => setConfirmacaoRyo(null)}
      >
        {confirmacaoRyo ? (
          <>
            <h2 id="confirmarRyoTitulo" style={{ marginBottom: 6 }}>
              Confirmar alteração de Ryō
            </h2>
            <p className="note-s" style={{ marginBottom: 14 }}>
              Revise antes de aplicar. Você poderá desfazer logo em seguida pelo
              aviso na tela.
            </p>

            <dl className="ledger">
              <div>
                <dt>Jogador</dt>
                <dd>
                  {confirmacaoRyo.jogadorNome} ({confirmacaoRyo.jogadorUsuario})
                </dd>
              </div>
              <div>
                <dt>Operação</dt>
                <dd className={confirmacaoRyo.sinal > 0 ? "ok" : "neg"}>
                  {confirmacaoRyo.sinal > 0 ? "Dar" : "Tirar"} 両{" "}
                  {formatarRyo(confirmacaoRyo.quantidade)}
                </dd>
              </div>
              <div>
                <dt>Saldo atual</dt>
                <dd>両 {formatarRyo(confirmacaoRyo.saldoAtual)}</dd>
              </div>
              <div>
                <dt>Saldo depois</dt>
                <dd className="ok">両 {formatarRyo(novoSaldoPrevisto)}</dd>
              </div>
            </dl>

            <div className="acts">
              <button
                type="button"
                className="btn sec"
                onClick={() => setConfirmacaoRyo(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn"
                data-focus=""
                onClick={confirmarAjusteRyo}
              >
                Confirmar ajuste
              </button>
            </div>
          </>
        ) : null}
      </BottomSheet>
    </>
  );
}
