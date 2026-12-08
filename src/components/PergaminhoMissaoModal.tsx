"use client";

import { Sons } from "@/lib/sons";
import { textoRecompensasMissao } from "@/lib/recompensas";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import {
  classeTipoPergaminho,
  COR_RANK_MISSAO,
  COR_TXT_RANK_MISSAO,
  RoloPergaminho,
  tituloTipoPergaminho,
} from "@/components/RoloPergaminho";
import type { MissaoPainel, MissaoTipo } from "@/types";
import { MoedaRyo } from "@/components/MoedaRyo";

import "./pergaminho-codigo.css";

export interface PergaminhoMissaoModalProps {
  missao: MissaoPainel | null;
  temMissaoAtiva: boolean;
  ocupado?: boolean;
  contagemRecarga?: string | null;
  onFechar: () => void;
  onAceitar: (missao: MissaoPainel) => void;
  onAbrirDesistir: () => void;
  /** Entrega com o código da Staff (até 5 dígitos). Devolve true se a missão foi concluída. */
  onEntregar?: (codigo: string) => Promise<boolean>;
  /** Conteúdo extra acima dos botões (ex.: "Participar do combate"). */
  extra?: React.ReactNode;
}

function prazoVolta(tipo: MissaoTipo): string {
  if (tipo === "intermediaria") return "Volta 3 dias após a entrega.";
  if (tipo === "avancada") return "Volta 7 dias após a entrega.";
  return "Volta 1 dia após a entrega.";
}

function requisitosPadrao(m: MissaoPainel): string[] {
  const rankReq =
    m.rank === "S"
      ? "Rank Chūnin ou acima"
      : m.rank === "A" || m.rank === "B"
        ? "Rank Genin ou acima"
        : "Qualquer rank";
  const grupo =
    m.tipo === "avancada"
      ? "Esquadrão de 3 a 4 ninjas"
      : m.tipo === "intermediaria"
        ? "Dupla ou trio"
        : "Pode ser feita sozinho";
  const relato =
    m.tipo === "avancada"
      ? "Relato com o desfecho completo no canal de RP"
      : m.tipo === "intermediaria"
        ? "Relato com o trajeto e os eventos da cena"
        : "Relato com pelo menos 3 linhas no canal de RP";
  return [rankReq, grupo, relato];
}

export function PergaminhoMissaoModal({
  missao,
  temMissaoAtiva,
  ocupado = false,
  contagemRecarga = null,
  onFechar,
  onAceitar,
  extra,
  onAbrirDesistir,
  onEntregar,
}: PergaminhoMissaoModalProps) {
  const { registrarSheetAberta } = useApp();
  const [codigo, setCodigo] = useState("");
  const [montado, setMontado] = useState(false);
  const [abertoAnim, setAbertoAnim] = useState(false);
  const fechandoRef = useRef(false);
  const restaurarFocoRef = useRef(true);
  const fecharTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fecharBtnRef = useRef<HTMLButtonElement | null>(null);
  const ultimoFocoRef = useRef<HTMLElement | null>(null);
  const dragY0Ref = useRef<number | null>(null);
  const onFecharRef = useRef(onFechar);

  const missaoId = missao?.id ?? null;

  useEffect(() => {
    onFecharRef.current = onFechar;
  }, [onFechar]);

  useEffect(() => {
    setMontado(true);
  }, []);

  const iniciarFechamento = useCallback((depois?: () => void) => {
    if (fechandoRef.current) return;
    fechandoRef.current = true;
    restaurarFocoRef.current = !depois;
    Sons.tocar("missao_pergaminho_fechar"); // junto com o enrolar (no lugar do ui_modal_fechar)
    setAbertoAnim(false);
    const reduz =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (fecharTimerRef.current) clearTimeout(fecharTimerRef.current);
    fecharTimerRef.current = setTimeout(() => {
      fecharTimerRef.current = null;
      fechandoRef.current = false;
      onFecharRef.current();
      depois?.();
    }, reduz ? 0 : 620);
  }, []);

  useEffect(() => {
    if (missaoId === null) return;
    fechandoRef.current = false;
    restaurarFocoRef.current = true;
    ultimoFocoRef.current = document.activeElement as HTMLElement | null;
    const liberarInerte = registrarSheetAberta();

    const scrollAntes = window.scrollY || window.pageYOffset || 0;
    const prevPos = document.body.style.position;
    const prevTop = document.body.style.top;
    const prevLeft = document.body.style.left;
    const prevRight = document.body.style.right;
    document.documentElement.classList.add("sheet-open");
    document.body.classList.add("sheet-open");
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollAntes}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";

    let raf2: number | null = null;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        // O desenrolar dura ~1,2 s (globals.css) para o estalo final do som cair no fim.
        Sons.tocar("missao_pergaminho_abrir", { variar: false });
        setAbertoAnim(true);
      });
    });

    const reduz = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const focoTimer = setTimeout(() => {
      fecharBtnRef.current?.focus({ preventScroll: true });
    }, reduz ? 0 : 480);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        iniciarFechamento();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focaveis = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            "button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])",
          ),
        );
        if (focaveis.length === 0) return;
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        const atual = document.activeElement;
        if (e.shiftKey) {
          if (atual === primeiro || !dialogRef.current.contains(atual)) {
            e.preventDefault();
            ultimo.focus();
          }
        } else if (atual === ultimo || !dialogRef.current.contains(atual)) {
          e.preventDefault();
          primeiro.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
      clearTimeout(focoTimer);
      if (fecharTimerRef.current) {
        clearTimeout(fecharTimerRef.current);
        fecharTimerRef.current = null;
      }
      document.removeEventListener("keydown", onKeyDown);
      document.documentElement.classList.remove("sheet-open");
      document.body.classList.remove("sheet-open");
      document.body.style.position = prevPos;
      document.body.style.top = prevTop;
      document.body.style.left = prevLeft;
      document.body.style.right = prevRight;
      window.scrollTo(0, scrollAntes);
      liberarInerte();
      setAbertoAnim(false);
      if (restaurarFocoRef.current) {
        ultimoFocoRef.current?.focus({ preventScroll: true });
      }
    };
  }, [iniciarFechamento, missaoId, registrarSheetAberta]);

  if (!missao || !montado) return null;

  const tipoCls = classeTipoPergaminho(missao.tipo);
  const tipoRotulo = tituloTipoPergaminho(missao.tipo);
  const reqs = requisitosPadrao(missao);
  const emAndamento = missao.estado === "em_andamento";
  const emRecarga = missao.estado === "recarga" || missao.estado === "aguardando";
  const bloqueada = temMissaoAtiva && missao.estado === "disponivel";

  let motivo: string | null = null;
  if (missao.estado === "em_andamento") {
    motivo = contagemRecarga
      ? `Em andamento há ${contagemRecarga}.`
      : "Missão em andamento.";
  } else if (missao.estado === "aguardando") {
    motivo = contagemRecarga
      ? `Entregue — aguardando avaliação da staff. Volta em ${contagemRecarga}.`
      : "Entregue — aguardando avaliação da staff.";
  } else if (missao.estado === "recarga") {
    motivo = contagemRecarga ? `Volta em ${contagemRecarga}.` : "Missão em recarga.";
  } else if (bloqueada) {
    motivo = "Você já está em uma missão. Entregue ou abandone ela antes de começar outra.";
  } else if (missao.motivoRejeicao) {
    motivo = `Última entrega rejeitada: ${missao.motivoRejeicao}`;
  }

  return createPortal(
    <div
      className={`sopen${abertoAnim ? " is-open" : ""}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) iniciarFechamento();
      }}
    >
      <div className="sopen-back" onClick={() => iniciarFechamento()} />
      <div
        ref={dialogRef}
        className={`sopen-perg ${tipoCls}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pMissaoTitulo"
      >
        <RoloPergaminho
          tipo={missao.tipo}
          posicao="cima"
          titulo={tipoRotulo}
          tamanho="aberto"
          onTouchStart={(e) => {
            dragY0Ref.current = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            if (
              dragY0Ref.current !== null &&
              e.changedTouches[0].clientY - dragY0Ref.current > 110
            ) {
              iniciarFechamento();
            }
            dragY0Ref.current = null;
          }}
        >
          <button
            ref={fecharBtnRef}
            type="button"
            className="sopen-x"
            aria-label="Fechar missão"
            onClick={() => iniciarFechamento()}
          >
            ×
          </button>
        </RoloPergaminho>

        <div className="perg-papel">
          <div className="perg-miolo">
            <span className="sr-only">{tipoRotulo}</span>
            <div className="mscroll-meta">
              <span
                className="mscroll-rk"
                style={
                  {
                    "--mrk-bg": COR_RANK_MISSAO[missao.rank],
                    "--mrk-t": COR_TXT_RANK_MISSAO[missao.rank],
                  } as CSSProperties
                }
              >
                Rank {missao.rank}
              </span>
              <span className="mscroll-ryo">
                {missao.recompensaTipo === "sryo" && missao.recompensaValor > 0 ? <MoedaRyo /> : null} {textoRecompensasMissao(missao)}
              </span>
            </div>

            <h2 className="sopen-titulo" id="pMissaoTitulo">
              <NarutoText>{missao.titulo}</NarutoText>
            </h2>
            <p className="sopen-desc">{missao.descricao}</p>

            <h3 className="sopen-subh">Requisitos</h3>
            <ul className="sopen-req">
              {reqs.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>

            <p className="sopen-volta">{prazoVolta(missao.tipo)}</p>
            {motivo ? <p className="sopen-motivo">{motivo}</p> : null}
            {extra}

            {emAndamento && onEntregar ? (
              <form
                className="sopen-codigo"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!codigo || ocupado) return;
                  void onEntregar(codigo).then((ok) => {
                    if (ok) {
                      setCodigo("");
                      iniciarFechamento();
                    }
                  });
                }}
              >
                <label htmlFor={`sopen-codigo-${missao.id}`}>Código de conclusão da Staff</label>
                <input
                  id={`sopen-codigo-${missao.id}`}
                  value={codigo}
                  onChange={(event) => setCodigo(event.target.value.replace(/\D/g, "").slice(0, 5))}
                  inputMode="numeric"
                  pattern="[0-9]{1,5}"
                  maxLength={5}
                  autoComplete="one-time-code"
                  placeholder="00000"
                />
                <div className="sopen-acoes">
                  <button
                    type="button"
                    className="sopen-btn sec"
                    disabled={ocupado}
                    onClick={() => iniciarFechamento(onAbrirDesistir)}
                  >
                    <NarutoText>Abandonar</NarutoText>
                  </button>
                  <button type="submit" className="sopen-btn" disabled={ocupado || !codigo}>
                    <NarutoText>Entregar</NarutoText>
                  </button>
                </div>
              </form>
            ) : null}

            <div className="sopen-acoes" hidden={emAndamento && Boolean(onEntregar)}>
              {emAndamento ? (
                <>
                  <button
                    type="button"
                    className="sopen-btn sec"
                    disabled={ocupado}
                    onClick={() => iniciarFechamento(onAbrirDesistir)}
                  >
                    <NarutoText>Abandonar</NarutoText>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="sopen-btn sec"
                    onClick={() => iniciarFechamento()}
                  >
                    <NarutoText>Voltar</NarutoText>
                  </button>
                  <button
                    type="button"
                    className="sopen-btn"
                    disabled={emRecarga || bloqueada || ocupado}
                    onClick={() => iniciarFechamento(() => onAceitar(missao))}
                  >
                    <NarutoText>
                      {emRecarga
                        ? missao.estado === "aguardando"
                          ? "Aguardando avaliação"
                          : "Em recarga"
                        : bloqueada
                          ? "Termine a atual"
                          : "Aceitar missão"}
                    </NarutoText>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <RoloPergaminho tipo={missao.tipo} posicao="baixo" tamanho="aberto" />
      </div>
    </div>,
    document.body,
  );
}
