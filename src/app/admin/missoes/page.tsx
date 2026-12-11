"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import { Sons } from "@/lib/sons";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { TabelaStaff, type ColunaStaff } from "@/components/staff/Tabela";
import { CampoBusca, CampoSelect, Filtros, Resultado, Selo, Vazio, contemBusca } from "@/components/staff/ui";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import { deveExibirContador, LIMITES } from "@/lib/limites";
import { avaliarMissaoAction } from "@/app/missoes/actions";
import { carregarMissoesEmAndamentoStaff, excluirMissao, salvarMissao } from "@/app/admin/missoes/actions";
import { AbrirCombate } from "@/app/admin/combate/AbrirCombate";
import { EditorRecompensasExtras, extrasIncompletas } from "@/components/staff/EditorRecompensasExtras";
import { textoRecompensasMissao } from "@/lib/recompensas";
import { useAdminDados } from "@/app/admin/AdminDados";
import type { MissaoAdmin, MissaoEmAndamentoStaff, MissaoRank, MissaoTipo, RelatoMissaoFila } from "@/types";

const TIPO_LABEL: Record<MissaoTipo, string> = {
  diaria: "Diária",
  intermediaria: "Intermediária",
  avancada: "Avançada",
};
const RANKS: MissaoRank[] = ["S", "A", "B", "C", "D"];
const MSG_FALHA_REDE = "Falha de conexão com o servidor. Confira a internet e tente de novo.";
const UNIDADE_RECOMPENSA: Record<RelatoMissaoFila["recompensaTipo"], string> = {
  sryo: "S Ryō",
  xp: "XP",
  stoken: "S Token",
};

type Edicao = Omit<MissaoAdmin, "id"> & { id?: number };
const NOVA: Edicao = { titulo: "", descricao: "", tipo: "diaria", rank: "C", recompensaRyo: 0, recompensaTipo: "sryo", recompensaValor: 0, recompensasExtras: [], ativa: true };

export default function AdminMissoesPage() {
  const { mostrarToast } = useApp();
  const { fila, setFila, missoes, setMissoes, combates, carregando } = useAdminDados();
  const params = useSearchParams();
  const destaque = Number(params.get("avaliar")) || null;
  const destaqueRef = useRef<HTMLElement | null>(null);

  const [rejeitando, setRejeitando] = useState<RelatoMissaoFila | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erroMotivo, setErroMotivo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<number | null>(null);
  const [recompensaEdit, setRecompensaEdit] = useState<Record<number, string>>({});
  const [missoesEmAndamento, setMissoesEmAndamento] = useState<MissaoEmAndamentoStaff[]>([]);

  useEffect(() => {
    let ativo = true;
    let ocupado = false;
    let ultima = 0;
    const intervalo = 15_000;
    const atualizar = async () => {
      if (!ativo || document.hidden || ocupado || Date.now() - ultima < intervalo) return;
      ocupado = true;
      ultima = Date.now();
      try {
        const resultado = await carregarMissoesEmAndamentoStaff();
        if (ativo && resultado.ok) setMissoesEmAndamento(resultado.data);
      } catch {
        // Falha de rede na atualização periódica: tenta de novo no próximo ciclo.
      } finally {
        ocupado = false;
      }
    };
    void atualizar();
    const timer = window.setInterval(atualizar, intervalo);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      ativo = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, []);

  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<"todos" | MissaoTipo>("todos");
  const [rank, setRank] = useState<"todos" | MissaoRank>("todos");
  const [situacao, setSituacao] = useState<"ativas" | "inativas" | "todas">("ativas");

  const [editando, setEditando] = useState<Edicao | null>(null);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [erroEd, setErroEd] = useState<string | null>(null);
  const [abrirCombateDe, setAbrirCombateDe] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    destaqueRef.current?.scrollIntoView({ block: "center" });
    destaqueRef.current?.focus();
  }, [destaque, fila.length]);

  const tirarDaFila = (id: number) => setFila((prev) => prev.filter((r) => r.registroId !== id));

  const aprovar = async (item: RelatoMissaoFila) => {
    const bruto = recompensaEdit[item.registroId];
    const valorFinal =
      bruto !== undefined && bruto.trim() !== ""
        ? Math.max(0, Math.min(1_000_000, parseInt(bruto, 10) || 0))
        : item.recompensaRyo;
    if (
      item.recompensaTipo !== "sryo" &&
      !window.confirm(
        `A recompensa desta missão é ${formatarRyo(item.recompensaValor)} ${UNIDADE_RECOMPENSA[item.recompensaTipo]}, mas a aprovação da fila antiga só paga S Ryō (${formatarRyo(valorFinal)}). Entregue o ${UNIDADE_RECOMPENSA[item.recompensaTipo]} manualmente pelo painel do jogador. Aprovar mesmo assim?`,
      )
    )
      return;
    setEnviando(item.registroId);
    try {
      const res = await avaliarMissaoAction({
        registroId: item.registroId,
        aprovar: true,
        recompensaOverride: valorFinal !== item.recompensaRyo ? valorFinal : null,
      });
      if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
      Sons.tocar("missao_selo");
      tirarDaFila(item.registroId);
      mostrarToast(
        `Missão aprovada: +${formatarRyo(valorFinal)} S Ryō e +1 rank ${item.missaoRank} para ${item.jogadorUsuario}`,
      );
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setEnviando(null);
    }
  };

  const confirmarRejeicao = async () => {
    if (!rejeitando) return;
    const limpo = motivo.trim();
    if (limpo.length < LIMITES.MOTIVO_REJEICAO_MISSAO.min) {
      setErroMotivo("Escreva o motivo da rejeição (mínimo 3 caracteres).");
      return;
    }
    setEnviando(rejeitando.registroId);
    try {
      const res = await avaliarMissaoAction({ registroId: rejeitando.registroId, aprovar: false, motivo: limpo });
      if (!res.ok) {
        Sons.tocar("ui_erro");
        return setErroMotivo(res.mensagem);
      }
      Sons.tocar("missao_recusada");
      tirarDaFila(rejeitando.registroId);
      mostrarToast(`Entrega rejeitada. A missão voltou disponível para ${rejeitando.jogadorUsuario}.`);
      setRejeitando(null);
    } catch {
      setErroMotivo(MSG_FALHA_REDE);
    } finally {
      setEnviando(null);
    }
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    const t = editando.titulo.trim();
    const d = editando.descricao.trim();
    if (t.length < 3 || t.length > 60) return setErroEd("O título precisa ter de 3 a 60 caracteres.");
    if (d.length < 3 || d.length > 600) return setErroEd("A descrição precisa ter de 3 a 600 caracteres.");
    if (!Number.isInteger(editando.recompensaValor) || editando.recompensaValor < 0 || editando.recompensaValor > 1_000_000)
      return setErroEd("A recompensa precisa ficar entre 0 e 1.000.000.");
    if (extrasIncompletas(editando.recompensasExtras))
      return setErroEd("Preencha o valor de cada recompensa extra ou remova a que estiver vazia.");
    const { id, tipo, rank, recompensaTipo, recompensaValor, recompensasExtras, ativa } = editando;
    const dados = { id, titulo: t, descricao: d, tipo, rank, recompensaTipo, recompensaValor, ativa };
    // Só manda as extras quando há alguma (ou a missão tinha e foram removidas):
    // assim missões sem extras continuam salvando mesmo antes da migration 0035.
    const tinhaExtras = (missoes.find((m) => m.id === id)?.recompensasExtras.length ?? 0) > 0;
    setSalvandoEdicao(true);
    try {
      const r = await salvarMissao(recompensasExtras.length || tinhaExtras ? { ...dados, recompensasExtras } : dados);
      if (!r.ok) return setErroEd(r.mensagem);
      const final = {
        ...dados,
        id: r.data.id,
        recompensaRyo: recompensaTipo === "sryo" ? recompensaValor : 0,
        recompensasExtras,
      };
      setMissoes((prev) => (prev.some((m) => m.id === final.id) ? prev.map((m) => (m.id === final.id ? final : m)) : [...prev, final]));
      mostrarToast(editando.id ? "Missão salva" : "Missão criada");
      setEditando(null);
    } catch {
      setErroEd(MSG_FALHA_REDE);
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const excluir = async () => {
    const id = editando?.id;
    if (!id || !window.confirm("Remover esta missão? Se já tiver registros de participação, ela será desativada.")) return;
    setSalvandoEdicao(true);
    try {
      const r = await excluirMissao(id);
      if (!r.ok) return setErroEd(r.mensagem);
      setMissoes((prev) => r.data.excluida
        ? prev.filter((m) => m.id !== id)
        : prev.map((m) => m.id === id ? { ...m, ativa: false } : m));
      mostrarToast(r.data.excluida ? "Missão excluída." : "Missão desativada. Participações preservadas.");
      setEditando(null);
    } catch {
      setErroEd(MSG_FALHA_REDE);
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const filtradas = missoes.filter(
    (m) =>
      contemBusca(busca, m.titulo, m.descricao) &&
      (tipo === "todos" || m.tipo === tipo) &&
      (rank === "todos" || m.rank === rank) &&
      (situacao === "todas" || (situacao === "ativas" ? m.ativa : !m.ativa)),
  );

  const colunas: ColunaStaff<MissaoAdmin>[] = [
    {
      chave: "missao",
      titulo: "Missão",
      ordenar: (a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"),
      renderizar: (m) => (
        <span className="stf-ninja">
          <b>{m.titulo}</b>
          <small>{TIPO_LABEL[m.tipo]}</small>
        </span>
      ),
    },
    { chave: "rank", titulo: "Rank", largura: "5rem", ordenar: (a, b) => RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank), renderizar: (m) => m.rank },
    {
      chave: "rec",
      titulo: "Recompensa",
      alinhamento: "right",
      largura: "12rem",
      ordenar: (a, b) => a.recompensaValor - b.recompensaValor,
      renderizar: textoRecompensasMissao,
    },
    {
      chave: "sit",
      titulo: "Situação",
      largura: "10rem",
      ocultarNoCelular: true,
      renderizar: (m) => {
        const c = combates.find((x) => x.missaoId === m.id);
        if (c) return <Selo tom="perigo">{c.status === "inscricoes" ? "Inscrições abertas" : "Em combate"}</Selo>;
        return m.ativa ? <Selo tom="ok">Ativa</Selo> : <Selo>Inativa</Selo>;
      },
    },
    {
      chave: "acoes",
      titulo: "Ações",
      alinhamento: "right",
      largura: "15rem",
      renderizar: (m) => {
        const c = combates.find((x) => x.missaoId === m.id);
        return (
          <span className="stf-acoes fim">
            {c ? (
              <Link href={`/admin/combate?c=${c.id}`} className="stf-btn sm">
                Conduzir combate
              </Link>
            ) : m.ativa ? (
              <button type="button" className="stf-btn sec sm" onClick={() => setAbrirCombateDe(m.id)}>
                Abrir combate
              </button>
            ) : null}
            <button type="button" className="stf-btn sec sm" onClick={() => { setErroEd(null); setEditando(m); }}>
              Editar
            </button>
          </span>
        );
      },
    },
  ];

  return (
    <div className="stf-pilha">
      <section aria-labelledby="h-codigos">
        <h2 id="h-codigos" className="stf-h2">Missões em andamento · códigos da Staff</h2>
        {missoesEmAndamento.length ? (
          <ul className="stf-fila">
            {missoesEmAndamento.map((missao) => (
              <li key={missao.registroId} className="stf-caixa">
                <div className="stf-fila-cab">
                  <b>{missao.missaoTitulo}</b>
                  <span className="stf-meta">{missao.jogadorNome} ({missao.jogadorUsuario})</span>
                </div>
                <p className="stf-relato">Código para informar ao jogador <strong className="num">{missao.codigo}</strong></p>
              </li>
            ))}
          </ul>
        ) : <p className="stf-meta">Nenhuma missão em andamento.</p>}
      </section>

      <section aria-labelledby="h-fila">
        <h2 id="h-fila" className="stf-h2">
          <NarutoText>Entregas para avaliar</NarutoText>
        </h2>
        <p className="stf-meta">Fila de relatos antigos. Aprovar paga S Ryō e soma +1 na ficha; missões novas são concluídas pelo código acima.</p>
        {carregando && fila.length === 0 ? (
          <p className="stf-meta"><IndicadorCarregamento /></p>
        ) : fila.length === 0 ? (
          <Vazio titulo="Nenhuma entrega esperando">Quando um jogador entregar uma missão, ela aparece aqui.</Vazio>
        ) : (
          <ul className="stf-fila">
            {fila.map((r) => (
              <li
                key={r.registroId}
                ref={r.registroId === destaque ? (el) => { destaqueRef.current = el; } : undefined}
                tabIndex={r.registroId === destaque ? -1 : undefined}
                className={`stf-caixa${r.registroId === destaque ? " destaque" : ""}`}
              >
                <div className="stf-fila-cab">
                  <b>{r.missaoTitulo}</b>
                  <span className="stf-meta">
                    {r.jogadorNome} ({r.jogadorUsuario}), rank {r.missaoRank}, entregue em {formatarDataBrasilia(r.entregueEm)}
                  </span>
                </div>
                <p className="stf-relato">{r.relato || "Sem relato escrito."}</p>
                {r.recompensaTipo !== "sryo" ? (
                  <p className="field-err" role="note">
                    Recompensa desta missão: {formatarRyo(r.recompensaValor)} {UNIDADE_RECOMPENSA[r.recompensaTipo]}.
                    A aprovação desta fila antiga paga só S Ryō; entregue o {UNIDADE_RECOMPENSA[r.recompensaTipo]} manualmente.
                  </p>
                ) : null}
                <div className="stf-acoes">
                  <label className="stf-inline-rec">
                    <span className="stf-meta">Recompensa (S Ryō):</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={1_000_000}
                      className="stf-inline-num num"
                      aria-label={`Recompensa para ${r.missaoTitulo}`}
                      value={recompensaEdit[r.registroId] ?? String(r.recompensaRyo)}
                      onChange={(e) =>
                        setRecompensaEdit((prev) => ({ ...prev, [r.registroId]: e.target.value }))
                      }
                    />
                  </label>
                  <button type="button" className="stf-btn sucesso sm" disabled={enviando === r.registroId} onClick={() => void aprovar(r)}>
                    Aprovar e pagar
                  </button>
                  <button
                    type="button"
                    className="stf-btn sec sm"
                    disabled={enviando === r.registroId}
                    onClick={() => {
                      setRejeitando(r);
                      setMotivo("");
                      setErroMotivo(null);
                    }}
                  >
                    Rejeitar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="h-cat">
        <div className="stf-sec-cab">
          <h2 id="h-cat" className="stf-h2">
            <NarutoText>Missões</NarutoText>
          </h2>
          <button type="button" className="stf-btn sm" onClick={() => { setErroEd(null); setEditando({ ...NOVA }); }}>
            Criar missão
          </button>
        </div>
        <Filtros rotulo="Filtrar missões">
          <CampoBusca id="busca-mis" rotulo="Buscar missão" placeholder="Buscar por título" valor={busca} aoMudar={setBusca} />
          <CampoSelect
            id="f-tipo"
            rotulo="Tipo"
            valor={tipo}
            aoMudar={setTipo}
            opcoes={[{ valor: "todos", rotulo: "Todos" }, ...(Object.keys(TIPO_LABEL) as MissaoTipo[]).map((t) => ({ valor: t, rotulo: TIPO_LABEL[t] }))]}
          />
          <CampoSelect
            id="f-rank-m"
            rotulo="Rank"
            valor={rank}
            aoMudar={setRank}
            opcoes={[{ valor: "todos", rotulo: "Todos" }, ...RANKS.map((r) => ({ valor: r, rotulo: r }))]}
          />
          <CampoSelect
            id="f-sit"
            rotulo="Situação"
            valor={situacao}
            aoMudar={setSituacao}
            opcoes={[
              { valor: "ativas", rotulo: "Ativas" },
              { valor: "inativas", rotulo: "Inativas" },
              { valor: "todas", rotulo: "Todas" },
            ]}
          />
        </Filtros>
        <Resultado mostrando={filtradas.length} total={missoes.length} nome="missões" />
        <TabelaStaff
          legenda="Catálogo de missões"
          colunas={colunas}
          linhas={filtradas}
          chave={(m) => m.id}
          ordemInicial={{ chave: "rank", direcao: "asc" }}
          vazio={
            missoes.some((m) => m.ativa) ? (
              <Vazio titulo="Nenhuma missão com esses filtros" acao={{ rotulo: "Limpar filtros", onClick: () => { setBusca(""); setTipo("todos"); setRank("todos"); setSituacao("todas"); } }} />
            ) : (
              <Vazio titulo="Nenhuma missão ativa" acao={{ rotulo: "Criar missão", onClick: () => setEditando({ ...NOVA }) }} />
            )
          }
        />
      </section>

      <BottomSheet aberto={rejeitando !== null} tituloId="h-rej-mis" onFechar={() => setRejeitando(null)} className="stf-sheet">
        <div className="stf-form">
          <h2 id="h-rej-mis" className="stf-h2">
            Rejeitar entrega
          </h2>
          <p className="stf-meta">
            A missão <b>{rejeitando?.missaoTitulo}</b> volta disponível na hora para {rejeitando?.jogadorUsuario}, sem recompensa.
          </p>
          <label htmlFor="motivo-rej-mis">
            Motivo (o jogador vê)
            <input
              id="motivo-rej-mis"
              data-focus=""
              maxLength={LIMITES.MOTIVO_REJEICAO_MISSAO.max}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                setErroMotivo(null);
              }}
              placeholder="Ex.: faltou o link da cena no Discord"
            />
          </label>
          {deveExibirContador(motivo.length, LIMITES.MOTIVO_REJEICAO_MISSAO.max) ? (
            <p className="stf-meta" aria-live="polite">
              {motivo.length}/{LIMITES.MOTIVO_REJEICAO_MISSAO.max}
            </p>
          ) : null}
          {erroMotivo ? (
            <p className="field-err" role="alert">
              {erroMotivo}
            </p>
          ) : null}
          <div className="stf-acoes">
            <button type="button" className="stf-btn sec" onClick={() => setRejeitando(null)}>
              Cancelar
            </button>
            <button type="button" className="stf-btn" onClick={() => void confirmarRejeicao()}>
              Rejeitar entrega
            </button>
          </div>
        </div>
      </BottomSheet>

      <BottomSheet aberto={editando !== null} tituloId="h-ed-mis" onFechar={() => { if (!salvandoEdicao) setEditando(null); }} className="stf-sheet">
        {editando ? (
          <form className="stf-form" onSubmit={salvar} noValidate>
            <h2 id="h-ed-mis" className="stf-h2">
              {editando.id ? "Editar missão" : "Criar missão"}
            </h2>
            <label htmlFor="ed-tit">
              Título
              <input id="ed-tit" data-focus="" maxLength={60} value={editando.titulo} onChange={(e) => setEditando({ ...editando, titulo: e.target.value })} />
            </label>
            <label htmlFor="ed-desc">
              Descrição
              <textarea id="ed-desc" rows={4} maxLength={600} value={editando.descricao} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} />
            </label>
            <div className="stf-form-linha">
              <label htmlFor="ed-tipo">
                Tipo
                <select id="ed-tipo" value={editando.tipo} onChange={(e) => setEditando({ ...editando, tipo: e.target.value as MissaoTipo })}>
                  {(Object.keys(TIPO_LABEL) as MissaoTipo[]).map((t) => (
                    <option key={t} value={t}>
                      {TIPO_LABEL[t]}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="ed-rank">
                Rank
                <select id="ed-rank" value={editando.rank} onChange={(e) => setEditando({ ...editando, rank: e.target.value as MissaoRank })}>
                  {RANKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <EditorRecompensasExtras
              valor={editando.recompensasExtras}
              onChange={(extras) => setEditando({ ...editando, recompensasExtras: extras })}
            />
            <label className="stf-check" htmlFor="ed-ativa">
              <input id="ed-ativa" type="checkbox" checked={editando.ativa} onChange={(e) => setEditando({ ...editando, ativa: e.target.checked })} />
              Ativa (aparece para os jogadores)
            </label>
            {erroEd ? (
              <p className="field-err" role="alert">
                {erroEd}
              </p>
            ) : null}
            <div className="stf-acoes">
              {editando.id ? (
                <button type="button" className="stf-btn sec" disabled={salvandoEdicao} onClick={() => void excluir()}>
                  Excluir missão
                </button>
              ) : null}
              <button type="button" className="stf-btn sec" disabled={salvandoEdicao} onClick={() => setEditando(null)}>
                Cancelar
              </button>
              <button type="submit" className="stf-btn" disabled={salvandoEdicao}>
                {editando.id ? "Salvar missão" : "Criar missão"}
              </button>
            </div>
          </form>
        ) : null}
      </BottomSheet>

      <AbrirCombate aberto={abrirCombateDe !== undefined} missaoIdInicial={abrirCombateDe} onFechar={() => setAbrirCombateDe(undefined)} />
    </div>
  );
}
