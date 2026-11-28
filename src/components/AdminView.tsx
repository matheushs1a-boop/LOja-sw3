"use client";

import Link from "next/link";
import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useStore } from "@/context/StoreContext";
import { SwIcon } from "@/components/Icons";
import { ItemEditorSheet } from "@/components/ItemEditorSheet";
import { formatRyo, NOTE_STATUS_META, RARITY_LABEL } from "@/lib/format";
import type { NoteStatus, ShopItem } from "@/types/sw3";

type AdminTab = "aJog" | "aItens" | "aLog";

export function AdminView() {
  const {
    isAdmin,
    vendas,
    pendingNotesCount,
    players,
    items,
    log,
    adjustPlayerRyo,
    addPlayerNote,
    updateNoteStatus,
  } = useStore();

  const [tab, setTab] = useState<AdminTab>("aJog");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("kaito");
  const [ryoAmount, setRyoAmount] = useState("");
  const [noteText, setNoteText] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ShopItem | null>(null);

  if (!isAdmin) {
    return (
      <section>
        <div className="ph">
          <h1>Área restrita à staff</h1>
          <p>
            Apenas cargos de admin ou dono acessam este painel. No servidor de
            produção, esta rota também é bloqueada no backend.
          </p>
        </div>
        <Link href="/" className="btn sm">
          Voltar para a loja
        </Link>
      </section>
    );
  }

  const totalRyoPlayers = players.reduce((acc, p) => acc + p.ryo, 0);
  const selectedPlayer =
    players.find((p) => p.id === selectedPlayerId) ?? players[0];

  const handleRyoAdjust = (sign: 1 | -1) => {
    const val = parseInt(ryoAmount, 10);
    if (adjustPlayerRyo(selectedPlayer.id, val, sign)) {
      setRyoAmount("");
    }
  };

  const handleRyoSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement | null;
    const sign: 1 | -1 = submitter?.dataset.s === "-1" ? -1 : 1;
    handleRyoAdjust(sign);
  };

  const handleNoteSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (addPlayerNote(selectedPlayer.id, noteText)) {
      setNoteText("");
    }
  };

  return (
    <section>
      <div className="ph">
        <h1>Staff</h1>
        <p>Jogadores, notas de entrega, itens e histórico de ações.</p>
      </div>

      <div className="kpis">
        <div>
          <b>{vendas}</b>
          <small>Vendas hoje</small>
        </div>
        <div className="warn">
          <b>{pendingNotesCount}</b>
          <small>Notas pendentes</small>
        </div>
        <div>
          <b>{formatRyo(totalRyoPlayers)}</b>
          <small>Ryō com jogadores</small>
        </div>
        <div>
          <b>{players.length}</b>
          <small>Jogadores</small>
        </div>
      </div>

      <div className="panel">
        <div className="tabs" role="tablist" aria-label="Seções da staff">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "aJog"}
            onClick={() => setTab("aJog")}
          >
            Jogadores e notas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "aItens"}
            onClick={() => setTab("aItens")}
          >
            Itens
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "aLog"}
            onClick={() => setTab("aLog")}
          >
            Histórico
          </button>
        </div>

        {tab === "aJog" && (
          <div className="players">
            <div className="plist" role="group" aria-label="Jogadores">
              {players.map((player) => {
                const pending = player.notas.filter(
                  (n) => n.status === "pendente",
                ).length;
                return (
                  <button
                    key={player.id}
                    type="button"
                    className="pbtn"
                    aria-pressed={player.id === selectedPlayer.id}
                    onClick={() => setSelectedPlayerId(player.id)}
                  >
                    <span>
                      {player.nome}
                      <small>
                        {player.usuario}, 両 {formatRyo(player.ryo)}
                      </small>
                    </span>
                    {pending > 0 ? (
                      <span
                        className="badge"
                        aria-label={`${pending} pendentes`}
                      >
                        {pending}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div>
              <div className="ph2">
                <h2>{selectedPlayer.nome}</h2>
                <form className="ryo-adj" onSubmit={handleRyoSubmit}>
                  <label className="sr" htmlFor="ryoVal">
                    Quantidade de Ryō
                  </label>
                  <input
                    id="ryoVal"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    placeholder="Ryō"
                    value={ryoAmount}
                    onChange={(e) => setRyoAmount(e.target.value)}
                  />
                  <button className="btn sm" type="submit" data-s="1">
                    Dar
                  </button>
                  <button className="btn sec sm" type="submit" data-s="-1">
                    Tirar
                  </button>
                </form>
              </div>

              <form className="addnote" onSubmit={handleNoteSubmit}>
                <label className="sr" htmlFor="nTxt">
                  Nova nota
                </label>
                <input
                  id="nTxt"
                  placeholder="Nova nota, ex.: entregar a kunai no RP"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                />
                <button className="btn sm" type="submit">
                  Anotar
                </button>
              </form>

              <div>
                {selectedPlayer.notas.length > 0 ? (
                  selectedPlayer.notas.map((note) => (
                    <div
                      className="note"
                      key={note.id}
                      style={
                        {
                          "--sc": NOTE_STATUS_META[note.status].color,
                        } as CSSProperties
                      }
                    >
                      <p>{note.texto}</p>
                      <small>
                        {note.status === "pendente"
                          ? "Criada"
                          : `Marcada como ${NOTE_STATUS_META[note.status].label.toLowerCase()}`}{" "}
                        por {note.alteradoPor}, {note.alteradoEm}
                      </small>
                      <div
                        className="status"
                        role="group"
                        aria-label="Status da nota"
                      >
                        {(
                          Object.entries(NOTE_STATUS_META) as [
                            NoteStatus,
                            {
                              label: string;
                              shortClass: "p" | "f" | "g";
                              color: string;
                            },
                          ][]
                        ).map(([st, meta]) => (
                          <button
                            key={st}
                            type="button"
                            className={meta.shortClass}
                            aria-pressed={note.status === st}
                            onClick={() =>
                              updateNoteStatus(selectedPlayer.id, note.id, st)
                            }
                          >
                            {meta.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="empty">
                    <b>Sem notas para {selectedPlayer.nome.split(" ")[0]}</b>
                    Use o campo acima para registrar uma entrega ou tarefa.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "aItens" && (
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                marginBottom: 4,
              }}
            >
              <p className="note-s">Toque em um item para editar.</p>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setEditingItem(null);
                  setEditorOpen(true);
                }}
              >
                Novo item
              </button>
            </div>

            <div>
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="irow"
                  style={
                    { "--rc": `var(--${item.raridade})` } as CSSProperties
                  }
                  onClick={() => {
                    setEditingItem(item);
                    setEditorOpen(true);
                  }}
                >
                  <span className="ic">
                    <SwIcon name={item.icone} className="i" />
                  </span>
                  <span>
                    <b>{item.nome}</b>
                    <small>
                      {item.categoria}, {RARITY_LABEL[item.raridade].toLowerCase()}
                    </small>
                  </span>
                  <span className="r">
                    <b>両 {formatRyo(item.preco)}</b>
                    <small>
                      {item.estoque === 0
                        ? "Esgotado"
                        : `${item.estoque} em estoque`}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "aLog" && (
          <div className="rows">
            {log.map((entry) => (
              <div className="row" key={entry.id}>
                <span className="t">
                  <b>{entry.acao}</b>
                  <small>
                    {entry.staff}, {entry.horario}
                  </small>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <ItemEditorSheet
        open={editorOpen}
        editingItem={editingItem}
        onClose={() => setEditorOpen(false)}
      />
    </section>
  );
}
