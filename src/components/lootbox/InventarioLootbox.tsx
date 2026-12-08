"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { abrirLootboxAction, minhasLootboxesAction } from "@/app/lootbox/actions";
import type { GrupoLootbox } from "@/lib/lootbox";
import "./lootbox.css";

// A cena da abertura só baixa quando o jogador abre uma lootbox.
const AberturaLootbox = dynamic(() => import("./AberturaLootbox").then((m) => m.AberturaLootbox), { ssr: false });

const ROTULO_RARIDADE = { comum: "Comum", raro: "Rara", epico: "Épica", lendario: "Lendária" } as const;

/** Lootboxes fechadas no inventário do jogador, com o botão Abrir. */
export function InventarioLootbox() {
  const router = useRouter();
  const [grupos, setGrupos] = useState<GrupoLootbox[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState<{ grupo: GrupoLootbox; id: number } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await minhasLootboxesAction();
      if (r.ok) {
        setGrupos(r.grupos);
        setErro(null);
      } else setErro(r.mensagem);
      return r.ok ? r.grupos : null;
    } catch {
      setErro("Não deu para carregar suas lootboxes.");
      return null;
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    void minhasLootboxesAction()
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setGrupos(r.grupos);
        else setErro(r.mensagem);
      })
      .catch(() => vivo && setErro("Não deu para carregar suas lootboxes."));
    return () => {
      vivo = false;
    };
  }, []);

  const abrirDoGrupo = (g: GrupoLootbox) => {
    const id = g.ids[0];
    if (id) setAbrindo({ grupo: g, id });
  };

  const fechar = () => {
    setAbrindo(null);
    void carregar();
    router.refresh(); // saldo, XP e itens novos
  };

  const abrirOutra = async () => {
    const atual = abrindo;
    if (!atual) return;
    const lista = await carregar();
    const g =
      lista?.find((x) => x.tipo.id === atual.grupo.tipo.id && x.tipo.esferas === atual.grupo.tipo.esferas) ??
      lista?.find((x) => x.tipo.id === atual.grupo.tipo.id);
    router.refresh();
    if (g?.ids.length) setAbrindo({ grupo: g, id: g.ids[0] });
    else setAbrindo(null);
  };

  if (!grupos.length && !erro && !abrindo) return null;

  return (
    <>
      {grupos.length ? (
        <section className="inv-lootboxes" aria-label="Lootboxes para abrir">
          {grupos.map((g) => (
            <div key={`${g.tipo.id}:${g.tipo.esferas}`} className="inv-lb" style={{ "--lb-cor": g.tipo.cor } as CSSProperties}>
              <span className="inv-lb-orbe" aria-hidden="true" />
              <span className="inv-lb-txt">
                <b>
                  {g.tipo.nome}
                  <span className="inv-lb-qtd" aria-label={`${g.ids.length} ${g.ids.length === 1 ? "lootbox" : "lootboxes"} para abrir`}>
                    {g.ids.length} {g.ids.length === 1 ? "lootbox" : "lootboxes"}
                  </span>
                </b>
                <small>
                  {ROTULO_RARIDADE[g.tipo.raridade]} · {g.tipo.esferas} {g.tipo.esferas === 1 ? "orb" : "orbs"} por lootbox
                  {g.tipo.descricao ? ` · ${g.tipo.descricao}` : ""}
                </small>
              </span>
              <button type="button" className="lbx-btn" data-som-hover="ui_hover" onClick={() => abrirDoGrupo(g)}>
                Abrir
              </button>
            </div>
          ))}
        </section>
      ) : null}
      {erro ? (
        <p className="inv-lb-erro" role="alert">
          {erro}
        </p>
      ) : null}
      {abrindo ? (
        <AberturaLootbox
          key={abrindo.id}
          cabecalho={abrindo.grupo.tipo}
          restantes={Math.max(0, abrindo.grupo.ids.length - 1)}
          abrir={() => abrirLootboxAction(abrindo.id)}
          onFechar={fechar}
          onAbrirOutra={() => void abrirOutra()}
        />
      ) : null}
    </>
  );
}
