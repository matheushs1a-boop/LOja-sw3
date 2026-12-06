"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useApp } from "@/context/AppContext";
import { ThumbItem } from "@/components/ThumbItem";
import { ModalCompra } from "@/components/ModalCompra";
import { NarutoText } from "@/components/NarutoText";
import { WikiEstilo } from "@/components/golpes/WikiEstilo";
import {
  calcularPrecoExibicao,
  formatarRyo,
  itemVisivelNaLoja,
  RARIDADE_LABEL,
} from "@/lib/format";
import { tipoGiroDoItem } from "@/lib/giros";
import { ASPECTO_LABEL, type Estilo } from "@/lib/golpes";
import type { CorNotaItem, Raridade } from "@/types";
import { MoedaRyo } from "@/components/MoedaRyo";

const COR_NOTA: Record<CorNotaItem, string> = {
  verde: "#177A43",
  azul: "#2862C2",
  roxo: "#7E4AD8",
  dourado: "#8A6510",
  vermelho: "#C8322C",
  cinza: "#6B6670",
};

const RARIDADE_COR_NOTA: Record<Raridade, CorNotaItem> = {
  comum: "cinza",
  raro: "azul",
  epico: "roxo",
  lendario: "dourado",
};

function renderInlineMarkdown(linha: string): ReactNode[] {
  const tokens = linha.split(
    /(\[[^\]]+\]\(https:\/\/[^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/g,
  );
  return tokens.map((tok, i) => {
    const linkMatch = tok.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          {linkMatch[1]}
        </a>
      );
    }
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return <strong key={i}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return <em key={i}>{tok.slice(1, -1)}</em>;
    }
    return <span key={i}>{tok}</span>;
  });
}

function DescricaoMarkdown({ texto }: { texto: string }) {
  const blocos = texto.trim().split(/\n\s*\n/);
  return (
    <div className="md-body">
      {blocos.map((bloco, idx) => {
        const linhas = bloco
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        if (linhas.length === 0) return null;

        if (linhas.length === 1 && /^#{1,3}\s+/.test(linhas[0])) {
          const title = linhas[0].replace(/^#{1,3}\s+/, "");
          return (
            <h3 key={idx}>
              <NarutoText>{title}</NarutoText>
            </h3>
          );
        }

        if (linhas.every((l) => l.startsWith("- "))) {
          return (
            <ul key={idx}>
              {linhas.map((l, li) => (
                <li key={li}>{renderInlineMarkdown(l.slice(2))}</li>
              ))}
            </ul>
          );
        }

        return (
          <p key={idx}>
            {linhas.map((l, li) => (
              <span key={li}>
                {li > 0 ? <br /> : null}
                {renderInlineMarkdown(l)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export function LojaItemCliente({
  slug,
  estiloId,
}: {
  slug: string;
  estiloId: string | null;
}) {
  const { itens, saldo, descontoCupom, autenticado, usuarioAtual } = useApp();
  const [modalAberto, setModalAberto] = useState(false);
  const [estilo, setEstilo] = useState<Estilo | null>(null);

  useEffect(() => {
    if (!estiloId || !/^[a-z0-9_-]+$/.test(estiloId)) return;
    let vivo = true;
    fetch(`/estilos/${estiloId}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Estilo>) : null))
      .then((dados) => {
        if (vivo) setEstilo(dados);
      })
      .catch(() => {
        if (vivo) setEstilo(null);
      });
    return () => {
      vivo = false;
    };
  }, [estiloId]);

  let param = slug;
  try {
    param = decodeURIComponent(slug);
  } catch {
    param = slug;
  }
  const item =
    itens.find((x) => itemVisivelNaLoja(x) &&
      (x.slug === param || x.estiloId === param || String(x.id) === param)) ?? null;

  if (!item) {
    return (
      <section>
        <div className="ph">
          <h1>
            <NarutoText>Item não encontrado</NarutoText>
          </h1>
          <p>Falhando — este item pode ter sido removido ou o endereço está incorreto.</p>
        </div>
        <Link href="/loja" className="btn sm">
          <NarutoText>Voltar para a loja</NarutoText>
        </Link>
      </section>
    );
  }

  const tipoGiro = tipoGiroDoItem(item.lethItemId);
  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const saldoStoken = Math.max(0, Math.trunc(usuarioAtual?.stoken ?? 0));
  const saldoRyo = Math.max(0, Math.trunc(saldo));
  const saldoDepois = saldoRyo + saldoStoken - precoFinal;
  const ryoDepois = Math.max(0, saldoRyo - precoFinal);
  const stokenDepois = Math.max(0, saldoStoken - Math.max(0, precoFinal - saldoRyo));
  const ilimitado = item.estoque === null;
  const indisponivel = item.ativo === false || precoFinal <= 0;
  const esgotado = !indisponivel && !ilimitado && item.estoque === 0;
  const saldoInsuficiente = autenticado && saldoDepois < 0;

  const notasAutomaticas: { rotulo: string; valor: string; cor: CorNotaItem }[] =
    [
      {
        rotulo: "Raridade",
        valor: RARIDADE_LABEL[item.raridade],
        cor: RARIDADE_COR_NOTA[item.raridade],
      },
      ...(estilo
        ? [
            {
              rotulo: "Aspecto",
              valor: ASPECTO_LABEL[estilo.aspecto],
              cor: "azul" as CorNotaItem,
            },
          ]
        : []),
      ...(item.rank
        ? [
            {
              rotulo: "Rank",
              valor: item.rank,
              cor: "dourado" as CorNotaItem,
            },
          ]
        : []),
      ...(item.gatilhos && item.gatilhos.length > 0
        ? [
            {
              rotulo: "Comando",
              valor: item.gatilhos.join(" / "),
              cor: "roxo" as CorNotaItem,
            },
          ]
        : []),
      ...(item.requisito
        ? [
            {
              rotulo: "Requisito",
              valor: item.requisito,
              cor: "verde" as CorNotaItem,
            },
          ]
        : []),
      ...(item.falhando
        ? [
            {
              rotulo: "Status",
              valor: "Falhando",
              cor: "vermelho" as CorNotaItem,
            },
          ]
        : []),
      ...(item.limitePorJogador
        ? [
            {
              rotulo: "Limite",
              valor: `${item.limitePorJogador} por ninja`,
              cor: "dourado" as CorNotaItem,
            },
          ]
        : []),
      ...(item.eventoNome
        ? [
            {
              rotulo: "Evento",
              valor: item.eventoNome,
              cor: "vermelho" as CorNotaItem,
            },
          ]
        : []),
    ];

  const notasTodas = [
    ...notasAutomaticas.map((n, i) => ({ ...n, key: `auto-${i}` })),
    ...(item.notas ?? []).map((n) => ({
      rotulo: n.rotulo,
      valor: n.valor,
      cor: n.cor,
      key: `nota-${n.id}`,
    })),
  ];

  return (
    <section>
      <nav className="it-crumb" aria-label="Trilha de navegação">
        <Link href="/loja">Loja</Link>
        <span aria-hidden="true">›</span>
        <span>{item.categoria}</span>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{item.nome}</span>
      </nav>
      <div className="it-back">
        <Link href="/loja" className="btn sec sm">
          ← <NarutoText>Voltar para a loja</NarutoText>
        </Link>
      </div>

      <div className="it-top item-page-grid">
        <aside
          className="it-buy"
          style={{ "--rc": item.cor || `var(--${item.raridade})` } as CSSProperties}
        >
          <div className="sh-head">
            <div
              className="sh-art tbs"
              style={{ "--rc": item.cor || `var(--${item.raridade})` } as CSSProperties}
            >
              <ThumbItem src={item.imagemUrl} alt={item.nome} size={72} />
            </div>
            <div>
              <h1>
                <NarutoText>{item.nome}</NarutoText>
              </h1>
              <p
                className="rar"
                style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
              >
                <i aria-hidden="true" />
                {RARIDADE_LABEL[item.raridade]}, {item.categoria.toLowerCase()}
              </p>
            </div>
          </div>

          <p className={`sh-desc${item.semDadosZip ? " tec-falha-txt" : ""}`}>
            {item.semDadosZip ? "Falhando" : item.descricao || "Falhando"}
          </p>

          <dl className="ledger">
            <div>
              <dt>Preço</dt>
              <dd>
                {precoFinal !== item.preco ? (
                  <s
                    style={{
                      color: "var(--txt-3)",
                      fontWeight: 400,
                      marginRight: 6,
                    }}
                  >
                    {formatarRyo(item.preco)}
                  </s>
                ) : null}
                {precoFinal > 0 ? (<><MoedaRyo /> {formatarRyo(precoFinal)}</>) : "Sem preço"}
              </dd>
            </div>
            {autenticado ? (
              <>
                <div>
                  <dt>Seu saldo</dt>
                  <dd><MoedaRyo /> {formatarRyo(saldo)} S Ryō · <MoedaRyo token /> {formatarRyo(saldoStoken)} S Token</dd>
                </div>
                {!indisponivel ? <div>
                  <dt>Saldo depois da compra</dt>
                  <dd className={saldoInsuficiente ? "neg" : "ok"}>
                    {saldoInsuficiente ? "Saldo insuficiente" : `両 ${formatarRyo(ryoDepois)} · ${formatarRyo(stokenDepois)} S Token`}
                  </dd>
                </div> : null}
              </>
            ) : null}
            <div>
              <dt>Estoque</dt>
              <dd>
                {ilimitado ? "Ilimitado" : esgotado ? "Esgotado" : item.estoque}
              </dd>
            </div>
          </dl>

          {!indisponivel && !autenticado ? (
            <a href="/auth/login" className="btn full">
              <NarutoText>Entrar com Discord para comprar</NarutoText>
            </a>
          ) : (
            <button
              type="button"
              className="btn full"
              disabled={indisponivel || esgotado || saldoInsuficiente}
              onClick={() => setModalAberto(true)}
            >
              <NarutoText>
                {indisponivel
                  ? "Fora de venda"
                  : esgotado
                  ? "Esgotado"
                  : saldoInsuficiente
                    ? `Faltam 両 ${formatarRyo(-saldoDepois)}`
                    : "Escolher quantidade"}
              </NarutoText>
            </button>
          )}

          <p className="hint">
            {indisponivel
              ? "A disponibilidade vem da loja do Iro."
              : esgotado
              ? "Este item voltará quando a staff repor o estoque."
              : saldoInsuficiente
                ? "Ganhe Ryō em missões e eventos do servidor."
                : tipoGiro
                  ? "Use uma unidade deste item no inventário para girar."
                  : "A staff entrega o item no RP depois da compra."}
          </p>
        </aside>

        <div className="it-info">
          <section className="it-desc" aria-labelledby="h-desc">
            <div className="it-sh">
              <h2 id="h-desc">
                <NarutoText>Sobre o item</NarutoText>
              </h2>
            </div>
            {item.descricaoLonga ? (
              <DescricaoMarkdown texto={item.descricaoLonga} />
            ) : (
              <p className="vazio tec-falha-txt">
                Falhando — descrição indisponível no ZIP.
              </p>
            )}
          </section>

          <section className="it-notas-panel" aria-labelledby="h-notas">
            <div className="it-sh">
              <h2 id="h-notas">
                <NarutoText>Informações</NarutoText>
              </h2>
            </div>
            <ul className="nchips">
              {notasTodas.map((n) => (
                <li
                  key={n.key}
                  className={`nchip nc-${n.cor}`}
                  style={{ "--nc": COR_NOTA[n.cor] } as CSSProperties}
                >
                  <span className="nl">
                    <NarutoText>{n.rotulo}</NarutoText>
                  </span>
                  <span className="nv">{n.valor}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {estilo ? (
        <section className="tecs" aria-labelledby="h-tecs">
          <div className="tecs-h">
            <div className="sec-h">
              <h2 id="h-tecs">
                <NarutoText>Técnicas</NarutoText>
              </h2>
              <span className="brush" aria-hidden="true" />
            </div>
          </div>
          <WikiEstilo estilo={estilo} />
        </section>
      ) : null}

      <ModalCompra
        aberto={modalAberto}
        item={item}
        saldo={saldo}
        descontoCupom={descontoCupom}
        onFechar={() => setModalAberto(false)}
      />
    </section>
  );
}
