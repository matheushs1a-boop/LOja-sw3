"use client";

import { useMemo } from "react";
import { useApp } from "@/context/AppContext";
import { SwIcon } from "@/components/Icons";
import { ROTULO_MOEDA, textoExtra } from "@/lib/recompensas";
import type { RecompensaExtra } from "@/types";
import "./recompensas-extras.css";

type Tipo = RecompensaExtra["tipo"];

const OPCOES: { tipo: Tipo; rotulo: string }[] = [
  { tipo: "sryo", rotulo: ROTULO_MOEDA.sryo },
  { tipo: "stoken", rotulo: ROTULO_MOEDA.stoken },
  { tipo: "xp", rotulo: ROTULO_MOEDA.xp },
  { tipo: "item", rotulo: "Item" },
];

const MAX_EXTRAS = 8;

/**
 * Lista editável de recompensas extras (S Ryō, S Token, XP, itens do catálogo).
 * Itens só aparecem se existirem no estoque do bot (lethItemId), porque a entrega
 * grava no inventário do bot.
 */
export function EditorRecompensasExtras({
  valor,
  onChange,
  titulo = "Recompensas extras",
}: {
  valor: RecompensaExtra[];
  onChange: (extras: RecompensaExtra[]) => void;
  titulo?: string;
}) {
  const { itens } = useApp();
  const itensBot = useMemo(
    () => itens.filter((i) => i.lethItemId).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [itens],
  );

  const adicionar = (tipo: Tipo) => {
    if (valor.length >= MAX_EXTRAS) return;
    if (tipo === "item") {
      const primeiro = itensBot[0];
      if (!primeiro) return;
      onChange([...valor, { tipo: "item", valor: 1, itemId: primeiro.id, nome: primeiro.nome }]);
    } else {
      onChange([...valor, { tipo, valor: tipo === "stoken" ? 1 : 100 }]);
    }
  };

  const mudarTipo = (i: number, tipo: Tipo) => {
    const lista = [...valor];
    if (tipo === "item") {
      const primeiro = itensBot[0];
      if (!primeiro) return;
      lista[i] = { tipo: "item", valor: 1, itemId: primeiro.id, nome: primeiro.nome };
    } else {
      lista[i] = { tipo, valor: lista[i].tipo === "item" ? 100 : lista[i].valor };
    }
    onChange(lista);
  };

  const mudarValor = (i: number, bruto: string) => {
    const atual = valor[i];
    const max = atual.tipo === "item" ? 999 : 1_000_000;
    const n = Math.min(max, Math.max(0, parseInt(bruto.replace(/\D/g, "") || "0", 10)));
    const lista = [...valor];
    lista[i] = { ...atual, valor: n };
    onChange(lista);
  };

  const mudarItem = (i: number, id: number) => {
    const item = itensBot.find((x) => x.id === id);
    if (!item) return;
    const lista = [...valor];
    lista[i] = { tipo: "item", valor: valor[i].valor || 1, itemId: item.id, nome: item.nome };
    onChange(lista);
  };

  const remover = (i: number) => onChange(valor.filter((_, j) => j !== i));

  return (
    <fieldset className="rex">
      <legend className="rex-t">
        {titulo} <span className="rex-opc">opcional</span>
      </legend>

      {valor.length ? (
        <ul className="rex-lista">
          {valor.map((e, i) => (
            <li key={i} className={`rex-linha t-${e.tipo}`}>
              <select aria-label="Tipo da recompensa extra" value={e.tipo} onChange={(ev) => mudarTipo(i, ev.target.value as Tipo)}>
                {OPCOES.map((o) => (
                  <option key={o.tipo} value={o.tipo} disabled={o.tipo === "item" && !itensBot.length}>
                    {o.rotulo}
                  </option>
                ))}
              </select>
              {e.tipo === "item" ? (
                <select aria-label="Item" value={e.itemId} onChange={(ev) => mudarItem(i, Number(ev.target.value))}>
                  {!itensBot.some((x) => x.id === e.itemId) ? <option value={e.itemId}>{e.nome ?? "Item removido"}</option> : null}
                  {itensBot.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.nome}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="rex-moeda" aria-hidden="true">{ROTULO_MOEDA[e.tipo]}</span>
              )}
              <input
                aria-label={e.tipo === "item" ? "Quantidade" : `Valor em ${ROTULO_MOEDA[e.tipo]}`}
                inputMode="numeric"
                value={e.valor ? String(e.valor) : ""}
                placeholder={e.tipo === "item" ? "Qtd." : "Valor"}
                onChange={(ev) => mudarValor(i, ev.target.value)}
              />
              <button type="button" className="rex-x" aria-label={`Remover ${textoExtra(e)}`} onClick={() => remover(i)}>
                <SwIcon name="i-x" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {valor.length < MAX_EXTRAS ? (
        <div className="rex-chips" role="group" aria-label="Adicionar recompensa extra">
          {OPCOES.map((o) => (
            <button
              key={o.tipo}
              type="button"
              className={`rex-chip t-${o.tipo}`}
              disabled={o.tipo === "item" && !itensBot.length}
              onClick={() => adicionar(o.tipo)}
            >
              + {o.rotulo}
            </button>
          ))}
        </div>
      ) : (
        <p className="rex-dica">Limite de {MAX_EXTRAS} recompensas extras.</p>
      )}
    </fieldset>
  );
}

/** true se alguma extra está sem valor (0). */
export function extrasIncompletas(extras: RecompensaExtra[]): boolean {
  return extras.some((e) => !e.valor || e.valor <= 0);
}
