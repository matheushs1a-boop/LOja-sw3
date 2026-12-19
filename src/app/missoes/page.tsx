"use client";

import { Sons } from "@/lib/sons";
import { textoExtra, textoRecompensasMissao } from "@/lib/recompensas";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { ParticiparCombate, useCombatesAbertos } from "@/components/ParticiparCombate";

const PergaminhoMissaoModal = dynamic(
  () => import("@/components/PergaminhoMissaoModal").then((m) => m.PergaminhoMissaoModal),
  { ssr: false },
);
import {
  classeTipoPergaminho,
  COR_RANK_MISSAO,
  RoloPergaminho,
  tituloTipoPergaminho,
} from "@/components/RoloPergaminho";
import { INTERVALO_MINIMO_MS } from "@/lib/atualizacao-periodica";
import { formatarDataBrasilia } from "@/lib/format";
import {
  carregarMinhasMissoes,
  desistirMissaoAction,
  concluirMissaoCodigoAction,
  iniciarMissaoAction,
} from "@/app/missoes/actions";
import type { MissaoPainel, MissaoTipo } from "@/types";
import { MoedaRyo } from "@/components/MoedaRyo";

const RECARGA_MS: Record<MissaoTipo, number> = {
  diaria: 24 * 3600 * 1000,
  intermediaria: 3 * 24 * 3600 * 1000,
  avancada: 7 * 24 * 3600 * 1000,
};

const GRUPOS: { tipo: MissaoTipo; titulo: string; prazo: string }[] = [
  { tipo: "diaria", titulo: "Missões diárias", prazo: "Recarga de 1 dia (24h)" },
  {
    tipo: "intermediaria",
    titulo: "Missões intermediárias",
    prazo: "Recarga de 3 dias",
  },
  { tipo: "avancada", titulo: "Missões avançadas", prazo: "Recarga de 7 dias" },
];

function formatarContagem(msRestante: number): string {
  const s = Math.max(0, Math.ceil(msRestante / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d}d ${pad(h)}h ${pad(m)}min`;
  if (h > 0) return `${h}h ${pad(m)}min`;
  return `${pad(m)}min ${pad(seg)}s`;
}

function formatarDecorrido(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(min / 60);
  const r = min % 60;
  if (h > 0) return `${h}h ${String(r).padStart(2, "0")}min`;
  return `${min} min`;
}

export default function MissoesPage() {
  const {
    autenticado,
    usuarioAtual,
    isAdminPainel: isAdmin,
    mostrarToast,
    setTemMissaoAtiva,
  } = useApp();
  const usuarioId = usuarioAtual?.id ?? null;

  const [missoes, setMissoes] = useState<MissaoPainel[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [falhou, setFalhou] = useState(false);
  const [ocupadoId, setOcupadoId] = useState<number | null>(null);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  const diferencaServidorRef = useRef(0);

  const [modalDesistirAberto, setModalDesistirAberto] = useState(false);
  const [missaoAbertaId, setMissaoAbertaId] = useState<number | null>(null);
  const combatesAbertos = useCombatesAbertos();
  const [codigoConclusao, setCodigoConclusao] = useState("");

  // `carregando` só vale na 1ª leitura (ou troca de conta): reler não troca o quadro por esqueletos.
  const ultimaLeituraRef = useRef(0);
  const sincronizarServidor = useCallback(async () => {
    ultimaLeituraRef.current = Date.now();
    try {
      const res = await carregarMinhasMissoes();
      if (res.ok) {
        diferencaServidorRef.current = res.data.servidorAgoraMs - Date.now();
        setAgoraMs(res.data.servidorAgoraMs);
        setMissoes(res.data.missoes);
        setFalhou(false);
      } else {
        ultimaLeituraRef.current = 0;
        setFalhou(true);
        mostrarToast(res.mensagem, { erro: true });
      }
    } catch {
      ultimaLeituraRef.current = 0;
      setFalhou(true);
      mostrarToast("Não foi possível carregar as missões agora. Tente de novo em instantes.", { erro: true });
    } finally {
      setCarregando(false);
    }
    // usuarioId/autenticado: garante recarga do timer individual ao trocar de conta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autenticado, usuarioId, mostrarToast]);

  useEffect(() => {
    setCarregando(true);
    void sincronizarServidor();
  }, [sincronizarServidor]);

  const temRelogioAtivo = useMemo(
    () =>
      missoes.some(
        (m) => m.estado === "em_andamento" || m.estado === "recarga" || m.estado === "aguardando",
      ),
    [missoes],
  );

  // Atualiza contador a cada 1s só quando há missão ativa/recarga e a aba está visível; ao voltar, busca de novo do servidor (§3.3)
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const ligar = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (!document.hidden && temRelogioAtivo) {
        setAgoraMs(Date.now() + diferencaServidorRef.current);
        timer = setInterval(() => {
          setAgoraMs(Date.now() + diferencaServidorRef.current);
        }, 1000);
      }
    };
    const onVisibility = () => {
      ligar();
      if (!document.hidden && Date.now() - ultimaLeituraRef.current >= INTERVALO_MINIMO_MS) void sincronizarServidor();
    };
    ligar();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sincronizarServidor, temRelogioAtivo]);

  const missoesResolvidas = useMemo(() => {
    return missoes.map((m) => {
      if (
        (m.estado === "recarga" || m.estado === "aguardando") &&
        m.disponivelEm
      ) {
        const fim = new Date(m.disponivelEm).getTime();
        if (!Number.isNaN(fim) && fim <= agoraMs) {
          return { ...m, estado: "disponivel" as const, disponivelEm: null };
        }
      }
      return m;
    });
  }, [agoraMs, missoes]);

  const missaoAtual = useMemo(
    () => missoesResolvidas.find((m) => m.estado === "em_andamento") ?? null,
    [missoesResolvidas],
  );

  useEffect(() => {
    setTemMissaoAtiva(Boolean(missaoAtual));
  }, [missaoAtual, setTemMissaoAtiva]);

  const aceitarMissao = async (m: MissaoPainel) => {
    if (missaoAtual) {
      mostrarToast(
        "Você já está em uma missão. Entregue ou desista dela antes de começar outra.",
        { erro: true },
      );
      return;
    }
    setOcupadoId(m.id);
    try {
      const res = await iniciarMissaoAction(m.id);
      if (!res.ok) {
        mostrarToast(res.mensagem, { erro: true });
        return;
      }
      await sincronizarServidor();
      const recompensa = textoRecompensasMissao(m);
      mostrarToast(`Missão aceita: ${m.titulo}. Recompensa: ${recompensa}`);
    } catch {
      mostrarToast("Não foi possível falar com o servidor. Confira sua conexão e tente de novo.", { erro: true });
    } finally {
      setOcupadoId(null);
    }
  };

  const concluirComCodigo = async (codigo: string = codigoConclusao): Promise<boolean> => {
    if (!missaoAtual) return false;
    setOcupadoId(missaoAtual.id);
    try {
      const res = await concluirMissaoCodigoAction(codigo);
      if (!res.ok) {
        mostrarToast(res.mensagem, { erro: true });
        return false;
      }
      // Código aceito e recompensa paga: pincel e selo do relato, depois a comemoração.
      Sons.tocar("missao_relato_enviar");
      Sons.tocar("missao_concluida", { atraso: 0.75 });
      await sincronizarServidor();
      setCodigoConclusao("");
      const recebido = textoRecompensasMissao({ recompensaTipo: res.data.tipo, recompensaValor: res.data.valor, recompensasExtras: res.data.extras });
      const pend = res.data.itensPendentes?.length
        ? ` Itens sem estoque no bot (${res.data.itensPendentes.map(textoExtra).join(", ")}): a Staff entrega depois.`
        : "";
      const { nivel, nivelAntes, mudouFaixa } = res.data;
      const subiu =
        typeof nivel === "number" && typeof nivelAntes === "number" && nivel > nivelAntes
          ? ` Você subiu para o nível ${nivel}!${mudouFaixa ? " Use !rs no Discord para atualizar HP e Chakra." : ""}`
          : "";
      mostrarToast(`Missão concluída. Recompensa recebida: ${recebido}.${subiu}${pend}`);
      return true;
    } catch {
      mostrarToast("Não foi possível falar com o servidor. Confira sua conexão e tente de novo.", { erro: true });
      return false;
    } finally {
      setOcupadoId(null);
    }
  };

  const confirmarDesistencia = async () => {
    if (!missaoAtual) return;
    setOcupadoId(missaoAtual.id);
    try {
      const res = await desistirMissaoAction();
      if (!res.ok) {
        mostrarToast(res.mensagem, { erro: true });
        return;
      }
      await sincronizarServidor();
      setModalDesistirAberto(false);
      mostrarToast(
        "Você desistiu da missão. A recarga começou e a vaga já está livre.",
      );
    } catch {
      mostrarToast("Não foi possível falar com o servidor. Confira sua conexão e tente de novo.", { erro: true });
    } finally {
      setOcupadoId(null);
    }
  };

  const prazoTexto = (tipo: MissaoTipo) =>
    tipo === "diaria" ? "1 dia" : tipo === "intermediaria" ? "3 dias" : "7 dias";

  return (
    <section aria-labelledby="h-missoes">
      <div className="ev-head-row">
        <div className="ph">
          <h1 id="h-missoes">
            <NarutoText>Missões</NarutoText>
          </h1>
          <p>
            Uma missão por vez. Ao entregar ou desistir, a recarga começa na hora
            (diária: 1 dia · intermediária: 3 dias · avançada: 7 dias).
          </p>
        </div>
        {isAdmin ? (
          <Link href="/admin/missoes" className="btn sm">
            <NarutoText>Gerenciar missões</NarutoText>
          </Link>
        ) : null}
      </div>

      {!autenticado ? (
        <div className="panel" style={{ maxWidth: 560 }}>
          <h2>
            <NarutoText>Entre com o Discord</NarutoText>
          </h2>
          <p className="note-s" style={{ margin: "8px 0 14px" }}>
            Faça login para aceitar missões, acompanhar a recarga e receber as
            recompensas.
          </p>
          <a href="/auth/discord?next=/missoes" className="btn">
            <NarutoText>Entrar com Discord</NarutoText>
          </a>
        </div>
      ) : null}

      {missaoAtual ? (
        <div className="mis-atual" aria-label="Missão atual">
          <div className="mis-meta" style={{ marginBottom: 8 }}>
            <span className="kind live">
              <NarutoText>Missão atual</NarutoText>
            </span>
            <span className="mis-rank">Rank {missaoAtual.rank}</span>
            <span className="mis-ryo">
              {missaoAtual.recompensaTipo === "sryo" && missaoAtual.recompensaValor > 0 ? <MoedaRyo /> : null} {textoRecompensasMissao(missaoAtual)}
            </span>
          </div>
          <h2 style={{ fontSize: "1.6rem", marginBottom: 6 }}>
            <NarutoText>{missaoAtual.titulo}</NarutoText>
          </h2>
          <p style={{ color: "var(--text-2)", marginBottom: 10 }}>
            {missaoAtual.descricao}
          </p>
          {missaoAtual.iniciadaEm ? (
            <p className="note-s" style={{ marginBottom: 12 }}>
              Em andamento há{" "}
              <strong>
                {formatarDecorrido(
                  agoraMs - new Date(missaoAtual.iniciadaEm).getTime(),
                )}
              </strong>{" "}
              (iniciada em {formatarDataBrasilia(missaoAtual.iniciadaEm)}).
            </p>
          ) : null}
          <form className="mis-codigo-form" onSubmit={(event) => { event.preventDefault(); void concluirComCodigo(); }}>
            <label htmlFor="codigo-conclusao-missao">Código de conclusão fornecido pela Staff</label>
            <div>
              <input
                id="codigo-conclusao-missao"
                value={codigoConclusao}
                onChange={(event) => setCodigoConclusao(event.target.value.replace(/\D/g, "").slice(0, 5))}
                maxLength={5}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="00000"
              />
              <button type="submit" className="btn" disabled={ocupadoId === missaoAtual.id || codigoConclusao.length === 0}>
                <NarutoText>Entregar</NarutoText>
              </button>
            </div>
          </form>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
            <button
              type="button"
              className="btn sec"
              disabled={ocupadoId === missaoAtual.id}
              onClick={() => setModalDesistirAberto(true)}
            >
              <NarutoText>Abandonar</NarutoText>
            </button>
          </div>
        </div>
      ) : null}

      <div style={{ minHeight: 540 }}>
      {carregando ? (
        <div className="mis-grid" aria-busy="true" aria-label="Carregando missões">
          {[1, 2, 3].map((n) => (
            <div key={n} className="sk-manga" style={{ height: 185 }} />
          ))}
        </div>
      ) : missoesResolvidas.length === 0 && falhou ? (
        <div className="empty" role="alert">
          <b>
            <NarutoText>Não deu para carregar as missões</NarutoText>
          </b>
          <button type="button" className="btn sm" onClick={() => void sincronizarServidor()}>
            Tentar de novo
          </button>
        </div>
      ) : missoesResolvidas.length === 0 ? (
        <div className="empty">
          <b>
            <NarutoText>Nenhuma missão no quadro ainda</NarutoText>
          </b>
          Quando a staff publicar missões, elas aparecem aqui.
        </div>
      ) : (
        GRUPOS.map((grupo) => {
          const lista = missoesResolvidas.filter(
            (m) => m.tipo === grupo.tipo && m.id !== missaoAtual?.id,
          );
          if (lista.length === 0) return null;
          return (
            <section key={grupo.tipo} aria-labelledby={`h-grp-${grupo.tipo}`}>
              <div className="sec-h">
                <h2 id={`h-grp-${grupo.tipo}`}>
                  <NarutoText>{grupo.titulo}</NarutoText>
                </h2>
                <span className="brush" aria-hidden="true" />
              </div>
              <p className="note-s" style={{ marginBottom: 12 }}>
                {grupo.prazo}
              </p>
              <div className="mis-grid mis-grid-perg">
                {lista.map((m) => {
                  const emRecarga =
                    m.estado === "recarga" || m.estado === "aguardando";
                  const bloqueada =
                    Boolean(missaoAtual) && m.estado === "disponivel";
                  const fimMs = m.disponivelEm
                    ? new Date(m.disponivelEm).getTime()
                    : 0;
                  const faltaMs = Math.max(0, fimMs - agoraMs);
                  const totalMs = RECARGA_MS[m.tipo];
                  const pct = emRecarga
                    ? Math.min(100, Math.max(0, Math.round((1 - faltaMs / totalMs) * 100)))
                    : 0;
                  const tipoCls = classeTipoPergaminho(m.tipo);

                  return (
                    <article
                      key={m.id}
                      className={`perg-card ${tipoCls}${emRecarga ? " recarga" : ""}${bloqueada ? " bloqueada" : ""}`}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("button,a")) return;
                        setMissaoAbertaId(m.id);
                      }}
                    >
                      <RoloPergaminho
                        tipo={m.tipo}
                        posicao="cima"
                        titulo={tituloTipoPergaminho(m.tipo)}
                        tamanho="card"
                      />
                      <div className="perg-papel">
                        <div className="perg-miolo perg-card-miolo">
                          <div className="mis-meta">
                            <span
                              className="perg-rank"
                              style={{ background: COR_RANK_MISSAO[m.rank] }}
                            >
                              <NarutoText>{`Rank ${m.rank}`}</NarutoText>
                            </span>
                            <span className="perg-ryo">
                {m.recompensaTipo === "sryo" && m.recompensaValor > 0 ? <MoedaRyo /> : null} {textoRecompensasMissao(m)}
                            </span>
                          </div>
                          <h3 style={{ fontSize: "1.3rem", margin: "4px 0 0" }}>
                            <button
                              type="button"
                              className="perg-card-open"
                              aria-haspopup="dialog"
                              onClick={() => setMissaoAbertaId(m.id)}
                            >
                              <NarutoText>{m.titulo}</NarutoText>
                            </button>
                          </h3>
                          <p className="perg-card-desc">{m.descricao}</p>
                          <p className="perg-card-meta">
                            {tituloTipoPergaminho(m.tipo)} · Volta{" "}
                            {prazoTexto(m.tipo)} após a entrega
                          </p>

                          {m.motivoRejeicao ? (
                            <p className="field-err" role="status">
                              Última entrega rejeitada: {m.motivoRejeicao}
                            </p>
                          ) : null}

                          <div style={{ marginTop: "auto", paddingTop: 6, position: "relative", zIndex: 1 }}>
                            <ParticiparCombate
                              missaoId={m.id}
                              combates={combatesAbertos.lista}
                              ocupado={combatesAbertos.ocupado}
                              aoParticipar={(id) => void combatesAbertos.participar(id)}
                            />
                            {emRecarga ? (
                              <div style={{ display: "grid", gap: 6 }}>
                                {m.estado === "aguardando" ? (
                                  <span className="kind">Aguardando avaliação</span>
                                ) : null}
                                <span className="mis-tempo">
                                  Volta em {formatarContagem(faltaMs)}
                                </span>
                                <div
                                  className="mis-barra"
                                  role="progressbar"
                                  aria-label="Progresso da recarga"
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-valuenow={pct}
                                >
                                  <i style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            ) : (
                              <span className="sopen-btn sm-card" aria-hidden="true">
                                <NarutoText>
                                  {bloqueada ? "Ver missão (ocupado)" : "Ver missão"}
                                </NarutoText>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <RoloPergaminho tipo={m.tipo} posicao="baixo" tamanho="card" />
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
      </div>

      <BottomSheet
        aberto={modalDesistirAberto}
        tituloId="h-desistir-mis"
        onFechar={() => setModalDesistirAberto(false)}
      >
        <h2 id="h-desistir-mis" style={{ fontSize: "1.4rem", marginBottom: 8 }}>
          <NarutoText>Desistir da missão?</NarutoText>
        </h2>
        <p style={{ color: "var(--text-2)", marginBottom: 14 }}>
          Você não recebe recompensa e{" "}
          <strong>{missaoAtual?.titulo}</strong> entra em recarga de{" "}
          <strong>{missaoAtual ? prazoTexto(missaoAtual.tipo) : ""}</strong>.
        </p>
        <div className="acts">
          <button
            type="button"
            className="btn sec"
            data-focus=""
            onClick={() => setModalDesistirAberto(false)}
          >
            <NarutoText>Continuar missão</NarutoText>
          </button>
          <button
            type="button"
            className="btn"
            disabled={Boolean(missaoAtual && ocupadoId === missaoAtual.id)}
            onClick={() => void confirmarDesistencia()}
          >
            <NarutoText>Desistir</NarutoText>
          </button>
        </div>
      </BottomSheet>
      {missaoAbertaId !== null ? (
        <PergaminhoMissaoModal
          missao={missoesResolvidas.find((x) => x.id === missaoAbertaId) ?? null}
          temMissaoAtiva={Boolean(missaoAtual)}
          ocupado={ocupadoId !== null}
          contagemRecarga={(() => {
            const m = missoesResolvidas.find((x) => x.id === missaoAbertaId) ?? null;
            if (!m?.disponivelEm) return null;
            const falta = Math.max(0, new Date(m.disponivelEm).getTime() - agoraMs);
            return formatarContagem(falta);
          })()}
          onFechar={() => setMissaoAbertaId(null)}
          onAceitar={(m) => void aceitarMissao(m)}
          onAbrirDesistir={() => setModalDesistirAberto(true)}
          onEntregar={(codigo) => concluirComCodigo(codigo)}
          extra={
            <ParticiparCombate
              missaoId={missaoAbertaId}
              combates={combatesAbertos.lista}
              ocupado={combatesAbertos.ocupado}
              aoParticipar={(id) => void combatesAbertos.participar(id)}
            />
          }
        />
      ) : null}
    </section>
  );
}
