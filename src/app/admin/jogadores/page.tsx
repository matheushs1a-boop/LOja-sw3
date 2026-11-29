"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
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
  const [motivoRyo, setMotivoRyo] = useState("");
  const [erroMotivo, setErroMotivo] = useState<string | null>(null);
  const [enviandoRyo, setEnviandoRyo] = useState(false);

  const [textoNota, setTextoNota] = useState("");
  const [erroNota, setErroNota] = useState<string | null>(null);
  const [enviandoNota, setEnviandoNota] = useState(false);

  const jogadorAtual =
    jogadores.find((j) => j.id === jogadorSelecionadoId) ?? jogadores[0];

  if (!jogadorAtual) {
    return (
      <div className="empty">
        <b>Nenhum jogador cadastrado</b>
        Os perfis aparecerão aqui assim que os ninjas entrarem com o Discord.
      </div>
    );
  }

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
    setErroMotivo(null);
    setMotivoRyo(
      sinal > 0 ? "Recompensa da staff" : "Ajuste removido pela staff",
    );
    setConfirmacaoRyo({
      jogadorId: jogadorAtual.id,
      jogadorNome: jogadorAtual.nome,
      jogadorUsuario: jogadorAtual.usuario,
      saldoAtual: jogadorAtual.ryo,
      quantidade,
      sinal,
    });
  };

  const confirmarAjusteRyo = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirmacaoRyo) return;
    if (motivoRyo.trim().length < 3) {
      setErroMotivo("Escreva um motivo com pelo menos 3 caracteres.");
      return;
    }

    setErroMotivo(null);
    setEnviandoRyo(true);
    try {
      const res = await ajustarRyoComDesfazer(
        confirmacaoRyo.jogadorId,
        confirmacaoRyo.quantidade,
        confirmacaoRyo.sinal,
        motivoRyo.trim(),
      );
      if (!res.ok) {
        setErroMotivo(res.erro ?? "Não foi possível ajustar o saldo.");
        return;
      }
      setValorRyo("");
      setConfirmacaoRyo(null);
    } finally {
      setEnviandoRyo(false);
    }
  };

  const handleSubmitNota = async (e: FormEvent) => {
    e.preventDefault();
    if (textoNota.trim().length < 3) {
      setErroNota("Escreva uma nota com pelo menos 3 caracteres.");
      return;
    }
    setErroNota(null);
    setEnviandoNota(true);
    try {
      const res = await adicionarNotaJogador(jogadorAtual.id, textoNota);
      if (!res.ok) {
        setErroNota(res.erro ?? "Não foi possível criar a nota.");
        return;
      }
      setTextoNota("");
    } finally {
      setEnviandoNota(false);
    }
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
              <h2>
                <NarutoText>{jogadorAtual.nome}</NarutoText>
              </h2>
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
                <NarutoText>Dar</NarutoText>
              </button>
              <button className="btn sec sm" type="submit" data-s="-1">
                <NarutoText>Tirar</NarutoText>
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
                maxLength={300}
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
            <button className="btn sm" type="submit" disabled={enviandoNota}>
              <NarutoText>{enviandoNota ? "Salvando..." : "Anotar"}</NarutoText>
            </button>
          </form>

          <div>
            {jogadorAtual.notas.length > 0 ? (
              jogadorAtual.notas.map((nota) => (
                <NotaPlayer
                  key={nota.id}
                  nota={nota}
                  onAlterarStatus={(notaId, status) =>
                    void alterarStatusNota(jogadorAtual.id, notaId, status)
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
          <form className="form" onSubmit={confirmarAjusteRyo} noValidate>
            <h2 id="confirmarRyoTitulo">
              <NarutoText>Confirmar alteração de Ryō</NarutoText>
            </h2>
            <p className="note-s">
              Revise antes de aplicar. O motivo fica registrado no extrato do
              jogador e na auditoria (você poderá desfazer logo em seguida).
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

            <label htmlFor="campo-motivo-ryo">
              Motivo (obrigatório no banco)
              <input
                id="campo-motivo-ryo"
                maxLength={200}
                placeholder="Ex.: Missão rank B concluída"
                value={motivoRyo}
                aria-invalid={erroMotivo ? "true" : undefined}
                aria-describedby={erroMotivo ? "erro-motivo-ryo" : undefined}
                onChange={(e) => {
                  setMotivoRyo(e.target.value);
                  if (erroMotivo) setErroMotivo(null);
                }}
              />
              {erroMotivo ? (
                <span id="erro-motivo-ryo" className="field-err" role="alert">
                  {erroMotivo}
                </span>
              ) : null}
            </label>

            <div className="acts">
              <button
                type="button"
                className="btn sec"
                onClick={() => setConfirmacaoRyo(null)}
              >
                <NarutoText>Cancelar</NarutoText>
              </button>
              <button
                type="submit"
                className="btn"
                data-focus=""
                disabled={enviandoRyo}
              >
                <NarutoText>
                  {enviandoRyo ? "Aplicando..." : "Confirmar ajuste"}
                </NarutoText>
              </button>
            </div>
          </form>
        ) : null}
      </BottomSheet>
    </>
  );
}
