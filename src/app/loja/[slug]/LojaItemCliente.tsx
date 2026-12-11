"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import "@/components/item-wiki.css";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { ThumbItem } from "@/components/ThumbItem";
import { NarutoText } from "@/components/NarutoText";
import { WikiEstilo } from "@/components/golpes/WikiEstilo";
import { removerTecnicaEstiloItem } from "@/app/loja/staff-actions";
import {
  calcularPrecoExibicao,
  formatarRyo,
  itemVisivelNaLoja,
  RARIDADE_LABEL,
} from "@/lib/format";
import { tipoGiroDoItem } from "@/lib/giros";
import { podeVoltarPeloHistoricoDaLoja } from "@/lib/retorno-loja";
import {
  abasDoEstilo,
  ASPECTO_LABEL,
  golpeParaTecnicaImportavel,
  type Estilo,
  type Golpe,
} from "@/lib/golpes";
import type { DetalhesItemLoja } from "@/lib/supabase/catalogo";
import type { AbaTecnica, CorNotaItem, NotaItem, Raridade } from "@/types";
import { MoedaRyo } from "@/components/MoedaRyo";
import { SwIcon } from "@/components/Icons";
import type { TecnicaInicialEditor } from "@/components/staff/FerramentasItemStaff";

const ModalCompra = dynamic(
  () => import("@/components/ModalCompra").then((m) => m.ModalCompra),
  { ssr: false },
);
const EditorItem = dynamic(
  () => import("@/app/admin/itens/EditorItem").then((m) => m.EditorItem),
  { ssr: false },
);
const BotaoEditarNota = dynamic(
  () => import("@/components/staff/FerramentasItemStaff").then((m) => m.BotaoEditarNota),
  { ssr: false },
);
const BotaoRemoverNota = dynamic(
  () => import("@/components/staff/FerramentasItemStaff").then((m) => m.BotaoRemoverNota),
  { ssr: false },
);
const EditorDescricaoItem = dynamic(
  () => import("@/components/staff/FerramentasItemStaff").then((m) => m.EditorDescricaoItem),
  { ssr: false },
);
const SheetNotaItem = dynamic(
  () => import("@/components/staff/FerramentasItemStaff").then((m) => m.SheetNotaItem),
  { ssr: false },
);
const SheetTecnica = dynamic(
  () => import("@/components/staff/FerramentasItemStaff").then((m) => m.SheetTecnica),
  { ssr: false },
);
const TecnicasDoBanco = dynamic(
  () => import("@/components/staff/FerramentasItemStaff").then((m) => m.TecnicasDoBanco),
);

const COR_NOTA: Record<CorNotaItem, string> = {
  verde: "#177A43",
  azul: "#2862C2",
  roxo: "#6B3FA0",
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
    <div className="md md-body">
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

        if (linhas.every((l) => /^[-*]\s+/.test(l))) {
          return (
            <ul key={idx}>
              {linhas.map((l, li) => (
                <li key={li}>{renderInlineMarkdown(l.replace(/^[-*]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }

        if (linhas.every((l) => /^\d+[.)]\s+/.test(l))) {
          return (
            <ol key={idx}>
              {linhas.map((l, li) => (
                <li key={li}>{renderInlineMarkdown(l.replace(/^\d+[.)]\s+/, ""))}</li>
              ))}
            </ol>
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
  detalhes,
}: {
  slug: string;
  estiloId: string | null;
  detalhes: DetalhesItemLoja | null;
}) {
  const router = useRouter();
  const queryVoltar = useSearchParams().get("voltar");
  const voltarPara = queryVoltar ? `/loja?${new URLSearchParams(queryVoltar)}` : "/loja";
  const voltarPeloHistorico = (event: { preventDefault: () => void }) => {
    if (!podeVoltarPeloHistoricoDaLoja()) return;
    event.preventDefault();
    router.back();
  };
  const { itens, saldo, descontoCupom, autenticado, usuarioAtual, isAdmin, mostrarToast } = useApp();
  const [modalAberto, setModalAberto] = useState(false);
  // Ferramentas do Modo Staff
  const [editandoItem, setEditandoItem] = useState(false);
  const [editandoDesc, setEditandoDesc] = useState(false);
  const [notaEditor, setNotaEditor] = useState<{ nota: NotaItem | null; chave: number } | null>(null);
  const [tecAba, setTecAba] = useState<AbaTecnica>("base");
  const [tecEditor, setTecEditor] = useState<{
    tecnica: TecnicaInicialEditor | null;
    substituirIndice?: number;
    chave: number;
  } | null>(null);
  const [excluindoGolpeEstilo, setExcluindoGolpeEstilo] = useState<{ golpe: Golpe; indice: number } | null>(null);
  const [pendenteExclusao, iniciarExclusao] = useTransition();

  const [estilo, setEstilo] = useState<Estilo | null>(null);
  const [carregandoEstilo, setCarregandoEstilo] = useState(Boolean(estiloId));

  useEffect(() => {
    if (!estiloId || !/^[a-z0-9_-]+$/.test(estiloId)) {
      setEstilo(null);
      setCarregandoEstilo(false);
      return;
    }
    let vivo = true;
    setCarregandoEstilo(true);
    fetch(`/estilos/${estiloId}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Estilo>) : null))
      .then((dados) => {
        if (vivo) {
          setEstilo(dados);
          setCarregandoEstilo(false);
        }
      })
      .catch(() => {
        if (vivo) {
          setEstilo(null);
          setCarregandoEstilo(false);
        }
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
  const resumo =
    itens.find(
      (x) =>
        (isAdmin || itemVisivelNaLoja(x)) &&
        (x.slug === param || x.estiloId === param || String(x.id) === param),
    ) ?? null;

  const [detalhesRemotos, setDetalhesRemotos] = useState<{ base: typeof detalhes; dados: NonNullable<typeof detalhes> } | null>(null);
  const itemId = resumo?.id;
  const estiloItem = resumo?.estiloId;
  useEffect(() => {
    if (!itemId) return;
    let requisicao: AbortController | undefined;
    const atualizar = () => {
      requisicao?.abort();
      const controller = new AbortController();
      requisicao = controller;
      const params = new URLSearchParams({ escopo: "detalhe-item", id: String(itemId) });
      if (estiloItem) params.set("estilo", estiloItem);
      void fetch(`/api/sincronizar?${params}`, { signal: controller.signal })
        .then(async (r) => {
          if (!r.ok) return;
          const dados = await r.json() as NonNullable<typeof detalhes>;
          if (!controller.signal.aborted) setDetalhesRemotos({ base: detalhes, dados });
        }).catch(() => {});
    };
    if (detalhes?.id !== itemId) atualizar();
    window.addEventListener("sw3:catalogo-atualizado", atualizar);
    return () => {
      requisicao?.abort();
      window.removeEventListener("sw3:catalogo-atualizado", atualizar);
    };
  }, [detalhes, estiloItem, itemId]);
  const ficha = detalhesRemotos?.base === detalhes ? detalhesRemotos.dados : detalhes;
  const item = resumo && ficha?.id === resumo.id ? { ...resumo, ...ficha } : resumo;

  const tecnicasEstiloImportaveis = useMemo(
    () => (estilo ? estilo.golpes.map(golpeParaTecnicaImportavel) : []),
    [estilo],
  );

  const abasDisponiveisEditor = useMemo<[string, string][]>(() => {
    const mapa = new Map<string, string>();
    for (const t of item?.tecnicas ?? []) {
      mapa.set(t.aba, t.abaRotulo || t.aba);
    }
    if (estilo && !item?.tecnicasGerenciadas) {
      for (const a of abasDoEstilo(estilo.golpes)) {
        if (!mapa.has(a.id)) mapa.set(a.id, a.rotulo);
      }
    }
    return Array.from(mapa.entries());
  }, [estilo, item?.tecnicas, item?.tecnicasGerenciadas]);

  if (!item) {
    return (
      <section>
        <div className="ph">
          <h1>
            <NarutoText>Item não encontrado</NarutoText>
          </h1>
          <p>Falhando — este item pode ter sido removido ou o endereço está incorreto.</p>
        </div>
        <Link href={voltarPara} scroll={queryVoltar === null} onNavigate={voltarPeloHistorico} className="btn sm">
          <NarutoText>Voltar para a loja</NarutoText>
        </Link>
      </section>
    );
  }

  const tipoGiro = tipoGiroDoItem(item.lethItemId);
  const precoFinal = calcularPrecoExibicao(item, descontoCupom);
  const saldoStoken = Math.max(0, Math.trunc(usuarioAtual?.stoken ?? 0));
  const ilimitado = item.estoque === null;
  const indisponivel = item.ativo === false || precoFinal <= 0;
  const esgotado = !indisponivel && !ilimitado && item.estoque === 0;
  const usandoEstiloEstatico = Boolean(estilo && !item.tecnicasGerenciadas);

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
    ...notasAutomaticas.map((n, i) => ({
      ...n,
      key: `auto-${i}`,
      notaObj: undefined as NotaItem | undefined,
    })),
    ...(item.notas ?? []).map((n) => ({
      rotulo: n.rotulo,
      valor: n.valor,
      cor: n.cor,
      key: `nota-${n.id}`,
      notaObj: n as NotaItem | undefined,
    })),
  ];

  const confirmarExcluirGolpeEstilo = () => {
    const alvo = excluindoGolpeEstilo;
    if (!alvo) return;
    iniciarExclusao(async () => {
      const r = await removerTecnicaEstiloItem({
        itemId: item.id,
        tecnicas: tecnicasEstiloImportaveis,
        removerIndice: alvo.indice,
      });
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return;
      }
      mostrarToast(`Técnica “${alvo.golpe.nome}” excluída.`);
      setExcluindoGolpeEstilo(null);
      router.refresh();
    });
  };

  return (
    <section
      aria-labelledby="itNome"
      style={{ "--rc": item.cor || `var(--${item.raridade})` } as CSSProperties}
    >
      <nav className="it-crumb" aria-label="Trilha de navegação">
        <Link href={voltarPara} scroll={queryVoltar === null} onNavigate={voltarPeloHistorico}>Loja</Link>
        <span aria-hidden="true">›</span>
        <Link href={`/loja?categoria=${encodeURIComponent(item.categoria)}`}>
          {item.categoria}
        </Link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{item.nome}</span>
      </nav>
      <div className="it-back" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <Link href={voltarPara} scroll={queryVoltar === null} onNavigate={voltarPeloHistorico} className="btn sec sm">
          <SwIcon name="i-back" />
          <NarutoText>Voltar para a loja</NarutoText>
        </Link>
        {isAdmin ? (
          <button type="button" className="btn sec sm" onClick={() => setEditandoItem(true)}>
            <SwIcon name="i-edit" />
            <NarutoText>Editar item</NarutoText>
          </button>
        ) : null}
      </div>

      <div className="it-top">
        <aside
          className="it-buy"
          aria-label="Compra"
          style={{ "--rc": item.cor || `var(--${item.raridade})` } as CSSProperties}
        >
          <div className="sh-head">
            <div
              className="sh-art tbs"
              style={{ "--rc": item.cor || `var(--${item.raridade})` } as CSSProperties}
            >
              <ThumbItem src={item.imagemUrl} alt={item.nome} size={98} moldura priority />
            </div>
            <div>
              <h1 id="itNome" tabIndex={-1} className="sr-focus">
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
            {item.semDadosZip ? "Falhando" : item.descricao || "Sem descrição curta."}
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
              <div>
                <dt>Seu saldo</dt>
                <dd><MoedaRyo /> {formatarRyo(saldo)} S Ryō · <MoedaRyo token /> {formatarRyo(saldoStoken)} S Token</dd>
              </div>
            ) : null}
            <div>
              <dt>Estoque</dt>
              <dd>
                {ilimitado ? "Ilimitado" : esgotado ? "Esgotado" : item.estoque}
              </dd>
            </div>
          </dl>

          {!indisponivel && !autenticado ? (
            <a href={`/auth/discord?next=${encodeURIComponent(`/loja/${item.slug}`)}`} className="btn full">
              <NarutoText>Entrar com Discord para comprar</NarutoText>
            </a>
          ) : (
            <button
              type="button"
              className="btn full"
              data-som="ui_clique"
              data-som-hover="ui_hover"
              disabled={indisponivel || esgotado}
              onClick={() => setModalAberto(true)}
            >
              {indisponivel ? (
                <NarutoText>Fora de venda</NarutoText>
              ) : esgotado ? (
                <NarutoText>Esgotado</NarutoText>
              ) : (
                <NarutoText>Comprar</NarutoText>
              )}
            </button>
          )}

          <p className="hint">
            {indisponivel
              ? "A disponibilidade vem da loja do Iro."
              : esgotado
              ? "Este item voltará quando a staff repor o estoque."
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
              {isAdmin && !editandoDesc ? (
                <button type="button" className="btn sec sm" onClick={() => setEditandoDesc(true)}>
                  <NarutoText>Editar descrição</NarutoText>
                </button>
              ) : null}
            </div>
            {isAdmin && editandoDesc ? (
              <EditorDescricaoItem
                itemId={item.id}
                textoAtual={item.descricaoLonga ?? ""}
                onFechar={() => setEditandoDesc(false)}
              />
            ) : item.descricaoLonga ? (
              <DescricaoMarkdown texto={item.descricaoLonga} />
            ) : (
              <p className="vazio tec-falha-txt">
                Sem descrição longa cadastrada.
              </p>
            )}
          </section>

          <section className="it-notas-panel" aria-labelledby="h-notas">
            <div className="it-sh">
              <h2 id="h-notas">
                <NarutoText>Informações</NarutoText>
              </h2>
              {isAdmin ? (
                <button
                  type="button"
                  className="btn sec sm"
                  onClick={() => setNotaEditor({ nota: null, chave: Date.now() })}
                >
                  <NarutoText>Adicionar nota</NarutoText>
                </button>
              ) : null}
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
                  {isAdmin && n.notaObj ? (
                    <>
                      <BotaoEditarNota
                        rotulo={n.rotulo}
                        onClick={() => setNotaEditor({ nota: n.notaObj!, chave: Date.now() })}
                      />
                      <BotaoRemoverNota itemId={item.id} notaId={n.notaObj.id} rotulo={n.rotulo} />
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <section className="tecs" aria-labelledby="h-tecs">
        <div className="tecs-h">
          <div className="sec-h">
            <h2 id="h-tecs">
              <NarutoText>Técnicas</NarutoText>
            </h2>
            <span className="brush" aria-hidden="true" />
          </div>
          {isAdmin ? (
            <button
              type="button"
              className="btn sm"
              onClick={() => setTecEditor({ tecnica: null, chave: Date.now() })}
            >
              <SwIcon name="i-plus" />
              <NarutoText>Nova técnica</NarutoText>
            </button>
          ) : null}
        </div>

        {item.tecnicasGerenciadas ? (
          <TecnicasDoBanco
            itemId={item.id}
            tecnicas={item.tecnicas ?? []}
            staff={isAdmin}
            aba={tecAba}
            onAba={setTecAba}
            onEditar={(t) => setTecEditor({ tecnica: t, chave: Date.now() })}
            podeRestaurar={Boolean(item.estiloId)}
          />
        ) : (
          <>
            {(item.tecnicas?.length ?? 0) > 0 || (isAdmin && !estilo && !carregandoEstilo) ? (
              <TecnicasDoBanco
                itemId={item.id}
                tecnicas={item.tecnicas ?? []}
                staff={isAdmin}
                aba={tecAba}
                onAba={setTecAba}
                onEditar={(t) => setTecEditor({ tecnica: t, chave: Date.now() })}
              />
            ) : null}
            {estilo ? (
              <WikiEstilo
                estilo={estilo}
                staff={isAdmin}
                onEditarGolpe={(golpe, indiceGlobal) => {
                  const conv = golpeParaTecnicaImportavel(golpe);
                  setTecEditor({
                    tecnica: {
                      aba: conv.aba,
                      abaRotulo: conv.abaRotulo,
                      nome: conv.nome,
                      tipo: conv.tipo,
                      descricao: conv.descricao,
                      comando: conv.comando,
                      condicoes: conv.condicoes,
                      requisitos: conv.requisitos,
                      detalhes: conv.detalhes,
                      midiaUrl: conv.midiaUrl,
                      midiaTipo: conv.midiaUrl ? "imagem" : null,
                      tags: conv.tags,
                      stats: conv.stats,
                    },
                    substituirIndice: indiceGlobal,
                    chave: Date.now(),
                  });
                }}
                onExcluirGolpe={(golpe, indiceGlobal) =>
                  setExcluindoGolpeEstilo({ golpe, indice: indiceGlobal })
                }
              />
            ) : carregandoEstilo ? (
              <div className="tec-panel">
                <div className="carregamento-painel">
                  <IndicadorCarregamento texto="Carregando técnicas…" />
                </div>
              </div>
            ) : (item.tecnicas?.length ?? 0) > 0 || isAdmin ? null : (
              <div className="tec-panel">
                <div className="empty">
                  <b className="tec-falha-txt">
                    <NarutoText>Falhando</NarutoText>
                  </b>
                  Este item está sem comando ou golpes no catálogo.
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {isAdmin ? (
        <>
          {editandoItem ? (
            <EditorItem
              item={item}
              fechar={() => setEditandoItem(false)}
              concluido={(mensagem, excluido) => {
                setEditandoItem(false);
                mostrarToast(mensagem);
                if (excluido) {
                  router.push("/loja");
                } else {
                  router.refresh();
                }
              }}
            />
          ) : null}

          {notaEditor ? (
            <SheetNotaItem
              key={notaEditor.chave}
              itemId={item.id}
              nota={notaEditor.nota}
              aberto
              onFechar={() => setNotaEditor(null)}
            />
          ) : null}

          {tecEditor ? (
            <SheetTecnica
              key={tecEditor.chave}
              itemId={item.id}
              tecnica={tecEditor.tecnica}
              abaInicial={tecAba}
              abasExistentes={abasDisponiveisEditor}
              importarEstilo={
                usandoEstiloEstatico && !tecEditor.tecnica?.id
                  ? {
                      tecnicas: tecnicasEstiloImportaveis,
                      ...(tecEditor.substituirIndice !== undefined
                        ? { substituirIndice: tecEditor.substituirIndice }
                        : {}),
                    }
                  : undefined
              }
              aberto
              onFechar={() => setTecEditor(null)}
            />
          ) : null}

          <BottomSheet
            aberto={Boolean(excluindoGolpeEstilo)}
            tituloId="h-excluir-tec-estilo"
            onFechar={() => {
              if (!pendenteExclusao) setExcluindoGolpeEstilo(null);
            }}
          >
            <h2 id="h-excluir-tec-estilo" style={{ fontSize: "1.35rem", marginBottom: 8 }}>
              <NarutoText>{`Excluir “${excluindoGolpeEstilo?.golpe.nome ?? ""}”?`}</NarutoText>
            </h2>
            <p className="sh-desc">
              A técnica some da página do item para todos os jogadores. Você poderá restaurar o catálogo padrão depois se precisar.
            </p>
            <div className="acts" style={{ marginTop: 16 }}>
              <button
                type="button"
                className="btn sec"
                disabled={pendenteExclusao}
                onClick={() => setExcluindoGolpeEstilo(null)}
              >
                <NarutoText>Cancelar</NarutoText>
              </button>
              <button
                type="button"
                className="btn"
                disabled={pendenteExclusao}
                onClick={confirmarExcluirGolpeEstilo}
              >
                <NarutoText>{pendenteExclusao ? "Excluindo..." : "Excluir técnica"}</NarutoText>
              </button>
            </div>
          </BottomSheet>
        </>
      ) : null}

      {modalAberto ? (
        <ModalCompra
          aberto={modalAberto}
          item={item}
          saldo={saldo}
          descontoCupom={descontoCupom}
          onFechar={() => setModalAberto(false)}
        />
      ) : null}
    </section>
  );
}
