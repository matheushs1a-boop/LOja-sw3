"use client";

import { Sons } from "@/lib/sons";
import { useDeferredValue, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { EditorRecompensasExtras, extrasIncompletas, OPCOES_ORBS } from "@/components/staff/EditorRecompensasExtras";
import { TabelaStaff, type ColunaStaff } from "@/components/staff/Tabela";
import { CampoBusca, CampoSelect, Filtros, Resultado, Selo, Vazio, contemBusca } from "@/components/staff/ui";
import { RARIDADES, ROTULO_TIPO_PREMIO, textoPremio, type LootboxTipo, type PremioLootbox, type TipoPremioLootbox } from "@/lib/lootbox";
import { textoExtra } from "@/lib/recompensas";
import type { Raridade, RecompensaExtra } from "@/types";
import { alternarAtivaLootboxAction, entregarRecompensasAction, salvarLootboxAction, type ResumoEntrega } from "./actions";
import "../moderacao.css";
import { campoBrasiliaParaIso, isoParaCampoBrasilia } from "@/lib/campo-data";

export type LootboxComPremios = LootboxTipo & { premios: PremioLootbox[] };
export interface GrupoParticipantes {
  chave: string;
  rotulo: string;
  jogadores: string[];
}
export interface Entrega {
  id: number;
  jogadorId: string;
  autorId: string | null;
  origem: string;
  motivo: string;
  recompensas: RecompensaExtra[];
  pendentes: number;
  em: string;
}
export interface Abertura {
  id: number;
  jogadorId: string;
  lootbox: string;
  origem: string;
  em: string;
  premios: { tipo: TipoPremioLootbox; valor: number; nome: string; raridade: Raridade }[];
}

const ORIGEM: Record<string, string> = {
  staff: "Staff",
  cupom: "Cupom",
  missao: "Missão",
  combate: "Combate",
  evento: "Evento",
  lootbox: "Lootbox",
  sistema: "Sistema",
};
const ROTULO_RARIDADE: Record<Raridade, string> = { comum: "Comum", raro: "Raro", epico: "Épico", lendario: "Lendário" };
const MSG_REDE = "Falha de conexão com o servidor. Confira a internet e tente de novo.";
const dataHora = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

type Aba = "entregar" | "lootboxes" | "historico";

export function PainelRecompensas({
  erro,
  lootboxes,
  grupos,
  entregas,
  aberturas,
}: {
  erro: "nao_ativado" | "falha" | null;
  lootboxes: LootboxComPremios[];
  grupos: GrupoParticipantes[];
  entregas: Entrega[];
  aberturas: Abertura[];
}) {
  const [aba, setAba] = useState<Aba>("entregar");

  if (erro === "nao_ativado") {
    return (
      <Vazio titulo="Recompensas ainda não ativadas">
        Rode a migration <code>20261207000047_lootbox_recompensas.sql</code> no Supabase para liberar lootboxes, entregas e cupons com prêmio.
      </Vazio>
    );
  }

  return (
    <div className="stf-pilha">
      <div className="stf-sec-cab">
        <div>
          <h2 className="stf-h2">
            <NarutoText>Recompensas</NarutoText>
          </h2>
          <p className="stf-meta">Entregue lootboxes, S Ryō e S Token, crie tipos de lootbox e veja tudo que foi entregue e aberto.</p>
        </div>
      </div>
      {erro === "falha" ? <p className="stf-meta erro" role="alert">Parte dos dados não carregou. Recarregue a página.</p> : null}

      <div className="tabs mod-sub" role="tablist" aria-label="Seções de Recompensas">
        {(
          [
            ["entregar", "Entregar"],
            ["lootboxes", `Lootboxes (${lootboxes.length})`],
            ["historico", "Histórico"],
          ] as [Aba, string][]
        ).map(([id, rotulo]) => (
          <button key={id} type="button" role="tab" id={`rcp-tab-${id}`} aria-selected={aba === id} aria-controls={`rcp-${id}`} onClick={() => setAba(id)}>
            {rotulo}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`rcp-${aba}`} aria-labelledby={`rcp-tab-${aba}`}>
        {aba === "entregar" ? <Entregar grupos={grupos} /> : null}
        {aba === "lootboxes" ? <Lootboxes lootboxes={lootboxes} /> : null}
        {aba === "historico" ? <Historico entregas={entregas} aberturas={aberturas} /> : null}
      </div>
    </div>
  );
}

/* ───────────────────────── Entregar ───────────────────────── */

function Entregar({ grupos }: { grupos: GrupoParticipantes[] }) {
  const router = useRouter();
  const { jogadores, mostrarToast } = useApp();
  const [busca, setBusca] = useState("");
  const buscaDif = useDeferredValue(busca);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [grupo, setGrupo] = useState("");
  const [lista, setLista] = useState<RecompensaExtra[]>([]);
  const [motivo, setMotivo] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resumo, setResumo] = useState<ResumoEntrega | null>(null);
  // Mesmo lote enquanto prêmio e motivo não mudam, até a entrega terminar sem erro:
  // reenviar (inclusive depois de "Voltar e editar") não entrega duas vezes à mesma pessoa.
  const lote = useRef<{ id: string; conteudo: string } | null>(null);

  const nomeDe = useMemo(() => {
    const m = new Map(jogadores.map((j) => [j.id, j.nome || j.usuario]));
    return (id: string) => m.get(id) ?? "Jogador removido";
  }, [jogadores]);

  const ordenados = useMemo(() => [...jogadores].sort((a, b) => (a.nome || a.usuario).localeCompare(b.nome || b.usuario, "pt-BR")), [jogadores]);
  const filtrados = useMemo(() => ordenados.filter((j) => contemBusca(buscaDif, j.nome, j.usuario, j.cla, j.vila)), [ordenados, buscaDif]);
  const visiveis = filtrados.slice(0, 80);

  const alternar = (id: string) =>
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const adicionarGrupo = () => {
    const g = grupos.find((x) => x.chave === grupo);
    if (!g) return;
    setSelecionados((s) => new Set([...s, ...g.jogadores]));
    mostrarToast(`${g.jogadores.length} participante(s) adicionados.`);
  };

  const motivoOk = motivo.trim().length >= 3;
  const pronto = selecionados.size > 0 && lista.length > 0 && !extrasIncompletas(lista) && motivoOk;

  const revisar = () => {
    if (!pronto) return;
    const conteudo = JSON.stringify([lista, motivo.trim()]);
    if (lote.current?.conteudo !== conteudo) lote.current = { id: crypto.randomUUID(), conteudo };
    setResumo(null);
    setConfirmando(true);
  };

  const enviar = async () => {
    if (enviando || !lote.current) return;
    setEnviando(true);
    try {
      const res = await entregarRecompensasAction({ jogadores: [...selecionados], lista, motivo: motivo.trim(), lote: lote.current.id });
      if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
      setResumo(res.data);
      const { entregues, repetidos, erros } = res.data;
      // Despachou para vários jogadores: uma shuriken só, no envio.
      if (entregues > 0) Sons.tocar("ninja_shuriken_lancar");
      mostrarToast(
        `Entregue a ${entregues} jogador(es)${repetidos ? `, ${repetidos} já tinham recebido este lote` : ""}${erros.length ? `, ${erros.length} com erro` : ""}.`,
        { erro: erros.length > 0 && entregues === 0 },
      );
      if (erros.length) {
        // Quem já recebeu sai da seleção: mudar o prêmio agora não paga essa pessoa de novo.
        setSelecionados(new Set(erros.map((e) => e.jogadorId)));
      } else {
        lote.current = null;
        setSelecionados(new Set());
        setLista([]);
        setMotivo("");
        setConfirmando(false);
      }
      router.refresh();
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setEnviando(false);
    }
  };

  const nomesSel = [...selecionados].map(nomeDe).sort((a, b) => a.localeCompare(b, "pt-BR"));

  return (
    <div className="stf-pilha">
      <fieldset className="stf-pilha" disabled={confirmando} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <section className="panel rcp-bloco" aria-labelledby="rcpQuem">
        <h3 id="rcpQuem" className="stf-h2">
          1. Quem recebe
        </h3>
        <Filtros rotulo="Buscar jogadores">
          <CampoBusca id="rcpBusca" valor={busca} aoMudar={setBusca} placeholder="Nome, @usuário, clã ou vila" rotulo="Buscar jogador" />
        </Filtros>
        <div className="rcp-acoes-sel">
          <button type="button" className="stf-btn sec sm" onClick={() => setSelecionados((s) => new Set([...s, ...filtrados.map((j) => j.id)]))} disabled={!filtrados.length}>
            Selecionar {buscaDif.trim() ? "os encontrados" : "todos"} ({filtrados.length})
          </button>
          <button type="button" className="stf-btn fantasma sm" onClick={() => setSelecionados(new Set())} disabled={!selecionados.size}>
            Limpar seleção
          </button>
        </div>
        {grupos.length ? (
          <div className="rcp-grupo">
            <label className="stf-campo" htmlFor="rcpGrupo">
              <span className="stf-campo-r">Participantes de combate ou missão</span>
              <select id="rcpGrupo" value={grupo} onChange={(e) => setGrupo(e.target.value)}>
                <option value="">Escolha…</option>
                {grupos.map((g) => (
                  <option key={g.chave} value={g.chave}>
                    {g.rotulo} ({g.jogadores.length})
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="stf-btn sec" disabled={!grupo} onClick={adicionarGrupo}>
              Selecionar todos os participantes
            </button>
          </div>
        ) : null}

        <ul className="rcp-jogadores" aria-label="Jogadores">
          {visiveis.map((j) => (
            <li key={j.id}>
              <label className={`rcp-jog${selecionados.has(j.id) ? " on" : ""}`}>
                <input type="checkbox" checked={selecionados.has(j.id)} onChange={() => alternar(j.id)} />
                <span className="rcp-jog-n">{j.nome || j.usuario}</span>
                <span className="rcp-jog-u">@{j.usuario}</span>
              </label>
            </li>
          ))}
        </ul>
        {filtrados.length > visiveis.length ? (
          <p className="stf-meta">Mostrando {visiveis.length} de {filtrados.length}. Refine a busca para achar outros.</p>
        ) : null}
        <p className="stf-meta" aria-live="polite">
          <strong>{selecionados.size}</strong> selecionado(s)
          {selecionados.size ? `: ${nomesSel.slice(0, 8).join(", ")}${nomesSel.length > 8 ? ` e mais ${nomesSel.length - 8}` : ""}` : ""}
        </p>
      </section>

      <section className="panel rcp-bloco" aria-labelledby="rcpOque">
        <h3 id="rcpOque" className="stf-h2">
          2. O que cada um recebe
        </h3>
        <EditorRecompensasExtras valor={lista} onChange={setLista} titulo="Recompensas" max={10} opcional={false} />
        <label className="stf-campo" htmlFor="rcpMotivo">
          <span className="stf-campo-r">Motivo (aparece no histórico e no extrato)</span>
          <input id="rcpMotivo" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: Evento de Natal — 1º lugar" />
        </label>
        <button type="button" className="stf-btn sucesso" disabled={!pronto} onClick={revisar}>
          Revisar entrega
        </button>
        {!pronto ? (
          <p className="stf-meta">
            {!selecionados.size ? "Escolha ao menos um jogador. " : ""}
            {!lista.length ? "Adicione uma recompensa. " : extrasIncompletas(lista) ? "Preencha a quantidade de cada recompensa. " : ""}
            {!motivoOk ? "Escreva o motivo (3+ letras)." : ""}
          </p>
        ) : null}
      </section>
      </fieldset>

      {confirmando ? (
        <section className="panel rcp-confirmar" role="alertdialog" aria-labelledby="rcpConfT" aria-describedby="rcpConfD">
          <h3 id="rcpConfT" className="stf-h2">
            Confirmar entrega
          </h3>
          <p id="rcpConfD">
            <strong>{selecionados.size}</strong> jogador(es) vão receber, <strong>cada um</strong>:
          </p>
          <ul className="rcp-conf-lista">
            {lista.map((e, i) => (
              <li key={i}>{textoExtra(e)}</li>
            ))}
          </ul>
          <details>
            <summary>Ver quem recebe ({nomesSel.length})</summary>
            <p className="rcp-conf-nomes">{nomesSel.join(", ")}</p>
          </details>
          <p className="stf-meta">Motivo: {motivo.trim()}</p>
          {resumo?.erros.length ? (
            <div className="rcp-erros" role="alert">
              <p>
                {resumo.entregues} entregue(s). Não deu para entregar a {resumo.erros.length}:
              </p>
              <ul>
                {resumo.erros.map((e) => (
                  <li key={e.jogadorId}>
                    {nomeDe(e.jogadorId)}: {e.mensagem}
                  </li>
                ))}
              </ul>
              <p className="stf-meta">Confirmar de novo tenta só quem falhou (quem já recebeu não ganha em dobro).</p>
            </div>
          ) : null}
          <div className="rcp-conf-botoes">
            <button type="button" className="stf-btn sucesso" disabled={enviando} onClick={() => void enviar()}>
              {enviando ? "Entregando…" : "Confirmar e entregar"}
            </button>
            <button type="button" className="stf-btn fantasma" disabled={enviando} onClick={() => setConfirmando(false)}>
              Voltar e editar
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

/* ───────────────────────── Lootboxes ───────────────────────── */

const NOVA: LootboxComPremios = {
  id: 0,
  nome: "",
  descricao: "",
  cor: "#f4641e",
  raridade: "raro",
  esferas: 3,
  limitePorJogador: null,
  limiteGlobal: null,
  ativa: true,
  validaAte: null,
  premios: [{ tipo: "sryo", itemId: null, nome: "", qtdMin: 5, qtdMax: 20, raridade: "comum", peso: 10 }],
};

function Lootboxes({ lootboxes }: { lootboxes: LootboxComPremios[] }) {
  const router = useRouter();
  const { mostrarToast } = useApp();
  const [editando, setEditando] = useState<LootboxComPremios | null>(null);
  const [alternandoId, setAlternandoId] = useState<number | null>(null);

  const alternar = async (l: LootboxComPremios) => {
    if (alternandoId !== null) return;
    setAlternandoId(l.id);
    try {
      const novoEstado = !l.ativa;
      const res = await alternarAtivaLootboxAction({ id: l.id, ativa: novoEstado });
      if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
      mostrarToast(`${l.nome} ${novoEstado ? "ativada" : "desativada"}.`);
      router.refresh();
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setAlternandoId(null);
    }
  };

  if (editando) return <EditorLootbox inicial={editando} aoFechar={() => setEditando(null)} />;

  return (
    <div className="stf-pilha">
      <div className="rcp-acoes-sel">
        <button type="button" className="stf-btn" onClick={() => setEditando(structuredClone(NOVA))}>
          + Nova lootbox
        </button>
      </div>
      {lootboxes.length ? (
        <ul className="rcp-lb-grade">
          {lootboxes.map((l) => {
            const total = l.premios.reduce((s, p) => s + p.peso, 0);
            const vencida = l.validaAte && new Date(l.validaAte) < new Date();
            return (
              <li key={l.id} className="panel rcp-lb" style={{ "--lb-cor": l.cor } as React.CSSProperties}>
                <span className="rcp-lb-orbe" aria-hidden="true" />
                <div className="rcp-lb-txt">
                  <p className="rcp-lb-n">{l.nome}</p>
                  <p className="stf-meta rcp-lb-meta">
                    <span>{ROTULO_RARIDADE[l.raridade]}</span>
                    <span>{l.esferas} {l.esferas === 1 ? "orb" : "orbs"} / lootbox</span>
                    <span>{l.premios.length} {l.premios.length === 1 ? "prêmio" : "prêmios"}</span>
                  </p>
                </div>
                <div className="rcp-lb-resumo">
                  <div className="rcp-lb-selos">
                    {l.ativa && !vencida ? <Selo tom="ok">Ativa</Selo> : <Selo tom="alerta">{vencida ? "Vencida" : "Inativa"}</Selo>}
                    {l.limitePorJogador ? <Selo>{l.limitePorJogador} por jogador</Selo> : null}
                    {l.limiteGlobal ? <Selo>{l.limiteGlobal} jogadores no total</Selo> : null}
                  </div>
                  {total > 0 ? (
                    <p className="stf-meta rcp-lb-top">
                      Mais raro: {(() => {
                        const p = [...l.premios].sort((a, b) => a.peso - b.peso)[0];
                        return `${p.nome || ROTULO_TIPO_PREMIO[p.tipo]} (${((p.peso / total) * 100).toFixed(1)}%)`;
                      })()}
                    </p>
                  ) : null}
                </div>
                <div className="rcp-lb-acoes">
                  <button
                    type="button"
                    className={`stf-btn sm ${l.ativa ? "fantasma" : "sucesso"}`}
                    disabled={alternandoId === l.id}
                    onClick={() => void alternar(l)}
                  >
                    {alternandoId === l.id ? "…" : l.ativa ? "Desativar" : "Ativar"}
                  </button>
                  <button type="button" className="stf-btn sec sm" onClick={() => setEditando(structuredClone(l))}>
                    Editar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Vazio titulo="Nenhuma lootbox criada" acao={{ rotulo: "Criar a primeira", onClick: () => setEditando(structuredClone(NOVA)) }}>
          Crie um tipo de lootbox com a tabela de prêmios e depois entregue na aba Entregar, em missões, combates ou cupons.
        </Vazio>
      )}
    </div>
  );
}

function paraLocal(iso: string | null): string {
  return isoParaCampoBrasilia(iso);
}

function EditorLootbox({ inicial, aoFechar }: { inicial: LootboxComPremios; aoFechar: () => void }) {
  const router = useRouter();
  const listGargantaId = useId();
  const { itens, gargantaItens, mostrarToast } = useApp();
  const itensBot = useMemo(() => itens.filter((i) => i.lethItemId).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [itens]);
  const itensGarganta = useMemo(
    () => gargantaItens.filter((g) => g.recompensa && !g.arquivado).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [gargantaItens],
  );
  const [lb, setLb] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const total = lb.premios.reduce((s, p) => s + (p.peso > 0 ? p.peso : 0), 0);

  const mudar = (patch: Partial<LootboxComPremios>) => setLb((x) => ({ ...x, ...patch }));
  const mudarPremio = (i: number, patch: Partial<PremioLootbox>) =>
    setLb((x) => ({ ...x, premios: x.premios.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));
  const num = (v: string, max: number) => Math.min(max, Math.max(0, parseInt(v.replace(/\D/g, "") || "0", 10)));

  const salvar = async () => {
    setSalvando(true);
    try {
      const res = await salvarLootboxAction({
        id: lb.id || null,
        nome: lb.nome.trim(),
        descricao: lb.descricao.trim(),
        cor: lb.cor,
        raridade: lb.raridade,
        esferas: lb.esferas,
        limitePorJogador: lb.limitePorJogador || null,
        limiteGlobal: lb.limiteGlobal || null,
        ativa: lb.ativa,
        validaAte: lb.validaAte ? new Date(lb.validaAte).toISOString() : null,
        premios: lb.premios.map((p) => ({
          tipo: p.tipo,
          itemId: p.tipo === "item" ? p.itemId : null,
          nome: p.tipo === "item" ? itensBot.find((i) => i.id === p.itemId)?.nome ?? p.nome : p.nome.trim(),
          qtdMin: p.qtdMin,
          qtdMax: Math.max(p.qtdMin, p.qtdMax),
          raridade: p.raridade,
          peso: p.peso,
        })),
      });
      if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
      mostrarToast(`${lb.nome.trim()} salva.`);
      router.refresh();
      aoFechar();
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section className="panel rcp-bloco rcp-editor" aria-labelledby="rcpEdT">
      <div className="stf-sec-cab">
        <h3 id="rcpEdT" className="stf-h2">
          {lb.id ? `Editar ${inicial.nome}` : "Nova lootbox"}
        </h3>
        <button type="button" className="stf-btn fantasma sm" onClick={aoFechar}>
          Voltar
        </button>
      </div>

      <div className="rcp-ed-grade">
        <label className="stf-campo">
          <span className="stf-campo-r">Nome</span>
          <input maxLength={40} value={lb.nome} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Ex.: Orbe do Eclipse" />
        </label>
        <label className="stf-campo">
          <span className="stf-campo-r">Cor do brilho</span>
          <span className="rcp-cor">
            <input type="color" value={lb.cor} onChange={(e) => mudar({ cor: e.target.value })} aria-label="Cor" />
            <code>{lb.cor}</code>
          </span>
        </label>
        <CampoSelect
          id="rcpRar"
          rotulo="Raridade"
          valor={lb.raridade}
          aoMudar={(v) => mudar({ raridade: v })}
          opcoes={RARIDADES.map((r) => ({ valor: r, rotulo: ROTULO_RARIDADE[r] }))}
        />
        <label className="stf-campo">
          <span className="stf-campo-r">Orbs por lootbox — padrão (1–8)</span>
          <select value={lb.esferas} onChange={(e) => mudar({ esferas: Number(e.target.value) })}>
            {OPCOES_ORBS.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="stf-campo">
          <span className="stf-campo-r">Limite por jogador (vazio = sem limite)</span>
          <input inputMode="numeric" value={lb.limitePorJogador ?? ""} onChange={(e) => mudar({ limitePorJogador: num(e.target.value, 9999) || null })} />
        </label>
        <label className="stf-campo">
          <span className="stf-campo-r">Limite global de jogadores (vazio = sem limite)</span>
          <input inputMode="numeric" value={lb.limiteGlobal ?? ""} onChange={(e) => mudar({ limiteGlobal: num(e.target.value, 100_000) || null })} />
        </label>
        <label className="stf-campo">
          <span className="stf-campo-r">Pode ser entregue até (opcional, horário de Brasília)</span>
          <input type="datetime-local" value={paraLocal(lb.validaAte)} onChange={(e) => mudar({ validaAte: campoBrasiliaParaIso(e.target.value) })} />
        </label>
        <label className="stf-check rcp-ativa">
          <input type="checkbox" checked={lb.ativa} onChange={(e) => mudar({ ativa: e.target.checked })} /> Ativa (pode ser entregue)
        </label>
      </div>
      <label className="stf-campo">
        <span className="stf-campo-r">Descrição (opcional)</span>
        <input maxLength={300} value={lb.descricao} onChange={(e) => mudar({ descricao: e.target.value })} />
      </label>

      <h4 className="rcp-h4">Tabela de prêmios</h4>
      <p className="stf-meta">Cada orb dentro da lootbox sorteia um prêmio pelo peso. A chance de cada um aparece em %. Todo orb dá prêmio.</p>
      <div className="rcp-premios" role="table" aria-label="Prêmios">
        <div className="rcp-pr rcp-pr-cab" role="row">
          <span role="columnheader">Tipo</span>
          <span role="columnheader">Prêmio</span>
          <span role="columnheader">Qtd. mín.</span>
          <span role="columnheader">Qtd. máx.</span>
          <span role="columnheader">Raridade</span>
          <span role="columnheader">Peso</span>
          <span role="columnheader">Chance</span>
          <span role="columnheader" className="sr">
            Remover
          </span>
        </div>
        {lb.premios.map((p, i) => (
          <div key={i} className={`rcp-pr r-${p.raridade}`} role="row">
            <select aria-label="Tipo" value={p.tipo} onChange={(e) => {
              const tipo = e.target.value as TipoPremioLootbox;
              mudarPremio(i, { tipo, itemId: tipo === "item" ? itensBot[0]?.id ?? null : null, nome: tipo === "item" ? itensBot[0]?.nome ?? "" : tipo === "rp" ? p.nome : "" });
            }}>
              {(["sryo", "stoken", "xp", "item", "rp"] as TipoPremioLootbox[]).map((t) => (
                <option key={t} value={t} disabled={t === "item" && !itensBot.length}>
                  {ROTULO_TIPO_PREMIO[t]}
                </option>
              ))}
            </select>
            {p.tipo === "item" ? (
              <select aria-label="Item" value={p.itemId ?? ""} onChange={(e) => {
                const it = itensBot.find((x) => x.id === Number(e.target.value));
                if (it) mudarPremio(i, { itemId: it.id, nome: it.nome });
              }}>
                {!itensBot.some((x) => x.id === p.itemId) ? <option value={p.itemId ?? ""}>{p.nome || "Item removido"}</option> : null}
                {itensBot.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.nome}
                  </option>
                ))}
              </select>
            ) : p.tipo === "rp" ? (
              <input
                aria-label="Nome do prêmio de RP"
                maxLength={60}
                list={itensGarganta.length ? listGargantaId : undefined}
                value={p.nome}
                placeholder="Ex.: Pergaminho Rank A"
                onChange={(e) => mudarPremio(i, { nome: e.target.value })}
              />
            ) : (
              <span className="rcp-pr-moeda">{ROTULO_TIPO_PREMIO[p.tipo]}</span>
            )}
            <input aria-label="Quantidade mínima" inputMode="numeric" value={p.qtdMin || ""} onChange={(e) => mudarPremio(i, { qtdMin: num(e.target.value, 1_000_000) })} />
            <input aria-label="Quantidade máxima" inputMode="numeric" value={p.qtdMax || ""} onChange={(e) => mudarPremio(i, { qtdMax: num(e.target.value, 1_000_000) })} />
            <select aria-label="Raridade do prêmio" value={p.raridade} onChange={(e) => mudarPremio(i, { raridade: e.target.value as Raridade })}>
              {RARIDADES.map((r) => (
                <option key={r} value={r}>
                  {ROTULO_RARIDADE[r]}
                </option>
              ))}
            </select>
            <input aria-label="Peso" inputMode="decimal" value={p.peso || ""} onChange={(e) => mudarPremio(i, { peso: Math.min(100_000, Math.max(0, Number(e.target.value.replace(",", ".")) || 0)) })} />
            <span className="rcp-pr-pct">{total > 0 && p.peso > 0 ? `${((p.peso / total) * 100).toFixed(1)}%` : "—"}</span>
            <button type="button" className="stf-btn fantasma sm" aria-label={`Remover prêmio ${i + 1}`} disabled={lb.premios.length <= 1} onClick={() => setLb((x) => ({ ...x, premios: x.premios.filter((_, j) => j !== i) }))}>
              ✕
            </button>
          </div>
        ))}
      </div>
      {itensGarganta.length ? (
        <datalist id={listGargantaId}>
          {itensGarganta.map((it) => (
            <option key={it.id} value={it.nome.slice(0, 60)} label="Mercado Negro" />
          ))}
        </datalist>
      ) : null}
      {lb.premios.length < 40 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" className="stf-btn sec sm" onClick={() => setLb((x) => ({ ...x, premios: [...x.premios, { tipo: "sryo", itemId: null, nome: "", qtdMin: 1, qtdMax: 1, raridade: "comum", peso: 1 }] }))}>
            + Prêmio
          </button>
          {itensGarganta.length ? (
            <select
              className="stf-btn sec sm"
              aria-label="Adicionar item do Mercado Negro à lootbox"
              value=""
              onChange={(e) => {
                const it = itensGarganta.find((x) => x.id === Number(e.target.value));
                if (it) {
                  setLb((x) => ({
                    ...x,
                    premios: [...x.premios, { tipo: "rp", itemId: null, nome: it.nome.slice(0, 60), qtdMin: 1, qtdMax: 1, raridade: it.raridade, peso: 10 }],
                  }));
                }
              }}
            >
              <option value="">+ Item do Mercado Negro…</option>
              {itensGarganta.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.nome}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}

      <div className="rcp-conf-botoes">
        <button type="button" className="stf-btn sucesso" disabled={salvando || lb.nome.trim().length < 2} onClick={() => void salvar()}>
          {salvando ? "Salvando…" : "Salvar lootbox"}
        </button>
        <button type="button" className="stf-btn fantasma" disabled={salvando} onClick={aoFechar}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

/* ───────────────────────── Histórico ───────────────────────── */

function Historico({ entregas, aberturas }: { entregas: Entrega[]; aberturas: Abertura[] }) {
  const { jogadores } = useApp();
  const [busca, setBusca] = useState("");
  const buscaDif = useDeferredValue(busca);
  const [origem, setOrigem] = useState("todas");
  const nomeDe = useMemo(() => {
    const m = new Map(jogadores.map((j) => [j.id, j.nome || j.usuario]));
    return (id: string | null) => (id ? m.get(id) ?? "Jogador removido" : "Sistema");
  }, [jogadores]);

  const entFiltradas = entregas.filter(
    (e) =>
      (origem === "todas" || e.origem === origem) &&
      contemBusca(buscaDif, nomeDe(e.jogadorId), nomeDe(e.autorId), e.motivo, e.recompensas.map(textoExtra).join(" ")),
  );
  const abFiltradas = aberturas.filter((a) => contemBusca(buscaDif, nomeDe(a.jogadorId), a.lootbox, a.premios.map((p) => p.nome).join(" ")));

  const colEnt: ColunaStaff<Entrega>[] = [
    { chave: "em", titulo: "Quando", largura: "8.5rem", renderizar: (e) => dataHora.format(new Date(e.em)), ordenar: (a, b) => a.em.localeCompare(b.em) },
    { chave: "jog", titulo: "Jogador", renderizar: (e) => nomeDe(e.jogadorId), ordenar: (a, b) => nomeDe(a.jogadorId).localeCompare(nomeDe(b.jogadorId), "pt-BR") },
    {
      chave: "rec",
      titulo: "Recebeu",
      renderizar: (e) => (
        <>
          {e.recompensas.map(textoExtra).join(", ")}
          {e.pendentes ? (
            <>
              {" "}
              <Selo tom="alerta">{e.pendentes} pendente(s)</Selo>
            </>
          ) : null}
        </>
      ),
    },
    { chave: "orig", titulo: "Origem", renderizar: (e) => <Selo tom="info">{ORIGEM[e.origem] ?? e.origem}</Selo>, ocultarNoCelular: true },
    { chave: "mot", titulo: "Motivo", renderizar: (e) => e.motivo, ocultarNoCelular: true },
    { chave: "autor", titulo: "Por", renderizar: (e) => nomeDe(e.autorId), ocultarNoCelular: true },
  ];
  const colAb: ColunaStaff<Abertura>[] = [
    { chave: "em", titulo: "Quando", largura: "8.5rem", renderizar: (a) => dataHora.format(new Date(a.em)), ordenar: (x, y) => x.em.localeCompare(y.em) },
    { chave: "jog", titulo: "Jogador", renderizar: (a) => nomeDe(a.jogadorId) },
    { chave: "lb", titulo: "Lootbox", renderizar: (a) => a.lootbox },
    {
      chave: "pr",
      titulo: "Ganhou",
      renderizar: (a) => (
        <span className="rcp-ganhos">
          {a.premios.map((p, i) => (
            <span key={i} className={`rcp-ganho r-${p.raridade}`}>
              {textoPremio(p)}
            </span>
          ))}
        </span>
      ),
    },
  ];

  return (
    <div className="stf-pilha">
      <Filtros rotulo="Filtrar histórico">
        <CampoBusca id="rcpHistBusca" valor={busca} aoMudar={setBusca} placeholder="Jogador, motivo, prêmio…" rotulo="Buscar no histórico" />
        <CampoSelect
          id="rcpHistOrig"
          rotulo="Origem"
          valor={origem}
          aoMudar={setOrigem}
          opcoes={[{ valor: "todas", rotulo: "Todas" }, ...Object.entries(ORIGEM).map(([valor, rotulo]) => ({ valor, rotulo }))]}
        />
      </Filtros>
      <section aria-labelledby="rcpHistEnt" className="stf-pilha">
        <div className="stf-sec-cab">
          <h3 id="rcpHistEnt" className="stf-h2">
            Entregas
          </h3>
          <Resultado mostrando={entFiltradas.length} total={entregas.length} nome="entregas" />
        </div>
        <TabelaStaff
          legenda="Quem entregou o quê, para quem e quando"
          colunas={colEnt}
          linhas={entFiltradas}
          chave={(e) => e.id}
          ordemInicial={{ chave: "em", direcao: "desc" }}
          vazio={<Vazio titulo="Nenhuma entrega ainda" />}
        />
      </section>
      <section aria-labelledby="rcpHistAb" className="stf-pilha">
        <div className="stf-sec-cab">
          <h3 id="rcpHistAb" className="stf-h2">
            Lootboxes abertas
          </h3>
          <Resultado mostrando={abFiltradas.length} total={aberturas.length} nome="aberturas" />
        </div>
        <TabelaStaff
          legenda="O que cada jogador ganhou ao abrir"
          colunas={colAb}
          linhas={abFiltradas}
          chave={(a) => a.id}
          ordemInicial={{ chave: "em", direcao: "desc" }}
          vazio={<Vazio titulo="Nenhuma lootbox aberta ainda" />}
        />
      </section>
    </div>
  );
}
