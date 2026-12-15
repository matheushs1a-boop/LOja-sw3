"use client";

import "@/components/item-wiki.css";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useMemo, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { corCategoriaRyo } from "@/components/ArteItemRyo";
import { ThumbRyo } from "@/components/CompraRyo";
import { COR_NOTA, DescricaoMarkdown } from "@/components/DescricaoMarkdown";
import { SwIcon } from "@/components/Icons";
import { MoedaRyoBot } from "@/components/MoedaRyo";
import { NarutoText } from "@/components/NarutoText";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import { dadosGrupo, estoqueTexto, grupoRyo, rotuloCategoria, textoRequisito, usosTexto } from "@/lib/loja-ryo";
import { invalidarVitrineRyo } from "@/lib/loja-ryo-cache";
import { podeVoltarPeloHistoricoDaLoja } from "@/lib/retorno-loja";
import type { AbaTecnica, CorNotaItem, NotaItem, TecnicaItem, TipoTecnica } from "@/types";
import type { AcoesItemStaff, TecnicaInicialEditor } from "@/components/staff/FerramentasItemStaff";
import type { ContaRyo, DetalheItemRyo } from "@/app/loja/ryo-actions";
import {
  adicionarNotaItemRyo,
  editarNotaItemRyo,
  mudarSituacaoItemRyo,
  removerNotaItemRyo,
  removerTecnicaItemRyo,
  reordenarTecnicasItemRyo,
  salvarDescricaoItemRyo,
  salvarTecnicaItemRyo,
} from "@/app/loja/ryo-item-actions";

const CompraRyo = dynamic(() => import("@/components/CompraRyo").then((m) => m.CompraRyo), { ssr: false });
const EditorItemRyo = dynamic(() => import("@/components/staff/EditorItemRyo").then((m) => m.EditorItemRyo), { ssr: false });
const ferramentas = () => import("@/components/staff/FerramentasItemStaff");
const BotaoEditarNota = dynamic(() => ferramentas().then((m) => m.BotaoEditarNota), { ssr: false });
const BotaoRemoverNota = dynamic(() => ferramentas().then((m) => m.BotaoRemoverNota), { ssr: false });
const EditorDescricaoItem = dynamic(() => ferramentas().then((m) => m.EditorDescricaoItem), { ssr: false });
const SheetNotaItem = dynamic(() => ferramentas().then((m) => m.SheetNotaItem), { ssr: false });
const SheetTecnica = dynamic(() => ferramentas().then((m) => m.SheetTecnica), { ssr: false });
const TecnicasDoBanco = dynamic(() => ferramentas().then((m) => m.TecnicasDoBanco));

/** As mesmas ferramentas da loja de S Ryō, gravando nas tabelas da Loja de Ryō (0073). Sem upload: só link (REGRAS L3). */
const ACOES_ITEM_RYO: AcoesItemStaff = {
  salvarDescricao: salvarDescricaoItemRyo,
  adicionarNota: adicionarNotaItemRyo,
  editarNota: editarNotaItemRyo,
  removerNota: removerNotaItemRyo,
  salvarTecnica: salvarTecnicaItemRyo,
  removerTecnica: removerTecnicaItemRyo,
  reordenarTecnicas: reordenarTecnicasItemRyo,
  uploadMidia: null,
};

const Ryo = MoedaRyoBot;

export function LojaRyoItemCliente({ detalhe, conta: contaInicial }: { detalhe: DetalheItemRyo; conta: ContaRyo | null }) {
  const router = useRouter();
  const { autenticado, isAdmin, mostrarToast } = useApp();
  const item = detalhe;
  const [conta, setConta] = useState(contaInicial);
  const [comprando, setComprando] = useState(false);
  const [editandoItem, setEditandoItem] = useState(false);
  const [editandoDesc, setEditandoDesc] = useState(false);
  const [notaEditor, setNotaEditor] = useState<{ nota: NotaItem | null; chave: number } | null>(null);
  const [tecEditor, setTecEditor] = useState<{ tecnica: TecnicaInicialEditor | null; chave: number } | null>(null);
  const [tecAba, setTecAba] = useState<AbaTecnica>("base");
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);
  const [mudando, iniciar] = useTransition();

  const cor = corCategoriaRyo(rotuloCategoria(item.categoria));
  const grupo = dadosGrupo(grupoRyo(item.categoria));
  const esgotado = item.a_venda && item.quantidade <= 0;

  const notas: NotaItem[] = useMemo(
    () => item.notas.map((n) => ({ id: n.id, rotulo: n.rotulo, valor: n.valor, cor: n.cor as CorNotaItem, ordem: n.ordem })),
    [item.notas],
  );
  const tecnicas: TecnicaItem[] = useMemo(
    () =>
      item.tecnicas.map((t) => ({
        id: t.id, aba: t.aba, abaRotulo: t.aba_rotulo, nome: t.nome, tipo: t.tipo as TipoTecnica, descricao: t.descricao,
        comando: t.comando, condicoes: t.condicoes, requisitos: t.requisitos, detalhes: t.detalhes,
        midiaUrl: t.midia_url, midiaTipo: t.midia_tipo, tags: t.tags, stats: t.stats, ordem: t.ordem,
      })),
    [item.tecnicas],
  );
  const abasExistentes = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const t of tecnicas) if (!mapa.has(t.aba)) mapa.set(t.aba, t.abaRotulo || t.aba);
    return [...mapa.entries()];
  }, [tecnicas]);

  const voltarPara = "/loja?loja=ryo";
  const voltarPeloHistorico = (e: { preventDefault: () => void }) => {
    if (!podeVoltarPeloHistoricoDaLoja()) return;
    e.preventDefault();
    router.back();
  };

  const mudarSituacao = (acao: "retirar" | "reativar" | "excluir") => {
    iniciar(async () => {
      try {
        const r = await mudarSituacaoItemRyo({ itemId: item.id, acao });
        if (!r.ok) {
          mostrarToast(r.mensagem, { erro: true });
          return;
        }
        invalidarVitrineRyo();
        if (acao === "excluir") {
          mostrarToast(`“${item.nome}” excluído da Loja de Ryō. Compras e inventários continuam.`);
          router.push(voltarPara);
          return;
        }
        mostrarToast(acao === "retirar" ? "Item retirado da venda" : "Item de volta à venda");
        setConfirmarExcluir(false);
        router.refresh();
      } catch {
        mostrarToast("Não foi possível falar com o servidor. Tente de novo.", { erro: true });
      }
    });
  };

  const situacao = item.expirado ? "Prazo encerrado" : !item.ativo ? "Retirado da venda" : item.valor <= 0 ? "Sem preço" : null;
  const mostrarDesc = isAdmin || Boolean(item.descricao_longa);
  const mostrarNotas = isAdmin || notas.length > 0;
  const mostrarTecs = isAdmin || tecnicas.length > 0;

  return (
    <section aria-labelledby="itNome" style={{ "--rc": cor } as CSSProperties}>
      <nav className="it-crumb" aria-label="Trilha de navegação">
        <Link href={voltarPara} onNavigate={voltarPeloHistorico}>Loja de Ryō</Link>
        <span aria-hidden="true">›</span>
        <span>{grupo.nome}</span>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{item.nome}</span>
      </nav>
      <div className="it-back" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <Link href={voltarPara} onNavigate={voltarPeloHistorico} className="btn sec sm">
          <SwIcon name="i-back" />
          <NarutoText>Voltar para a loja</NarutoText>
        </Link>
        {isAdmin ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn sec sm" onClick={() => setEditandoItem(true)}>
              <SwIcon name="i-edit" />
              <NarutoText>Editar item</NarutoText>
            </button>
            {item.ativo ? (
              <button type="button" className="btn sec sm" disabled={mudando} onClick={() => mudarSituacao("retirar")}>
                <NarutoText>Retirar da venda</NarutoText>
              </button>
            ) : (
              <button type="button" className="btn sec sm" disabled={mudando} onClick={() => mudarSituacao("reativar")}>
                <NarutoText>Reativar</NarutoText>
              </button>
            )}
            <button type="button" className="btn sec sm" disabled={mudando} onClick={() => setConfirmarExcluir(true)}>
              <SwIcon name="i-x" />
              <NarutoText>Excluir</NarutoText>
            </button>
          </div>
        ) : null}
      </div>

      <div className="it-top">
        <aside className="it-buy" aria-label="Compra" style={{ "--rc": cor } as CSSProperties}>
          <div className="sh-head">
            <div className="sh-art tbs" style={{ "--rc": cor } as CSSProperties}>
              <ThumbRyo item={item} size={98} />
            </div>
            <div>
              <h1 id="itNome" tabIndex={-1} className="sr-focus">
                <NarutoText>{item.nome}</NarutoText>
              </h1>
              <p className="rar" style={{ "--rc": cor } as CSSProperties}>
                <i aria-hidden="true" />
                {grupo.nome} · {rotuloCategoria(item.categoria)} · ID {item.id}
              </p>
            </div>
          </div>

          <p className="sh-desc">{item.descricao || "Sem descrição curta."}</p>

          <dl className="ledger">
            <div>
              <dt>Preço</dt>
              <dd>{item.valor > 0 ? (<><Ryo /> {formatarRyo(item.valor)} Ryō</>) : "Sem preço"}</dd>
            </div>
            {conta ? (
              <div>
                <dt>Seu saldo</dt>
                <dd><Ryo /> {formatarRyo(conta.ryo)} Ryō</dd>
              </div>
            ) : null}
            <div>
              <dt>Estoque</dt>
              <dd>{item.infinito && item.a_venda ? "∞ (infinito)" : estoqueTexto(item)}</dd>
            </div>
            <div>
              <dt>Usos</dt>
              <dd>{usosTexto(item.usos)}</dd>
            </div>
            {item.requisitos.length > 0 ? (
              <div>
                <dt>Requisitos</dt>
                <dd>{item.requisitos.map(textoRequisito).join(" · ")}</dd>
              </div>
            ) : null}
            {item.disponivel_ate ? (
              <div>
                <dt>{item.expirado ? "Venda encerrada em" : "À venda até"}</dt>
                <dd>{formatarDataBrasilia(item.disponivel_ate)}</dd>
              </div>
            ) : null}
            {situacao && isAdmin ? (
              <div>
                <dt>Situação</dt>
                <dd>{situacao}</dd>
              </div>
            ) : null}
          </dl>

          {!autenticado ? (
            <a href={`/auth/discord?next=${encodeURIComponent(`/loja/ryo/${item.id}`)}`} className="btn full">
              <NarutoText>Entrar com Discord para comprar</NarutoText>
            </a>
          ) : (
            <button
              type="button"
              className="btn full"
              data-som="ui_clique"
              data-som-hover="ui_hover"
              disabled={!item.a_venda || esgotado}
              onClick={() => setComprando(true)}
            >
              <NarutoText>{!item.a_venda ? "Fora de venda" : esgotado ? "Esgotado" : "Comprar"}</NarutoText>
            </button>
          )}
          <p className="hint">
            {!item.a_venda
              ? "A disponibilidade vem da loja do Iro."
              : "Paga em Ryō. O item vai para o inventário do bot; use-o pelos comandos do RP."}
          </p>
        </aside>

        {mostrarDesc || mostrarNotas ? (
          <div className="it-info">
            {mostrarDesc ? (
              <section className="it-desc" aria-labelledby="h-desc">
                <div className="it-sh">
                  <h2 id="h-desc">
                    <NarutoText>Sobre o item</NarutoText>
                  </h2>
                  {isAdmin && !editandoDesc ? (
                    <button type="button" className="btn sec sm" onClick={() => setEditandoDesc(true)}>
                      <NarutoText>{item.descricao_longa ? "Editar descrição" : "Adicionar descrição"}</NarutoText>
                    </button>
                  ) : null}
                </div>
                {isAdmin && editandoDesc ? (
                  <EditorDescricaoItem
                    itemId={item.id}
                    acoes={ACOES_ITEM_RYO}
                    textoAtual={item.descricao_longa ?? ""}
                    onFechar={() => setEditandoDesc(false)}
                  />
                ) : item.descricao_longa ? (
                  <DescricaoMarkdown texto={item.descricao_longa} />
                ) : (
                  <p className="vazio">Sem descrição longa. Só a staff vê esta seção vazia.</p>
                )}
              </section>
            ) : null}

            {mostrarNotas ? (
              <section className="it-notas-panel" aria-labelledby="h-notas">
                <div className="it-sh">
                  <h2 id="h-notas">
                    <NarutoText>Informações</NarutoText>
                  </h2>
                  {isAdmin ? (
                    <button type="button" className="btn sec sm" onClick={() => setNotaEditor({ nota: null, chave: Date.now() })}>
                      <NarutoText>Adicionar nota</NarutoText>
                    </button>
                  ) : null}
                </div>
                {notas.length > 0 ? (
                  <ul className="nchips">
                    {notas.map((n) => (
                      <li key={n.id} className={`nchip nc-${n.cor}`} style={{ "--nc": COR_NOTA[n.cor] } as CSSProperties}>
                        <span className="nl">
                          <NarutoText>{n.rotulo}</NarutoText>
                        </span>
                        <span className="nv">{n.valor}</span>
                        {isAdmin ? (
                          <>
                            <BotaoEditarNota rotulo={n.rotulo} onClick={() => setNotaEditor({ nota: n, chave: Date.now() })} />
                            <BotaoRemoverNota itemId={item.id} acoes={ACOES_ITEM_RYO} notaId={n.id} rotulo={n.rotulo} />
                          </>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="vazio">Nenhuma nota ainda. Só a staff vê esta seção vazia.</p>
                )}
              </section>
            ) : null}
          </div>
        ) : null}
      </div>

      {mostrarTecs ? (
        <section className="tecs" aria-labelledby="h-tecs">
          <div className="tecs-h">
            <div className="sec-h">
              <h2 id="h-tecs">
                <NarutoText>Técnicas</NarutoText>
              </h2>
              <span className="brush" aria-hidden="true" />
            </div>
            {isAdmin ? (
              <button type="button" className="btn sm" onClick={() => setTecEditor({ tecnica: null, chave: Date.now() })}>
                <SwIcon name="i-plus" />
                <NarutoText>Nova técnica</NarutoText>
              </button>
            ) : null}
          </div>
          <TecnicasDoBanco
            itemId={item.id}
            acoes={ACOES_ITEM_RYO}
            tecnicas={tecnicas}
            staff={isAdmin}
            aba={tecAba}
            onAba={setTecAba}
            onEditar={(t) => setTecEditor({ tecnica: t, chave: Date.now() })}
          />
        </section>
      ) : null}

      {isAdmin ? (
        <>
          {editandoItem ? (
            <EditorItemRyo
              item={item}
              fechar={() => setEditandoItem(false)}
              concluido={(r) => {
                setEditandoItem(false);
                invalidarVitrineRyo();
                if ("mudou" in r) mostrarToast(r.mensagem, { erro: true });
                else mostrarToast("Item salvo. O bot mostra a mudança na próxima abertura da loja.");
                router.refresh();
              }}
            />
          ) : null}
          {notaEditor ? (
            <SheetNotaItem
              key={notaEditor.chave}
              itemId={item.id}
              acoes={ACOES_ITEM_RYO}
              nota={notaEditor.nota}
              aberto
              onFechar={() => setNotaEditor(null)}
            />
          ) : null}
          {tecEditor ? (
            <SheetTecnica
              key={tecEditor.chave}
              itemId={item.id}
              acoes={ACOES_ITEM_RYO}
              tecnica={tecEditor.tecnica}
              abaInicial={tecAba}
              abasExistentes={abasExistentes}
              aberto
              onFechar={() => setTecEditor(null)}
            />
          ) : null}
          <BottomSheet aberto={confirmarExcluir} tituloId="h-excluir-ryo" onFechar={() => { if (!mudando) setConfirmarExcluir(false); }}>
            <h2 id="h-excluir-ryo" style={{ fontSize: "1.35rem", marginBottom: 8 }}>
              <NarutoText>{`Excluir “${item.nome}”?`}</NarutoText>
            </h2>
            <p className="sh-desc">
              O item sai da Loja de Ryō no site e no Discord. Quem já comprou continua com ele no inventário, e o
              histórico de compras fica guardado. O ID {item.id} não volta a ser usado.
            </p>
            <div className="acts" style={{ marginTop: 16 }}>
              <button type="button" className="btn sec" disabled={mudando} onClick={() => setConfirmarExcluir(false)}>
                <NarutoText>Cancelar</NarutoText>
              </button>
              <button type="button" className="btn" disabled={mudando} onClick={() => mudarSituacao("excluir")}>
                <NarutoText>{mudando ? "Excluindo..." : "Excluir item"}</NarutoText>
              </button>
            </div>
          </BottomSheet>
        </>
      ) : null}

      {comprando ? (
        <CompraRyo
          item={item}
          conta={conta}
          autenticado={autenticado}
          naPaginaDoItem
          fechar={() => setComprando(false)}
          concluida={(saldo) => {
            setConta((c) => (c ? { ...c, ryo: saldo } : c));
            invalidarVitrineRyo();
            router.refresh();
          }}
        />
      ) : null}
    </section>
  );
}
