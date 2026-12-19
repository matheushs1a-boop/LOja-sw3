"use client";

import { Sons } from "@/lib/sons";
import { textoExtra, textoRecompensasMissao } from "@/lib/recompensas";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { MoedaRyo } from "@/components/MoedaRyo";
import { NarutoText } from "@/components/NarutoText";
import { ParticiparCombate, useCombatesAbertos } from "@/components/ParticiparCombate";
import { SwIcon } from "@/components/Icons";
import { classeTipoPergaminho, RoloPergaminho } from "@/components/RoloPergaminho";

const PergaminhoMissaoModal = dynamic(
  () => import("@/components/PergaminhoMissaoModal").then((m) => m.PergaminhoMissaoModal),
  { ssr: false },
);
import {
  carregarMinhasMissoes,
  concluirMissaoCodigoAction,
  desistirMissaoAction,
  iniciarMissaoAction,
} from "@/app/missoes/actions";
import type { MissaoPainel, MissaoRank, MissaoTipo } from "@/types";

const DIA_MS = 24 * 3600 * 1000;

/** Visual de cada tipo (protótipo loja-sw3.html: Diária verde, Tridiária dourada, Semanal vermelha). */
const TIPO_META: Record<MissaoTipo, { label: string; prazo: string; recargaMs: number; btnBg: string; btnTxt: string }> = {
  diaria: { label: "Missão Diária", prazo: "Volta 1 dia após a entrega", recargaMs: DIA_MS, btnBg: "#49B85B", btnTxt: "#162B0B" },
  intermediaria: { label: "Missão Tridiária", prazo: "Volta 3 dias após a entrega", recargaMs: 3 * DIA_MS, btnBg: "#E5B83E", btnTxt: "#2B1505" },
  avancada: { label: "Missão Semanal", prazo: "Volta 7 dias após a entrega", recargaMs: 7 * DIA_MS, btnBg: "#DB241C", btnTxt: "#FFFFFF" },
};

const RANK_COR: Record<MissaoRank, { bg: string; fg: string }> = {
  S: { bg: "#DB241C", fg: "#FFFFFF" },
  A: { bg: "#F4641E", fg: "#2B1505" },
  B: { bg: "#C98A12", fg: "#2B1505" },
  C: { bg: "#4F6D63", fg: "#FFFFFF" },
  D: { bg: "#0A64C3", fg: "#FFFFFF" },
};

function durMis(ms: number): string {
  ms = Math.max(0, ms);
  const d = Math.floor(ms / DIA_MS);
  const h = Math.floor((ms % DIA_MS) / 36e5);
  const mi = Math.floor((ms % 36e5) / 6e4);
  const sg = Math.floor((ms % 6e4) / 1e3);
  const p2 = (n: number) => String(n).padStart(2, "0");
  if (d) return `${d}d ${p2(h)}h ${p2(mi)}min`;
  if (h) return `${h}h ${p2(mi)}min`;
  return `${mi}min ${p2(sg)}s`;
}

function quandoMis(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Seção "Missões ativas" da loja, igual ao protótipo, com dados reais do Supabase. */
const MSG_REDE = "Não foi possível falar com o servidor. Confira a internet e tente de novo.";

export function MissoesAtivasLoja() {
  const { autenticado, usuarioAtual, isAdminPainel: isAdmin, mostrarToast, setTemMissaoAtiva } = useApp();
  const usuarioId = usuarioAtual?.id ?? null;
  const [missoes, setMissoes] = useState<MissaoPainel[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  const difServidor = useRef(0);
  const [missaoAbertaId, setMissaoAbertaId] = useState<number | null>(null);
  const [desistirAberto, setDesistirAberto] = useState(false);
  const [codigoConclusao, setCodigoConclusao] = useState("");
  const combatesAbertos = useCombatesAbertos();

  const carregar = useCallback(async () => {
    try {
      const r = await carregarMinhasMissoes();
      if (r.ok) {
        difServidor.current = r.data.servidorAgoraMs - Date.now();
        setAgoraMs(r.data.servidorAgoraMs);
        setMissoes(r.data.missoes);
        setFalhou(false);
      } else {
        setFalhou(true);
      }
    } catch {
      setFalhou(true);
    }
    // usuarioId/autenticado: garante que cada player sempre carregue o próprio timer individual.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autenticado, usuarioId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const temRelogioAtivo = useMemo(
    () =>
      (missoes ?? []).some(
        (m) => m.estado === "em_andamento" || m.estado === "recarga" || m.estado === "aguardando",
      ),
    [missoes],
  );

  // Relógio de 1s só quando existe missão em andamento ou em recarga e a aba está visível.
  useEffect(() => {
    if (!temRelogioAtivo) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const ligar = () => {
      if (timer) clearInterval(timer);
      timer = null;
      if (!document.hidden) {
        setAgoraMs(Date.now() + difServidor.current);
        timer = setInterval(() => setAgoraMs(Date.now() + difServidor.current), 1000);
      }
    };
    ligar();
    document.addEventListener("visibilitychange", ligar);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", ligar);
    };
  }, [temRelogioAtivo]);

  const lista = useMemo(
    () =>
      (missoes ?? []).map((m) => {
        if ((m.estado === "recarga" || m.estado === "aguardando") && m.disponivelEm) {
          if (new Date(m.disponivelEm).getTime() <= agoraMs) {
            return { ...m, estado: "disponivel" as const, disponivelEm: null };
          }
        }
        return m;
      }),
    [missoes, agoraMs],
  );
  const atual = lista.find((m) => m.estado === "em_andamento") ?? null;

  useEffect(() => {
    if (missoes !== null) setTemMissaoAtiva(Boolean(atual));
  }, [atual, missoes, setTemMissaoAtiva]);

  const aceitar = async (m: MissaoPainel) => {
    setOcupado(true);
    try {
      const r = await iniciarMissaoAction(m.id);
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return;
      }
      await carregar();
      const premio = textoRecompensasMissao(m);
      mostrarToast(`Missão aceita: ${m.titulo}. Recompensa: ${premio}`);
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const concluirComCodigo = async (codigo: string = codigoConclusao): Promise<boolean> => {
    setOcupado(true);
    try {
      const result = await concluirMissaoCodigoAction(codigo);
      if (!result.ok) {
        mostrarToast(result.mensagem, { erro: true });
        return false;
      }
      // Código aceito e recompensa paga: pincel e selo do relato, depois a comemoração.
      Sons.tocar("missao_relato_enviar");
      Sons.tocar("missao_concluida", { atraso: 0.75 });
      const recompensa = textoRecompensasMissao({ recompensaTipo: result.data.tipo, recompensaValor: result.data.valor, recompensasExtras: result.data.extras });
      const pend = result.data.itensPendentes?.length
        ? ` Itens sem estoque no bot (${result.data.itensPendentes.map(textoExtra).join(", ")}): a Staff entrega depois.`
        : "";
      setCodigoConclusao("");
      await carregar();
      const { nivel, nivelAntes, mudouFaixa } = result.data;
      const subiu =
        typeof nivel === "number" && typeof nivelAntes === "number" && nivel > nivelAntes
          ? ` Você subiu para o nível ${nivel}!${mudouFaixa ? " Use !rs no Discord para atualizar HP e Chakra." : ""}`
          : "";
      mostrarToast(`Missão concluída. Recompensa recebida: ${recompensa}.${subiu}${pend}`);
      return true;
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const desistir = async () => {
    setOcupado(true);
    try {
      const r = await desistirMissaoAction();
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return;
      }
      setDesistirAberto(false);
      await carregar();
      mostrarToast("Você desistiu da missão. A recarga começou e a vaga já está livre.");
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const rodape = (m: MissaoPainel) => {
    const meta = TIPO_META[m.tipo];
    const estilo = { "--mbtn-bg": meta.btnBg, "--mbtn-t": meta.btnTxt } as CSSProperties;
    if (m.estado === "em_andamento") {
      const desde = m.iniciadaEm ? agoraMs - new Date(m.iniciadaEm).getTime() : 0;
      return (
        <>
          <div className="mis-estado">
            <SwIcon name="i-clock" />
            <span>
              Em andamento há <b className="mis-timer">{durMis(desde)}</b>
            </span>
          </div>
          <div className="mscroll-foot">
            <button type="button" className="mscroll-btn sec" disabled={ocupado} onClick={() => setDesistirAberto(true)}>
              <NarutoText>Abandonar</NarutoText>
            </button>
          </div>
          <form
            className="mis-codigo-form"
            onSubmit={(event) => { event.preventDefault(); void concluirComCodigo(); }}
          >
            <label htmlFor={`codigo-missao-${m.id}`}>Código de conclusão fornecido pela Staff</label>
            <div>
              <input
                id={`codigo-missao-${m.id}`}
                value={codigoConclusao}
                onChange={(event) => setCodigoConclusao(event.target.value.replace(/\D/g, "").slice(0, 5))}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={5}
                placeholder="00000"
                aria-label="Código de conclusão da missão"
              />
              <button type="submit" className="mscroll-btn" style={estilo} disabled={ocupado || codigoConclusao.length === 0}>
                <NarutoText>Entregar</NarutoText>
              </button>
            </div>
          </form>
        </>
      );
    }
    if ((m.estado === "aguardando" || m.estado === "recarga") && m.disponivelEm) {
      const fim = new Date(m.disponivelEm).getTime();
      const pct = Math.max(0, Math.min(100, Math.round((1 - (fim - agoraMs) / meta.recargaMs) * 100)));
      return (
        <>
          <div className="mis-estado">
            <SwIcon name="i-clock" />
            <span>
              {m.estado === "aguardando" ? "Entregue. " : "Concluída. "}Volta em{" "}
              <b className="mis-timer">{durMis(fim - agoraMs)}</b>
            </span>
          </div>
          <div
            className="mis-barra"
            role="progressbar"
            aria-label="Recarga da missão"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <i style={{ width: `${pct}%` }} />
          </div>
          <small className="mis-quando" title={quandoMis(m.disponivelEm)}>
            {m.estado === "aguardando" ? "Aguardando a staff conferir" : `Disponível ${quandoMis(m.disponivelEm)}`}
          </small>
        </>
      );
    }
    return (
      <>
        {m.motivoRejeicao ? <small className="mis-quando">Entrega rejeitada: {m.motivoRejeicao}</small> : null}
        <div className="mscroll-foot">
          {!autenticado ? (
            <a className="mscroll-btn" style={estilo} href="/auth/discord?next=/loja">
              <NarutoText>Aceitar missão</NarutoText>
            </a>
          ) : (
          <button
            type="button"
            className="mscroll-btn"
            style={estilo}
            disabled={ocupado || Boolean(atual)}
            title={atual ? "Entregue ou desista da missão atual antes de aceitar outra." : undefined}
            onClick={() => void aceitar(m)}
          >
            <NarutoText>{atual ? "Termine a atual" : "Aceitar missão"}</NarutoText>
          </button>
          )}
        </div>
      </>
    );
  };

  return (
    <section className="missoes-mural-sec" aria-labelledby="h-missoes-mural" aria-busy={missoes === null && !falhou}>
      <div className="missoes-head-row">
        <div className="sec-h">
          <h2 id="h-missoes-mural">
            <NarutoText>Missões ativas</NarutoText>
          </h2>
          <span className="brush" aria-hidden="true" />
        </div>
        {isAdmin ? (
          <Link href="/admin/missoes" className="btn sm">
            <SwIcon name="i-plus" />
            <NarutoText>Nova missão</NarutoText>
          </Link>
        ) : null}
      </div>

      {missoes === null && falhou ? (
        <div className="empty" role="alert">
          <b>
            <NarutoText>Não deu para carregar as missões</NarutoText>
          </b>
          <button type="button" className="btn sm" onClick={() => void carregar()}>
            Tentar de novo
          </button>
        </div>
      ) : missoes === null ? (
        <div className="missoes-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="sk-manga" style={{ height: 300 }} />
          ))}
        </div>
      ) : lista.length === 0 ? (
        <div className="empty">
          <b>
            <NarutoText>Nenhuma missão no quadro ainda</NarutoText>
          </b>
          Quando a staff publicar missões, elas aparecem aqui.
        </div>
      ) : (
        <div className="missoes-grid">
          {lista.map((m) => {
            const meta = TIPO_META[m.tipo];
            const rc = RANK_COR[m.rank];
            return (
              <article
                key={m.id}
                className={`mscroll-card ${classeTipoPergaminho(m.tipo)} mis-${m.estado}`}
                aria-label={`${meta.label}: ${m.titulo}`}
                onClick={(e) => {
                  const alvo = e.target as HTMLElement | null;
                  if (alvo?.closest("button, a, input, select, textarea")) return;
                  setMissaoAbertaId(m.id);
                }}
              >
                <RoloPergaminho tipo={m.tipo} posicao="cima" titulo={meta.label} tamanho="card" />
                <div className="perg-papel">
                  <div className="mscroll-inner">
                    <div className="mscroll-meta">
                      <span className="mscroll-rk" style={{ "--mrk-bg": rc.bg, "--mrk-t": rc.fg } as CSSProperties}>
                        Rank {m.rank}
                      </span>
                      <span className="mscroll-ryo">
                        {m.recompensaTipo === "sryo" && m.recompensaValor > 0 ? <MoedaRyo /> : null} {textoRecompensasMissao(m)}
                      </span>
                    </div>
                    <h3 className="mscroll-title">
                      <button
                        type="button"
                        className="mscroll-open"
                        aria-haspopup="dialog"
                        onClick={() => setMissaoAbertaId(m.id)}
                      >
                        <NarutoText>{m.titulo}</NarutoText>
                      </button>
                    </h3>
                    <p className="mscroll-desc">{m.descricao}</p>
                    <span className="mscroll-sub">
                      {meta.label} · {meta.prazo}
                    </span>
                    <ParticiparCombate
                      missaoId={m.id}
                      combates={combatesAbertos.lista}
                      ocupado={combatesAbertos.ocupado}
                      aoParticipar={(id) => void combatesAbertos.participar(id)}
                    />
                    {rodape(m)}
                  </div>
                </div>
                <RoloPergaminho tipo={m.tipo} posicao="baixo" tamanho="card" />
              </article>
            );
          })}
        </div>
      )}

      {missaoAbertaId !== null && (() => {
        const aberta = lista.find((m) => m.id === missaoAbertaId) ?? null;
        if (!aberta) return null;
        const contagem =
          aberta.estado === "em_andamento" && aberta.iniciadaEm
            ? durMis(agoraMs - new Date(aberta.iniciadaEm).getTime())
            : aberta.disponivelEm
              ? `${durMis(new Date(aberta.disponivelEm).getTime() - agoraMs)} (${quandoMis(aberta.disponivelEm)})`
              : null;
        return (
          <PergaminhoMissaoModal
            key={aberta.id}
            missao={aberta}
            temMissaoAtiva={Boolean(atual)}
            ocupado={ocupado}
            contagemRecarga={contagem}
            onFechar={() => setMissaoAbertaId(null)}
            onAceitar={(m) => {
              if (!autenticado) {
                window.location.href = "/auth/discord?next=/loja";
                return;
              }
              void aceitar(m);
            }}
            onAbrirDesistir={() => setDesistirAberto(true)}
            onEntregar={(codigo) => concluirComCodigo(codigo)}
            extra={
              <ParticiparCombate
                missaoId={aberta.id}
                combates={combatesAbertos.lista}
                ocupado={combatesAbertos.ocupado}
                aoParticipar={(id) => void combatesAbertos.participar(id)}
              />
            }
          />
        );
      })()}

      <BottomSheet aberto={desistirAberto} tituloId="h-desistir-loja" onFechar={() => setDesistirAberto(false)}>
        <h2 id="h-desistir-loja" style={{ fontSize: "1.4rem", marginBottom: 8 }}>
          <NarutoText>{atual ? `Desistir de “${atual.titulo}”?` : "Desistir da missão?"}</NarutoText>
        </h2>
        <p className="note-s" style={{ marginBottom: 12 }}>
          A recarga começa agora e você não recebe a recompensa.
        </p>
        <div className="acts">
          <button type="button" className="btn sec" onClick={() => setDesistirAberto(false)}>
            <NarutoText>Continuar na missão</NarutoText>
          </button>
          <button type="button" className="btn" disabled={ocupado} onClick={() => void desistir()}>
            <NarutoText>Desistir</NarutoText>
          </button>
        </div>
      </BottomSheet>
    </section>
  );
}
