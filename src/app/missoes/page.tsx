"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { PergaminhoMissaoModal } from "@/components/PergaminhoMissaoModal";
import { ParticiparCombate, useCombatesAbertos } from "@/components/ParticiparCombate";
import {
  classeTipoPergaminho,
  COR_RANK_MISSAO,
  RoloPergaminho,
  tituloTipoPergaminho,
} from "@/components/RoloPergaminho";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import { deveExibirContador, LIMITES } from "@/lib/limites";
import {
  carregarMinhasMissoes,
  desistirMissaoAction,
  entregarMissaoAction,
  iniciarMissaoAction,
} from "@/app/missoes/actions";
import type { MissaoPainel, MissaoTipo } from "@/types";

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

const MOCK_MISSOES: MissaoPainel[] = [
  {
    id: 1,
    titulo: "Patrulha do portão leste",
    descricao:
      "Faça uma ronda de uma cena no portão leste e relate qualquer movimentação estranha.",
    tipo: "diaria",
    rank: "D",
    recompensaRyo: 300,
    estado: "disponivel",
  },
  {
    id: 2,
    titulo: "Entrega de pergaminhos",
    descricao:
      "Leve três pergaminhos lacrados até o posto da vila vizinha sem abrir nenhum.",
    tipo: "diaria",
    rank: "C",
    recompensaRyo: 500,
    estado: "disponivel",
  },
  {
    id: 3,
    titulo: "Escolta do mercador",
    descricao:
      "Proteja a caravana do mercador Tanaka até a ponte do rio durante uma cena completa.",
    tipo: "intermediaria",
    rank: "B",
    recompensaRyo: 1500,
    estado: "disponivel",
  },
  {
    id: 4,
    titulo: "Ninjas renegados na floresta",
    descricao:
      "Encontre e capture o grupo de renegados avistado na Floresta Cinzenta.",
    tipo: "intermediaria",
    rank: "A",
    recompensaRyo: 3000,
    estado: "disponivel",
  },
  {
    id: 5,
    titulo: "Assalto à fortaleza da névoa",
    descricao:
      "Infiltre-se na fortaleza, recupere o selo roubado e saia sem disparar alarmes.",
    tipo: "avancada",
    rank: "S",
    recompensaRyo: 8000,
    estado: "disponivel",
  },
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
    modoSupabase,
    autenticado,
    mostrarToast,
    setTemMissaoAtiva,
    setRelatosPendentesCount,
  } = useApp();

  const [missoes, setMissoes] = useState<MissaoPainel[]>(MOCK_MISSOES);
  const [carregando, setCarregando] = useState(modoSupabase);
  const [ocupadoId, setOcupadoId] = useState<number | null>(null);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  const diferencaServidorRef = useRef(0);

  const [modalEntregaAberto, setModalEntregaAberto] = useState(false);
  const [modalDesistirAberto, setModalDesistirAberto] = useState(false);
  const [missaoAbertaId, setMissaoAbertaId] = useState<number | null>(null);
  const combatesAbertos = useCombatesAbertos();
  const [relato, setRelato] = useState("");

  const sincronizarServidor = useCallback(async () => {
    if (!modoSupabase) return;
    setCarregando(true);
    try {
      const res = await carregarMinhasMissoes();
      if (res.ok) {
        diferencaServidorRef.current = res.data.servidorAgoraMs - Date.now();
        setAgoraMs(res.data.servidorAgoraMs);
        setMissoes(res.data.missoes);
      }
    } finally {
      setCarregando(false);
    }
  }, [modoSupabase]);

  useEffect(() => {
    void sincronizarServidor();
  }, [sincronizarServidor]);

  // Atualiza contador a cada 1s só com a aba visível; ao voltar, busca de novo do servidor (§3.3)
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const ligar = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (!document.hidden) {
        setAgoraMs(Date.now() + diferencaServidorRef.current);
        timer = setInterval(() => {
          setAgoraMs(Date.now() + diferencaServidorRef.current);
        }, 1000);
      }
    };
    const onVisibility = () => {
      ligar();
      if (!document.hidden) void sincronizarServidor();
    };
    ligar();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sincronizarServidor]);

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
      if (modoSupabase) {
        const res = await iniciarMissaoAction(m.id);
        if (!res.ok) {
          mostrarToast(res.mensagem, { erro: true });
          return;
        }
        await sincronizarServidor();
      } else {
        const agoraIso = new Date(agoraMs).toISOString();
        setMissoes((prev) =>
          prev.map((x) =>
            x.id === m.id
              ? { ...x, estado: "em_andamento", iniciadaEm: agoraIso }
              : x,
          ),
        );
      }
      mostrarToast(
        `Missão aceita: ${m.titulo}. Recompensa: 両 ${formatarRyo(m.recompensaRyo)}`,
      );
    } finally {
      setOcupadoId(null);
    }
  };

  const confirmarEntrega = async () => {
    if (!missaoAtual) return;
    setOcupadoId(missaoAtual.id);
    try {
      const textoLimpo = relato.trim();
      if (modoSupabase) {
        const res = await entregarMissaoAction(textoLimpo);
        if (!res.ok) {
          mostrarToast(res.mensagem, { erro: true });
          return;
        }
        await sincronizarServidor();
      } else {
        const ateIso = new Date(
          agoraMs + RECARGA_MS[missaoAtual.tipo],
        ).toISOString();
        setMissoes((prev) =>
          prev.map((x) =>
            x.id === missaoAtual.id
              ? { ...x, estado: "aguardando", disponivelEm: ateIso }
              : x,
          ),
        );
        setRelatosPendentesCount(2);
      }
      setRelato("");
      setModalEntregaAberto(false);
      mostrarToast("Relato entregue! A staff vai avaliar e liberar o Ryō.");
    } finally {
      setOcupadoId(null);
    }
  };

  const confirmarDesistencia = async () => {
    if (!missaoAtual) return;
    setOcupadoId(missaoAtual.id);
    try {
      if (modoSupabase) {
        const res = await desistirMissaoAction();
        if (!res.ok) {
          mostrarToast(res.mensagem, { erro: true });
          return;
        }
        await sincronizarServidor();
      } else {
        const ateIso = new Date(
          agoraMs + RECARGA_MS[missaoAtual.tipo],
        ).toISOString();
        setMissoes((prev) =>
          prev.map((x) =>
            x.id === missaoAtual.id
              ? { ...x, estado: "recarga", disponivelEm: ateIso }
              : x,
          ),
        );
      }
      setModalDesistirAberto(false);
      mostrarToast(
        "Você desistiu da missão. A recarga começou e a vaga já está livre.",
      );
    } finally {
      setOcupadoId(null);
    }
  };

  const prazoTexto = (tipo: MissaoTipo) =>
    tipo === "diaria" ? "1 dia" : tipo === "intermediaria" ? "3 dias" : "7 dias";

  return (
    <section aria-labelledby="h-missoes">
      <div className="ph">
        <h1 id="h-missoes">
          <NarutoText>Missões</NarutoText>
        </h1>
        <p>
          Uma missão por vez. Ao entregar ou desistir, a recarga começa na hora
          (diária: 1 dia · intermediária: 3 dias · avançada: 7 dias).
        </p>
      </div>

      {modoSupabase && !autenticado ? (
        <div className="panel" style={{ maxWidth: 560 }}>
          <h2>
            <NarutoText>Entre com o Discord</NarutoText>
          </h2>
          <p className="note-s" style={{ margin: "8px 0 14px" }}>
            Faça login para aceitar missões, acompanhar a recarga e receber Ryō
            direto no seu saldo.
          </p>
          <a href="/auth/login?next=/missoes" className="btn">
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
              両 {formatarRyo(missaoAtual.recompensaRyo)}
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
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              disabled={ocupadoId === missaoAtual.id}
              onClick={() => setModalEntregaAberto(true)}
            >
              <NarutoText>Entregar relato</NarutoText>
            </button>
            <button
              type="button"
              className="btn sec"
              disabled={ocupadoId === missaoAtual.id}
              onClick={() => setModalDesistirAberto(true)}
            >
              <NarutoText>Desistir</NarutoText>
            </button>
          </div>
        </div>
      ) : null}

      {carregando ? (
        <div className="mis-grid" aria-busy="true" aria-label="Carregando missões">
          {[1, 2, 3].map((n) => (
            <div key={n} className="sk-manga" style={{ height: 185 }} />
          ))}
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
                              両 {formatarRyo(m.recompensaRyo)}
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

      <BottomSheet
        aberto={modalEntregaAberto}
        tituloId="h-entrega-mis"
        onFechar={() => setModalEntregaAberto(false)}
      >
        <h2 id="h-entrega-mis" style={{ fontSize: "1.4rem", marginBottom: 8 }}>
          <NarutoText>Entregar relato</NarutoText>
        </h2>
        <p className="note-s" style={{ marginBottom: 12 }}>
          Ao entregar, a recarga de{" "}
          <strong>{missaoAtual ? prazoTexto(missaoAtual.tipo) : ""}</strong>{" "}
          começa imediatamente e sua vaga fica livre para outra missão.
        </p>
        <label htmlFor="relato-missao">
          Relato da cena no RP (opcional)
          <textarea
            id="relato-missao"
            rows={4}
            maxLength={LIMITES.RELATO_MISSAO.max}
            value={relato}
            onChange={(e) => setRelato(e.target.value)}
            placeholder="Resuma o que aconteceu ou cole o link da cena no Discord"
            data-focus=""
          />
        </label>
        {deveExibirContador(relato.length, LIMITES.RELATO_MISSAO.max) ? (
          <p className="note-s" aria-live="polite" style={{ marginTop: 4 }}>
            {relato.length}/{LIMITES.RELATO_MISSAO.max}
          </p>
        ) : null}
        <div className="acts" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn sec"
            onClick={() => setModalEntregaAberto(false)}
          >
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button
            type="button"
            className="btn"
            disabled={Boolean(missaoAtual && ocupadoId === missaoAtual.id)}
            onClick={() => void confirmarEntrega()}
          >
            <NarutoText>Confirmar entrega</NarutoText>
          </button>
        </div>
      </BottomSheet>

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
      <PergaminhoMissaoModal
        missao={
          missaoAbertaId !== null
            ? (missoesResolvidas.find((x) => x.id === missaoAbertaId) ?? null)
            : null
        }
        temMissaoAtiva={Boolean(missaoAtual)}
        ocupado={ocupadoId !== null}
        contagemRecarga={(() => {
          const m =
            missaoAbertaId !== null
              ? missoesResolvidas.find((x) => x.id === missaoAbertaId)
              : null;
          if (!m?.disponivelEm) return null;
          const falta = Math.max(0, new Date(m.disponivelEm).getTime() - agoraMs);
          return formatarContagem(falta);
        })()}
        onFechar={() => setMissaoAbertaId(null)}
        onAceitar={(m) => void aceitarMissao(m)}
        onAbrirEntrega={() => setModalEntregaAberto(true)}
        onAbrirDesistir={() => setModalDesistirAberto(true)}
        extra={
          missaoAbertaId !== null ? (
            <ParticiparCombate
              missaoId={missaoAbertaId}
              combates={combatesAbertos.lista}
              ocupado={combatesAbertos.ocupado}
              aoParticipar={(id) => void combatesAbertos.participar(id)}
            />
          ) : null
        }
      />
    </section>
  );
}
