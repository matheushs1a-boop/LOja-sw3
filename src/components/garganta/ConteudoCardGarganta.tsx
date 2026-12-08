"use client";

import { TextoCorrompido } from "@/components/garganta/TextoCorrompido";
import { TentaculosCard } from "@/components/garganta/TentaculosCard";
import { formatarRyo } from "@/lib/format";
import { RARIDADE_GARGANTA_LABEL, moedasDoItem, precoNaMoeda } from "@/lib/garganta";
import type { GargantaItem } from "@/types";

const ICONE_MOEDA = { sryo: "/arte/s-ryo.webp", stoken: "/arte/s-token.webp" } as const;
const NOME_MOEDA = { sryo: "S Ryō", stoken: "S Token" } as const;

function textoValidade(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "apodreceu";
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return "some em minutos";
  if (h < 48) return `some em ${h}h`;
  return `some em ${Math.floor(h / 24)} dias`;
}

/**
 * Miolo do card de item do Mercado Negro. Usado na vitrine (dentro do botão do card)
 * e na pré-visualização da staff, para a staff ver exatamente o que o player vê.
 */
export function ConteudoCardGarganta({
  item,
  mentira = null,
  ehDojutsu = false,
  ehSecreto = false,
  mordidas = null,
}: {
  item: GargantaItem;
  /** Preço "mentindo" por um instante (??? / 666) */
  mentira?: string | null;
  ehDojutsu?: boolean;
  ehSecreto?: boolean;
  /** SVG de mordidas do item faminto (só na vitrine) */
  mordidas?: React.ReactNode;
}) {
  const ilimitado = item.estoque === null;
  const esgotado = !ilimitado && (item.estoque ?? 0) <= 0;
  const ultimoEstoque = !ilimitado && item.estoque === 1;
  const moedas = moedasDoItem(item);

  return (
    <>
      <TentaculosCard raridade={item.raridade} semente={Math.abs(item.id) + item.nome.length * 31} />

      {/* Rasgo / manchas nos cantos */}
      <span className="gg-card-canto" aria-hidden="true" />

      {mordidas}

      {esgotado ? (
        <span className="gg-card-esgotado" aria-hidden="true">
          DEVORADO
        </span>
      ) : null}

      <div className="gg-card-topo">
        <span className="gg-card-rar">{ehSecreto ? "✦ SEGREDO" : RARIDADE_GARGANTA_LABEL[item.raridade]}</span>
        {item.efeitoTexto !== "normal" ? (
          <span className="gg-card-anomalia" aria-hidden="true">
            {item.efeitoTexto === "frenetico" ? "ERR//CORROMPIDO" : "SINAL FRACO"}
          </span>
        ) : item.categoria ? (
          <span className="gg-card-anomalia gg-card-cat">{item.categoria}</span>
        ) : null}
      </div>

      <div className="gg-card-midia">
        <div className="gg-item-arte">
          {item.imagemUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imagemUrl} alt={item.nome} className="gg-card-img" loading="lazy" decoding="async" />
          ) : (
            <div className={`gg-card-sigilo${ehDojutsu ? " gg-sigilo-dojutsu" : ""}`} aria-hidden="true">
              <svg viewBox="0 0 80 80" fill="none">
                <path
                  d="M40 6 L48 24 L42 36 L58 46 L45 60 L40 74 L33 58 L20 46 L36 34 L30 22 Z"
                  fill="#000"
                  stroke="#fff"
                  strokeWidth="2"
                />
                <g className="gg-dojutsu-olho-grupo">
                  <path d="M24 40 Q40 29 56 40 Q40 51 24 40 Z" fill="#fff" />
                  <g className={ehDojutsu ? "gg-dojutsu-pupila" : undefined}>
                    <circle cx="40" cy="40" r="5" fill="#000" />
                    <circle cx="38.5" cy="38.5" r="1.5" fill="#fff" />
                  </g>
                </g>
              </svg>
            </div>
          )}
        </div>
        <div className="gg-item-efeitos" aria-hidden="true" />
      </div>

      <div className="gg-card-corpo">
        <h3 className="gg-card-nome" data-gg-texto="nome" data-gg-texto-real={item.nome}>
          <TextoCorrompido texto={item.nome} modo={item.efeitoTexto} />
        </h3>

        <p className="gg-card-desc">
          <TextoCorrompido
            texto={item.descricao || "Sem registro. Apenas ruído."}
            modo={item.efeitoTexto}
            intensidade="sutil"
          />
        </p>

        {item.limitePorPlayer || item.expiraEm ? (
          <p className="gg-card-regras">
            {item.limitePorPlayer ? <span>{item.limitePorPlayer === 1 ? "1 por alma" : `${item.limitePorPlayer} por alma`}</span> : null}
            {item.expiraEm ? <span>{textoValidade(item.expiraEm)}</span> : null}
          </p>
        ) : null}
      </div>

      <div className="gg-card-rodape">
        <span className={`gg-card-preco${mentira ? " is-mentira" : ""}${moedas.length > 1 ? " is-duplo" : ""}`}>
          {moedas.map((m, i) => (
            <span key={m} className="gg-card-preco-m">
              {i > 0 ? <span className="gg-card-preco-ou" aria-hidden="true">ou</span> : null}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ICONE_MOEDA[m]} alt="" aria-hidden="true" className="sryo-ic" width={18} height={18} />
              <span data-gg-texto={i === 0 ? "preco" : undefined}>
                {i === 0 && mentira ? mentira : formatarRyo(precoNaMoeda(item, m) ?? 0)}
              </span>{" "}
              <small>{NOME_MOEDA[m]}</small>
            </span>
          ))}
        </span>
        <span className={`gg-card-stk${ultimoEstoque ? " gg-stk-ultimo" : ""}`}>
          {ilimitado ? "∞ no vazio" : esgotado ? "Esgotado" : `Restam ${item.estoque}`}
        </span>
      </div>
    </>
  );
}
