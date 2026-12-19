"use client";

import Link from "next/link";
import { memo, type CSSProperties } from "react";
import { ThumbItem } from "@/components/ThumbItem";
import { GIROS, tipoGiroDoItem } from "@/lib/giros";
import { NarutoText } from "@/components/NarutoText";
import {
  calcularPrecoExibicao,
  estoqueIlimitado,
  formatarResumoItem,
  formatarRyo,
  RARIDADE_LABEL,
} from "@/lib/format";
import type { ItemLoja } from "@/types";
import { MoedaRyo } from "@/components/MoedaRyo";
import { useApp } from "@/context/AppContext";
import { Sons } from "@/lib/sons";
import { registrarAberturaNaLoja } from "@/lib/retorno-loja";

export interface ItemCardProps {
  item: ItemLoja;
  descontoCupom?: number;
  priority?: boolean;
  queryVoltar?: string;
  aoAbrir?: () => void;
  onSelecionar?: (item: ItemLoja) => void;
}

export const ItemCard = memo(function ItemCard({ item, descontoCupom = 0, priority = false, queryVoltar, aoAbrir }: ItemCardProps) {
  const giro = tipoGiroDoItem(item.lethItemId);
  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const ilimitado = estoqueIlimitado(item.estoque);
  const indisponivel = item.ativo === false || precoFinal <= 0;
  const esgotado = !indisponivel && !ilimitado && item.estoque === 0;
  const estoqueBaixo = !ilimitado && !esgotado && (item.estoque ?? 0) <= 3;
  const gatilhoPrincipal = item.gatilhos?.[0] ?? null;
  const temFalhaGrave = Boolean(item.semDadosZip || !item.imagemUrl);
  // "Falhando" é o aviso interno para a staff; o jogador vê "Em breve".
  const { isAdmin } = useApp();
  const rotuloFalha = isAdmin ? "Falhando" : "Em breve";

  const href = `/loja/${encodeURIComponent(item.slug)}${queryVoltar === undefined ? "" : `?${new URLSearchParams({ voltar: queryVoltar })}`}`;

  return (
    <Link
      href={href}
      prefetch={false}
      onNavigate={() => {
        if (queryVoltar !== undefined) registrarAberturaNaLoja(href);
        aoAbrir?.();
      }}
      onClick={() => Sons.tocar("ui_modal_abrir", { volume: 0.65 })}
      className={`ofuda r-${item.raridade}${esgotado ? " out" : ""}${item.semDadosZip ? " is-falhando" : ""}`}
      style={{ "--rc": item.cor || `var(--${item.raridade})` } as CSSProperties}
      aria-label={`${item.nome}, ${RARIDADE_LABEL[item.raridade]}, ${precoFinal > 0 ? `${formatarRyo(precoFinal)} S Ryō` : "sem preço"}${indisponivel ? ", fora de venda" : ""}${esgotado ? ", esgotado" : ""}${item.semDadosZip ? `, ${rotuloFalha.toLowerCase()}` : ""}`}
    >
      {esgotado ? (
        <span className="hanko-out" aria-hidden="true">
          Esgotado
        </span>
      ) : null}
      {!esgotado && item.semDadosZip ? (
        <span className="tag-falha" aria-hidden="true">
          {rotuloFalha}
        </span>
      ) : !esgotado && item.novo ? (
        <span className="tag-novo" aria-hidden="true">
          Novo
        </span>
      ) : null}
      {item.descontoEvento ? (
        <span className="off">−{item.descontoEvento}%</span>
      ) : null}

      <span className="glyph tbg">
        <ThumbItem src={item.imagemUrl} alt={item.nome} size={94} moldura priority={priority} />
      </span>

      <span className="bd">
        <span className="rar">
          <i aria-hidden="true" />
          <NarutoText>
            {item.rank ? `Rank ${item.rank}` : RARIDADE_LABEL[item.raridade]}
          </NarutoText>
          {gatilhoPrincipal ? (
            <code className="ofuda-cmd">{gatilhoPrincipal}</code>
          ) : null}
        </span>
        <h3>
          <NarutoText>{item.nome}</NarutoText>
        </h3>
        <span className="ofuda-desc">
          {formatarResumoItem(item)}
        </span>
        {giro ? <small className="ofuda-giro">{GIROS[giro].titulo}</small> : null}
        <span className="ft">
          <span className="pr">
            {precoFinal !== item.preco ? (
              <s>{formatarRyo(item.preco)}</s>
            ) : null}
            {precoFinal > 0 ? (<><MoedaRyo /> {formatarRyo(precoFinal)}</>) : "Sem preço"}
          </span>
          <span className={`stk${estoqueBaixo || temFalhaGrave ? " low" : ""}`}>
            {indisponivel
              ? "Fora de venda"
              : item.semDadosZip
              ? rotuloFalha
              : typeof item.totalGolpes === "number" && item.totalGolpes > 0
                ? `${item.totalGolpes} ${item.totalGolpes === 1 ? "golpe" : "golpes"}`
                : ilimitado
                  ? "Disponível"
                  : esgotado
                    ? "Esgotado"
                    : estoqueBaixo
                      ? `Restam ${item.estoque}`
                      : `${item.estoque} em estoque`}
          </span>
        </span>
      </span>
    </Link>
  );
});
