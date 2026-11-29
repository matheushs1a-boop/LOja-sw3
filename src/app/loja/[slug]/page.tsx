"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useApp } from "@/context/AppContext";
import { SwIcon } from "@/components/Icons";
import { ModalCompra } from "@/components/ModalCompra";
import { NarutoText } from "@/components/NarutoText";
import {
  calcularPrecoExibicao,
  formatarRyo,
  RARIDADE_LABEL,
} from "@/lib/format";
import type { AbaTecnica, CorNotaItem, Raridade, TipoTecnica } from "@/types";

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

const TIPO_TECNICA_META: Record<
  TipoTecnica,
  { label: string; bg: string }
> = {
  basico: { label: "Básico", bg: "#9AA0A8" },
  especial: { label: "Especial", bg: "#F0A31E" },
  variante: { label: "Variante", bg: "#F5C04A" },
  passiva: { label: "Passiva", bg: "#5AA9F0" },
  combo: { label: "Combo", bg: "#B48CF5" },
  ultimate: { label: "Suprema", bg: "#F2544A" },
};

const TAG_CORES: Record<string, string> = {
  imbloqueável: "#111015",
  "sem armadura": "#8B2FD6",
  "ignora derrubada": "#D8262A",
  "ignora esquiva": "#C2185B",
  área: "#1F6FD6",
  projétil: "#4A3FB0",
  atordoa: "#9A5A00",
  finta: "#22735B",
  rápido: "#00796B",
};

const ABAS_TECNICA: { id: AbaTecnica; label: string }[] = [
  { id: "base", label: "Base" },
  { id: "despertar", label: "Despertar" },
  { id: "finalizacao", label: "Finalizações" },
];

function corDaTag(tag: string): string {
  return TAG_CORES[tag.trim().toLowerCase()] ?? "#5B4BB7";
}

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
                {/^#{1,3}\s+/.test(l) ? (
                  <strong>
                    {renderInlineMarkdown(l.replace(/^#{1,3}\s+/, ""))}
                  </strong>
                ) : (
                  renderInlineMarkdown(l)
                )}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

export default function LojaItemDetalhePage({
  params,
}: {
  params: { slug: string };
}) {
  const { itens, saldo, descontoCupom, autenticado, modoSupabase, isAdmin } =
    useApp();
  const [modalAberto, setModalAberto] = useState(false);

  const param = decodeURIComponent(params.slug);
  const item =
    itens.find((x) => x.slug === param || String(x.id) === param) ?? null;

  const tecnicas = useMemo(() => item?.tecnicas ?? [], [item?.tecnicas]);

  const abasVisiveis = useMemo(() => {
    if (isAdmin) return ABAS_TECNICA;
    return ABAS_TECNICA.filter((a) => tecnicas.some((t) => t.aba === a.id));
  }, [isAdmin, tecnicas]);

  const [abaAtiva, setAbaAtiva] = useState<AbaTecnica>(
    abasVisiveis[0]?.id ?? "base",
  );

  if (!item) {
    return (
      <section>
        <div className="ph">
          <h1>
            <NarutoText>Item não encontrado</NarutoText>
          </h1>
          <p>Este item pode ter sido removido ou o endereço está incorreto.</p>
        </div>
        <Link href="/loja" className="btn sm">
          <NarutoText>Voltar para a loja</NarutoText>
        </Link>
      </section>
    );
  }

  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const saldoDepois = saldo - precoFinal;
  const ilimitado = item.estoque === null;
  const esgotado = !ilimitado && item.estoque === 0;
  const saldoInsuficiente = autenticado && saldoDepois < 0;

  const notasAutomaticas: { rotulo: string; valor: string; cor: CorNotaItem }[] =
    [
      {
        rotulo: "Raridade",
        valor: RARIDADE_LABEL[item.raridade],
        cor: RARIDADE_COR_NOTA[item.raridade],
      },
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

  const abaSelecionada = abasVisiveis.some((a) => a.id === abaAtiva)
    ? abaAtiva
    : (abasVisiveis[0]?.id ?? "base");
  const tecnicasDaAba = tecnicas.filter((t) => t.aba === abaSelecionada);

  return (
    <section>
      <nav className="it-crumb" aria-label="Trilha de navegação">
        <Link href="/loja">Loja</Link>
        <span aria-hidden="true">›</span>
        <span>{item.categoria}</span>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{item.nome}</span>
      </nav>
      <div style={{ marginBottom: 16 }}>
        <Link href="/loja" className="btn sec sm">
          ← <NarutoText>Voltar para a loja</NarutoText>
        </Link>
      </div>

      <div className="item-page-grid">
        <aside
          className="it-buy"
          style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
        >
          <div className="sh-head">
            <div
              className="sh-art"
              style={{ "--rc": `var(--${item.raridade})` } as CSSProperties}
            >
              <SwIcon name={item.icone} className="" />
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

          <p className="sh-desc">{item.descricao}</p>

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
                両 {formatarRyo(precoFinal)}
              </dd>
            </div>
            {autenticado ? (
              <>
                <div>
                  <dt>Seu saldo</dt>
                  <dd>両 {formatarRyo(saldo)}</dd>
                </div>
                <div>
                  <dt>Saldo depois da compra</dt>
                  <dd className={saldoInsuficiente ? "neg" : "ok"}>
                    両 {formatarRyo(saldoDepois)}
                  </dd>
                </div>
              </>
            ) : null}
            <div>
              <dt>Estoque</dt>
              <dd>
                {ilimitado ? "Ilimitado" : esgotado ? "Esgotado" : item.estoque}
              </dd>
            </div>
          </dl>

          {modoSupabase && !autenticado ? (
            <a href="/auth/login" className="btn full">
              <NarutoText>Entrar com Discord para comprar</NarutoText>
            </a>
          ) : (
            <button
              type="button"
              className="btn full"
              disabled={esgotado || saldoInsuficiente}
              onClick={() => setModalAberto(true)}
            >
              <NarutoText>
                {esgotado
                  ? "Esgotado"
                  : saldoInsuficiente
                    ? `Faltam 両 ${formatarRyo(-saldoDepois)}`
                    : `Comprar por 両 ${formatarRyo(precoFinal)}`}
              </NarutoText>
            </button>
          )}

          <p className="hint">
            {esgotado
              ? "Este item voltará quando a staff repor o estoque."
              : saldoInsuficiente
                ? "Ganhe Ryō em missões e eventos do servidor."
                : "A staff entrega o item no RP depois da compra."}
          </p>
        </aside>

        <div style={{ display: "grid", gap: 16 }}>
          <div className="panel">
            <h2>
              <NarutoText>Sobre o item</NarutoText>
            </h2>
            {item.descricaoLonga ? (
              <DescricaoMarkdown texto={item.descricaoLonga} />
            ) : (
              <p className="note-s">
                {isAdmin
                  ? "Este item ainda não tem descrição longa cadastrada."
                  : "A staff ainda não escreveu a descrição deste item."}
              </p>
            )}
          </div>

          <div className="panel">
            <h2>
              <NarutoText>Notas</NarutoText>
            </h2>
            <div className="item-notes-list">
              {notasTodas.map((nota) => (
                <div className="item-note-chip nchip" key={nota.key}>
                  <span
                    className="item-note-label nl"
                    style={{ background: COR_NOTA[nota.cor] }}
                  >
                    <NarutoText>{nota.rotulo}</NarutoText>
                  </span>
                  <span className="item-note-val">{nota.valor}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <section style={{ maxWidth: 900, marginTop: 28 }}>
        <div className="sec-h">
          <h2>
            <NarutoText>Técnicas</NarutoText>
          </h2>
          <span className="brush" aria-hidden="true" />
        </div>

        <div className="panel">
          {abasVisiveis.length > 0 ? (
            <>
              <div
                className="tabs tec-tabs"
                role="tablist"
                aria-label="Abas de técnicas"
              >
                {abasVisiveis.map((aba) => {
                  const qtd = tecnicas.filter((t) => t.aba === aba.id).length;
                  return (
                    <button
                      key={aba.id}
                      type="button"
                      role="tab"
                      aria-selected={abaSelecionada === aba.id}
                      onClick={() => setAbaAtiva(aba.id)}
                      style={{ flex: 1, justifyContent: "center" }}
                    >
                      <NarutoText>{aba.label}</NarutoText>
                      <span className="cnt">{qtd}</span>
                    </button>
                  );
                })}
              </div>

              {tecnicasDaAba.length > 0 ? (
                <div style={{ display: "grid", gap: 16 }}>
                  {tecnicasDaAba.map((tec) => {
                    const tipoMeta = TIPO_TECNICA_META[tec.tipo];
                    return (
                      <article
                        key={tec.id}
                        className="tech-card tec"
                        style={
                          {
                            "--rc": `var(--${item.raridade})`,
                          } as CSSProperties
                        }
                      >
                        <div className="tech-head tec-h">
                          <h3>
                            <NarutoText>{tec.nome}</NarutoText>
                          </h3>
                          <span
                            className="tech-badge tbadge"
                            style={{ background: tipoMeta.bg }}
                          >
                            <NarutoText>{tipoMeta.label}</NarutoText>
                          </span>
                        </div>

                        <div className="tech-body">
                          {tec.midiaUrl ? (
                            <div className="tech-media tmedia">
                              {tec.midiaTipo === "video" ? (
                                <video
                                  src={tec.midiaUrl}
                                  autoPlay
                                  muted
                                  loop
                                  playsInline
                                  aria-label={`Demonstração de ${tec.nome}`}
                                />
                              ) : (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={tec.midiaUrl}
                                  alt={`Demonstração de ${tec.nome}`}
                                />
                              )}
                            </div>
                          ) : (
                            <div
                              className={`tech-media tmedia tech-placeholder${isAdmin ? " staff-ph" : ""}`}
                              aria-hidden="true"
                            >
                              <SwIcon name={item.icone} className="i" />
                              <small>
                                {isAdmin
                                  ? "Sem mídia: adicione na edição"
                                  : "Sem demonstração"}
                              </small>
                            </div>
                          )}

                          <div className="tech-info">
                            <div className="tech-desc tdesc">
                              {tec.descricao}
                            </div>
                            {tec.tags.length > 0 ? (
                              <div className="tech-tags">
                                {tec.tags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="tech-tag ttag"
                                    style={{ background: corDaTag(tag) }}
                                  >
                                    <NarutoText>{tag}</NarutoText>
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {tec.stats.length > 0 ? (
                          <div
                            className="tech-stats tstats"
                            style={{
                              gridTemplateColumns: `repeat(${tec.stats.length}, 1fr)`,
                            }}
                          >
                            {tec.stats.map((st, idx) => (
                              <div key={idx}>
                                <small>{st.rotulo}</small>
                                <b>{st.valor}</b>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="empty">
                  <b>
                    <NarutoText>Nenhuma técnica nesta aba</NarutoText>
                  </b>
                  Ainda não há técnicas cadastradas nesta categoria.
                </div>
              )}
            </>
          ) : (
            <div className="empty">
              <b>
                <NarutoText>Este item não tem técnicas</NarutoText>
              </b>
              Ele é usado só como está descrito acima.
            </div>
          )}
        </div>
      </section>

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
