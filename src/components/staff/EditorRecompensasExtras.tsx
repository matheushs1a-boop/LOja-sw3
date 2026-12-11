"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useApp } from "@/context/AppContext";
import { SwIcon } from "@/components/Icons";
import { listarLootboxTiposAction } from "@/app/lootbox/actions";
import { ROTULO_MOEDA, textoExtra } from "@/lib/recompensas";
import type { RecompensaExtra } from "@/types";
import "./recompensas-extras.css";

type Tipo = RecompensaExtra["tipo"];
type TipoLootbox = { id: number; nome: string; ativa: boolean; esferas: number };

const OPCOES: { tipo: Tipo; rotulo: string }[] = [
  { tipo: "sryo", rotulo: ROTULO_MOEDA.sryo },
  { tipo: "stoken", rotulo: ROTULO_MOEDA.stoken },
  { tipo: "xp", rotulo: ROTULO_MOEDA.xp },
  { tipo: "item", rotulo: "Item" },
  { tipo: "lootbox", rotulo: "Lootbox" },
  { tipo: "rp", rotulo: "Prêmio de RP" },
];

const MAX_QTD: Record<Tipo, number> = { sryo: 1_000_000, stoken: 1_000_000, xp: 1_000_000, item: 999, lootbox: 50, rp: 1_000_000 };
export const OPCOES_ORBS = [1, 2, 3, 4, 5, 6, 7, 8];

// Uma busca só por página: vários editores abertos dividem a mesma lista.
let cacheLootboxes: Promise<TipoLootbox[]> | null = null;
function carregarLootboxes() {
  cacheLootboxes ??= listarLootboxTiposAction().catch(() => {
    cacheLootboxes = null;
    return [];
  });
  return cacheLootboxes;
}

/**
 * Lista editável de recompensas no formato único (S Ryō, S Token, XP, item do bot, lootbox,
 * prêmio de RP). Itens só aparecem se existirem no estoque do bot (lethItemId), porque a entrega
 * grava no inventário do bot. Prêmio de RP vira nota para a staff entregar.
 */
export function EditorRecompensasExtras({
  valor,
  onChange,
  titulo = "Recompensas extras",
  max = 8,
  opcional = true,
}: {
  valor: RecompensaExtra[];
  onChange: (extras: RecompensaExtra[]) => void;
  titulo?: string;
  max?: number;
  opcional?: boolean;
}) {
  const { itens, gargantaItens } = useApp();
  const listGargantaId = useId();
  const listOrbsId = useId();
  const itensBot = useMemo(
    () => itens.filter((i) => i.lethItemId).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [itens],
  );
  const itensGarganta = useMemo(
    () => gargantaItens.filter((i) => i.recompensa && !i.arquivado).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [gargantaItens],
  );
  const [lootboxes, setLootboxes] = useState<TipoLootbox[]>([]);
  useEffect(() => {
    let vivo = true;
    void carregarLootboxes().then((l) => vivo && setLootboxes(l));
    return () => {
      vivo = false;
    };
  }, []);

  const indisponivel = (tipo: Tipo) => (tipo === "item" && !itensBot.length) || (tipo === "lootbox" && !lootboxes.length);

  const novo = (tipo: Tipo, anterior?: RecompensaExtra): RecompensaExtra | null => {
    if (tipo === "item") {
      const primeiro = itensBot[0];
      return primeiro ? { tipo: "item", valor: 1, itemId: primeiro.id, nome: primeiro.nome } : null;
    }
    if (tipo === "lootbox") {
      const primeira = lootboxes.find((l) => l.ativa) ?? lootboxes[0];
      return primeira ? { tipo: "lootbox", valor: 1, lootboxId: primeira.id, nome: primeira.nome, esferas: primeira.esferas } : null;
    }
    if (tipo === "rp") return { tipo: "rp", valor: 1, nome: "" };
    const valorAnterior = anterior && (anterior.tipo === "sryo" || anterior.tipo === "stoken" || anterior.tipo === "xp") ? anterior.valor : 0;
    return { tipo, valor: valorAnterior || (tipo === "stoken" ? 1 : 100) };
  };

  const adicionar = (tipo: Tipo) => {
    if (valor.length >= max) return;
    const e = novo(tipo);
    if (e) onChange([...valor, e]);
  };

  const trocar = (i: number, e: RecompensaExtra) => {
    const lista = [...valor];
    lista[i] = e;
    onChange(lista);
  };

  const mudarTipo = (i: number, tipo: Tipo) => {
    const e = novo(tipo, valor[i]);
    if (e) trocar(i, e);
  };

  const mudarValor = (i: number, bruto: string) => {
    const atual = valor[i];
    const n = Math.min(MAX_QTD[atual.tipo], Math.max(0, parseInt(bruto.replace(/\D/g, "") || "0", 10)));
    trocar(i, { ...atual, valor: n });
  };

  return (
    <fieldset className="rex">
      <legend className="rex-t">
        {titulo} {opcional ? <span className="rex-opc">opcional</span> : null}
      </legend>

      {valor.length ? (
        <ul className="rex-lista">
          {valor.map((e, i) => {
            const lbSel = e.tipo === "lootbox" ? lootboxes.find((x) => x.id === e.lootboxId) : undefined;
            const orbsPorLb = e.tipo === "lootbox" ? (e.esferas ?? lbSel?.esferas ?? 1) : 0;
            return (
              <li key={i} className={`rex-linha t-${e.tipo}`}>
                <select aria-label="Tipo da recompensa" value={e.tipo} onChange={(ev) => mudarTipo(i, ev.target.value as Tipo)}>
                  {OPCOES.map((o) => (
                    <option key={o.tipo} value={o.tipo} disabled={indisponivel(o.tipo)}>
                      {o.rotulo}
                    </option>
                  ))}
                </select>
                {e.tipo === "item" ? (
                  <select
                    aria-label="Item"
                    value={e.itemId}
                    onChange={(ev) => {
                      const item = itensBot.find((x) => x.id === Number(ev.target.value));
                      if (item) trocar(i, { tipo: "item", valor: e.valor || 1, itemId: item.id, nome: item.nome });
                    }}
                  >
                    {!itensBot.some((x) => x.id === e.itemId) ? <option value={e.itemId}>{e.nome ?? "Item removido"}</option> : null}
                    {itensBot.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.nome}
                      </option>
                    ))}
                  </select>
                ) : e.tipo === "lootbox" ? (
                  <select
                    aria-label="Tipo de lootbox"
                    value={e.lootboxId}
                    onChange={(ev) => {
                      const lb = lootboxes.find((x) => x.id === Number(ev.target.value));
                      if (lb) trocar(i, { tipo: "lootbox", valor: e.valor || 1, lootboxId: lb.id, nome: lb.nome, esferas: lb.esferas });
                    }}
                  >
                    {!lootboxes.some((x) => x.id === e.lootboxId) ? <option value={e.lootboxId}>{e.nome ?? "Lootbox"}</option> : null}
                    {lootboxes.map((lb) => (
                      <option key={lb.id} value={lb.id}>
                        {lb.nome} (padrão: {lb.esferas} {lb.esferas === 1 ? "orb" : "orbs"}/lootbox)
                        {lb.ativa ? "" : " · inativa"}
                      </option>
                    ))}
                  </select>
                ) : e.tipo === "rp" ? (
                  <input
                    aria-label="Nome do prêmio de RP"
                    placeholder="Ex.: Colírio Especial"
                    list={itensGarganta.length ? listGargantaId : undefined}
                    maxLength={60}
                    value={e.nome}
                    onChange={(ev) => trocar(i, { ...e, nome: ev.target.value })}
                  />
                ) : (
                  <span className="rex-moeda" aria-hidden="true">{ROTULO_MOEDA[e.tipo]}</span>
                )}
                <input
                  aria-label={
                    e.tipo === "lootbox"
                      ? "Quantidade de lootboxes"
                      : e.tipo === "sryo" || e.tipo === "stoken" || e.tipo === "xp"
                        ? `Valor em ${ROTULO_MOEDA[e.tipo]}`
                        : "Quantidade"
                  }
                  inputMode="numeric"
                  value={e.valor ? String(e.valor) : ""}
                  placeholder={
                    e.tipo === "lootbox"
                      ? "Lootboxes"
                      : e.tipo === "sryo" || e.tipo === "stoken" || e.tipo === "xp"
                        ? "Valor"
                        : "Qtd."
                  }
                  onChange={(ev) => mudarValor(i, ev.target.value)}
                />
                <button type="button" className="rex-x" aria-label={`Remover ${textoExtra(e)}`} onClick={() => onChange(valor.filter((_, j) => j !== i))}>
                  <SwIcon name="i-x" />
                </button>
                {e.tipo === "lootbox" ? (
                  <div className="rex-lb-det">
                    <label className="rex-lb-campo">
                      <span>Qtd. lootboxes (1–50)</span>
                      <input
                        aria-label="Quantidade de lootboxes"
                        inputMode="numeric"
                        value={e.valor ? String(e.valor) : ""}
                        placeholder="1"
                        onChange={(ev) => mudarValor(i, ev.target.value)}
                      />
                    </label>
                    <label className="rex-lb-campo">
                      <span>Orbs por lootbox (1–8)</span>
                      <input
                        aria-label="Orbs por lootbox"
                        inputMode="numeric"
                        list={listOrbsId}
                        value={e.esferas ?? ""}
                        placeholder={`Padrão (${lbSel?.esferas ?? 1})`}
                        onChange={(ev) => {
                          const bruto = ev.target.value;
                          if (bruto === "") {
                            trocar(i, { ...e, esferas: undefined });
                          } else if (/^[1-8]$/.test(bruto)) {
                            trocar(i, { ...e, esferas: Number(bruto) });
                          } else if (ev.nativeEvent instanceof InputEvent && ev.nativeEvent.inputType === "insertText") {
                            const digito = ev.nativeEvent.data;
                            if (digito && /^[1-8]$/.test(digito)) trocar(i, { ...e, esferas: Number(digito) });
                          }
                        }}
                      />
                    </label>
                    <span className="rex-lb-resumo">
                      {e.valor || 0} {e.valor === 1 ? "lootbox" : "lootboxes"} × {orbsPorLb}{" "}
                      {orbsPorLb === 1 ? "orb" : "orbs"} = <strong>{(e.valor || 0) * orbsPorLb} orbs</strong> no total
                    </span>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {valor.some((e) => e.tipo === "lootbox") ? (
        <datalist id={listOrbsId}>
          {OPCOES_ORBS.map((n) => <option key={n} value={n} />)}
        </datalist>
      ) : null}

      {itensGarganta.length ? (
        <datalist id={listGargantaId}>
          {itensGarganta.map((it) => (
            <option key={it.id} value={it.nome.slice(0, 60)} label="Mercado Negro" />
          ))}
        </datalist>
      ) : null}

      {valor.length < max ? (
        <div className="rex-chips" role="group" aria-label="Adicionar recompensa">
          {OPCOES.map((o) => (
            <button key={o.tipo} type="button" className={`rex-chip t-${o.tipo}`} disabled={indisponivel(o.tipo)} onClick={() => adicionar(o.tipo)}>
              + {o.rotulo}
            </button>
          ))}
          {itensGarganta.length ? (
            <select
              className="rex-chip t-rp"
              aria-label="Adicionar item do Mercado Negro"
              value=""
              onChange={(ev) => {
                const it = itensGarganta.find((x) => x.id === Number(ev.target.value));
                if (it) onChange([...valor, { tipo: "rp", valor: 1, nome: it.nome.slice(0, 60) }]);
              }}
            >
              <option value="">+ Mercado Negro…</option>
              {itensGarganta.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.nome}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : (
        <p className="rex-dica">Limite de {max} recompensas.</p>
      )}
    </fieldset>
  );
}

/** true se alguma recompensa está sem valor (0) ou prêmio de RP sem nome. */
export function extrasIncompletas(extras: RecompensaExtra[]): boolean {
  return extras.some((e) => !e.valor || e.valor <= 0 || (e.tipo === "rp" && e.nome.trim().length < 2));
}
