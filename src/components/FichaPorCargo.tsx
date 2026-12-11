"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import "@/components/item-wiki.css";
import { useEffect, useId, useState } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { WikiEstilo } from "@/components/golpes/WikiEstilo";
import { NarutoText } from "@/components/NarutoText";
import type { Estilo } from "@/lib/golpes";
import type { UnlockedResourceStatus } from "@/lib/discord/types";

export function FichaPorCargo({ recurso, onFechar }: {
  recurso: UnlockedResourceStatus;
  onFechar: () => void;
}) {
  const tituloId = useId();
  const [dados, setDados] = useState<{ mensagem?: string; notas?: string[]; estilo?: Estilo; erroWiki?: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function carregar() {
      const resposta = await fetch(`/api/me/fichas/${encodeURIComponent(recurso.resource_id)}?tipo=${encodeURIComponent(recurso.resource_type)}`, {
        cache: "no-store",
        signal,
      });
      const resultado = await resposta.json() as {
        allowed?: boolean;
        reason?: string;
        detalhes?: { notas: string[]; estiloId: string | null; filtros?: { aba?: string; nomes?: string[] } };
      };
      if (!resposta.ok || !resultado.allowed) {
        if (!signal.aborted) setDados({ mensagem: resultado.reason ?? "Acesso indisponível." });
        return;
      }
      const notas = resultado.detalhes?.notas ?? [];
      const estiloId = resultado.detalhes?.estiloId;
      if (estiloId) {
        const wiki = await fetch(`/estilos/${encodeURIComponent(estiloId)}.json`, { signal });
        if (wiki.ok) {
          const estilo = await wiki.json() as Estilo;
          const filtros = resultado.detalhes?.filtros;
          const golpes = filtros ? estilo.golpes.filter((golpe) =>
            (!filtros.aba || golpe.aba === filtros.aba) &&
            (!filtros.nomes || filtros.nomes.includes(golpe.nome)),
          ) : estilo.golpes;
          if (!signal.aborted) setDados(golpes.length ? { notas, estilo: { ...estilo, golpes } } : { notas });
          return;
        }
      }
      if (!signal.aborted) setDados({ notas, erroWiki: Boolean(estiloId) });
    }
    void carregar().catch(() => {
      if (!signal.aborted) setDados({ mensagem: "Falha ao carregar o recurso. Tente novamente." });
    });
    return () => controller.abort();
  }, [recurso.resource_id, recurso.resource_type]);

  return (
    <BottomSheet aberto tituloId={tituloId} onFechar={onFechar} variante="gaveta">
      <h2 id={tituloId}><NarutoText>{recurso.label}</NarutoText></h2>
      {!dados ? <p><IndicadorCarregamento texto="Consultando a ficha…" /></p> : dados.mensagem ? (
        <p role="status">{dados.mensagem}</p>
      ) : (
        <>
          {dados.notas?.map((nota) => <p className="note-s" key={nota}>{nota}</p>)}
          {dados.estilo ? <WikiEstilo estilo={dados.estilo} /> : (
            <p className="note-s">
              {dados.erroWiki ? "A ficha de técnicas está temporariamente indisponível." : "Ainda não há ficha de técnicas publicada para este recurso."}
            </p>
          )}
        </>
      )}
      <button type="button" className="btn sec sm" onClick={onFechar}>Fechar</button>
    </BottomSheet>
  );
}
