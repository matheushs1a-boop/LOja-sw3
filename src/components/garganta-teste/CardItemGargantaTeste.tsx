"use client";

import { useState, type MouseEvent, type PointerEvent } from "react";
import { TextoCorrompido } from "@/components/garganta/TextoCorrompido";
import { TentaculosCardTeste } from "@/components/garganta-teste/TentaculosCardTeste";
import { formatarRyo } from "@/lib/format";
import { RARIDADE_GARGANTA_LABEL } from "@/lib/garganta";
import { tocar } from "@/lib/sons-teste";
import type { GargantaEfeitoTexto, GargantaMoeda, Raridade } from "@/types";

export interface GargantaItemTeste {
  id: number;
  nome: string;
  descricao: string;
  categoria: string;
  moeda: GargantaMoeda;
  preco: number;
  /** Preço adicional em S Token quando o item cobra em S Ryō + S Token juntos. */
  precoStoken: number | null;
  estoque: number | null;
  limitePorJogador: number | null;
  raridade: Raridade;
  efeitoTexto: GargantaEfeitoTexto;
  imagemUrl: string | null;
  ativo: boolean;
  arquivado: boolean;
  validaAte: string | null;
  podeRecompensa: boolean;
  ordem: number;
}

export interface CardItemGargantaTesteProps {
  item: GargantaItemTeste;
  modoStaff?: boolean;
  ehPrevia?: boolean;
  faseCompra?: "normal" | "apertando" | "recolhendo";
  onSelecionar?: (item: GargantaItemTeste) => void;
  onHoverInfo?: (item: GargantaItemTeste) => void;
  onEditar?: (item: GargantaItemTeste) => void;
  onDuplicar?: (item: GargantaItemTeste) => void;
  onAlternarAtivo?: (item: GargantaItemTeste) => void;
  onArquivar?: (item: GargantaItemTeste) => void;
}

export function itemGargantaExpirado(item: Pick<GargantaItemTeste, "validaAte">): boolean {
  if (!item.validaAte) return false;
  const ms = new Date(item.validaAte).getTime();
  return !Number.isNaN(ms) && ms <= Date.now();
}

export function CardItemGargantaTeste({
  item,
  modoStaff = false,
  ehPrevia = false,
  faseCompra = "normal",
  onSelecionar,
  onHoverInfo,
  onEditar,
  onDuplicar,
  onAlternarAtivo,
  onArquivar,
}: CardItemGargantaTesteProps) {
  const [ponteiro, setPonteiro] = useState<{ x: number; y: number; perto: boolean } | null>(null);

  const ilimitado = item.estoque === null;
  const esgotado = !ilimitado && (item.estoque ?? 0) <= 0;
  const ultimoEstoque = !ilimitado && item.estoque === 1;
  const expirado = itemGargantaExpirado(item);

  const precoSryo = item.moeda === "sryo" ? item.preco : 0;
  const precoToken = item.moeda === "stoken" ? item.preco : (item.precoStoken ?? 0);

  const atualizarPonteiro = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
    setPonteiro({
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
      perto: true,
    });
  };

  const parar = (e: MouseEvent, fn?: (it: GargantaItemTeste) => void) => {
    e.stopPropagation();
    fn?.(item);
  };

  return (
    <article
      className={`ggt-card ggt-rar-${item.raridade} ggt-ef-${item.efeitoTexto}${esgotado ? " is-out" : ""}${!item.ativo ? " is-oculto" : ""}${item.arquivado ? " is-arquivado" : ""}${ehPrevia ? " is-previa" : ""}`}
      onPointerEnter={(e) => {
        atualizarPonteiro(e);
        if (!ehPrevia) {
          tocar("garganta-tentaculo", { volume: 0.75 });
          onHoverInfo?.(item);
        }
      }}
      onPointerMove={atualizarPonteiro}
      onPointerLeave={() => setPonteiro(null)}
      onClick={() => {
        if (!ehPrevia && onSelecionar) {
          tocar("modal-abrir");
          onSelecionar(item);
        }
      }}
      role={ehPrevia ? undefined : "button"}
      tabIndex={ehPrevia ? undefined : 0}
      onKeyDown={(e) => {
        if (!ehPrevia && onSelecionar && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          tocar("modal-abrir");
          onSelecionar(item);
        }
      }}
    >
      {/* Tentáculos de sombra animados em SVG em TODOS os cards (e na pré-visualização!) */}
      <TentaculosCardTeste
        raridade={item.raridade}
        ponteiro={ponteiro}
        faseCompra={faseCompra}
      />

      {esgotado ? (
        <span className="ggt-card-esgotado" aria-hidden="true">
          DEVORADO
        </span>
      ) : null}

      <div className="ggt-card-topo">
        <span className="ggt-card-rar">{RARIDADE_GARGANTA_LABEL[item.raridade]}</span>
        <span className="ggt-card-cat">{item.categoria || "Mercado Negro"}</span>
      </div>

      {modoStaff && !ehPrevia ? (
        <div className="ggt-card-staff-tags">
          {item.arquivado ? <span className="ggt-stag is-arq">ARQUIVADO</span> : null}
          {!item.ativo && !item.arquivado ? <span className="ggt-stag is-off">OCULTO</span> : null}
          {expirado ? <span className="ggt-stag is-off">EXPIRADO</span> : null}
          {item.podeRecompensa ? <span className="ggt-stag is-rec">✦ RECOMPENSA</span> : null}
        </div>
      ) : null}

      <div className="ggt-card-midia">
        {item.imagemUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imagemUrl} alt={item.nome || "Item do Mercado Negro"} className="ggt-card-img" />
        ) : (
          <div className="ggt-card-sigilo" aria-hidden="true">
            <svg viewBox="0 0 80 80" fill="none">
              <path
                d="M40 6 L48 24 L42 36 L58 46 L45 60 L40 74 L33 58 L20 46 L36 34 L30 22 Z"
                fill="#000"
                stroke="#fff"
                strokeWidth="1.8"
              />
              <path d="M24 40 Q40 29 56 40 Q40 51 24 40 Z" fill="#fff" />
              <circle cx="40" cy="40" r="5" fill="#000" />
              <circle cx="38.5" cy="38.5" r="1.4" fill="#fff" />
            </svg>
          </div>
        )}
      </div>

      <div className="ggt-card-corpo">
        <h3 className="ggt-card-nome">
          <TextoCorrompido texto={item.nome || "Objeto Sem Nome"} modo={item.efeitoTexto} />
        </h3>
        <p className="ggt-card-desc">
          <TextoCorrompido
            texto={item.descricao || "Sem registro. Apenas ruído no escuro."}
            modo={item.efeitoTexto === "frenetico" ? "borrado" : item.efeitoTexto}
          />
        </p>
      </div>

      <div className="ggt-card-meta-extra">
        {item.limitePorJogador ? <span>Limite: {item.limitePorJogador}/ninja</span> : null}
        {item.validaAte ? (
          <span>
            Até{" "}
            {new Date(item.validaAte).toLocaleDateString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
            })}
          </span>
        ) : null}
      </div>

      <div className="ggt-card-rodape">
        <div className="ggt-card-precos">
          {precoSryo > 0 || precoToken === 0 ? (
            <span className="ggt-card-preco">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/arte/s-ryo.webp" alt="" aria-hidden="true" className="sryo-ic" width={16} height={16} />
              <b>{formatarRyo(precoSryo)}</b> <small>S Ryō</small>
            </span>
          ) : null}
          {precoToken > 0 ? (
            <span className="ggt-card-preco">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/arte/s-token.webp" alt="" aria-hidden="true" className="sryo-ic" width={16} height={16} />
              <b>{formatarRyo(precoToken)}</b> <small>S Token</small>
            </span>
          ) : null}
        </div>
        <span className={`ggt-card-stk${ultimoEstoque ? " is-ultimo" : ""}`}>
          {ilimitado ? "∞ no vazio" : esgotado ? "Esgotado" : `Restam ${item.estoque}`}
        </span>
      </div>

      {modoStaff && !ehPrevia ? (
        <div className="ggt-card-staff-bar" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="ggt-mini-btn" onClick={(e) => parar(e, onEditar)}>
            Editar
          </button>
          <button type="button" className="ggt-mini-btn" onClick={(e) => parar(e, onDuplicar)}>
            Duplicar
          </button>
          <button type="button" className="ggt-mini-btn" onClick={(e) => parar(e, onAlternarAtivo)}>
            {item.ativo ? "Ocultar" : "Ativar"}
          </button>
          <button type="button" className="ggt-mini-btn is-perigo" onClick={(e) => parar(e, onArquivar)}>
            {item.arquivado ? "Restaurar" : "Arquivar"}
          </button>
        </div>
      ) : null}
    </article>
  );
}
