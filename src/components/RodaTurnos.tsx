"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ParticipanteCombate } from "@/types";

export const BOSS_SLOT = "boss";
const CORES_AV = ["#e8561c", "#1f6fd1", "#2f8a3e", "#8a3fb8", "#c8281c", "#b07a12", "#127a7a"];

export interface EstadoTurnosSync {
  ordem: string[];
  vez: number;
  rodada: number;
  posVisual: number;
  pularCaidos: boolean;
}

export interface RodaTurnosProps {
  bossNome: string;
  bossImagemUrl?: string | null;
  bossHp: number;
  participantes: ParticipanteCombate[];
  ordem: string[];
  vez: number;
  rodada: number;
  posVisual: number;
  pularCaidos: boolean;
  /** Quando true (tela pública /combate), remove botões de edição/ação e cliques nos retratos. */
  somenteLeitura?: boolean;
  /** Destaca o jogador logado como "Você" na visão pública. */
  meuJogadorId?: string | null;
  desabilitado?: boolean;
  aoMudarTurnos?: (
    proximo: EstadoTurnosSync,
    logTexto: string | null,
    logTipo: "turno" | "boss" | "ordem",
    publico: boolean,
  ) => void;
  aoDesfazerAtalho?: () => void;
}

function iniciais(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .map((p) => p[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/**
 * Palco giratório estilo seleção de personagem (idêntico aos protótipos SW3).
 * Funciona tanto no painel da staff (interativo + atalhos + sequência editável)
 * quanto na visão dos jogadores (somente leitura).
 */
export function RodaTurnos({
  bossNome,
  bossImagemUrl = null,
  bossHp,
  participantes,
  ordem,
  vez,
  rodada,
  posVisual,
  pularCaidos,
  somenteLeitura = false,
  meuJogadorId = null,
  desabilitado = false,
  aoMudarTurnos,
  aoDesfazerAtalho,
}: RodaTurnosProps) {
  const [editando, setEditando] = useState(false);
  const [addId, setAddId] = useState<string>(BOSS_SLOT);
  const [addOnde, setAddOnde] = useState<"depois" | "fim">("depois");
  const [arrastado, setArrastado] = useState<number | null>(null);
  const [alvoDrop, setAlvoDrop] = useState<number | null>(null);

  const palcoRef = useRef<HTMLDivElement | null>(null);
  const posTelaRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const ordemSegura = useMemo(() => (ordem.length > 0 ? ordem : [BOSS_SLOT]), [ordem]);
  const n = ordemSegura.length;
  const vezSegura = Math.max(0, Math.min(n - 1, vez));
  const atualId = ordemSegura[vezSegura] ?? BOSS_SLOT;
  const bossNaVez = atualId === BOSS_SLOT;

  const mapaPart = useMemo(() => {
    const m = new Map<string, { p: ParticipanteCombate; idx: number }>();
    participantes.forEach((p, idx) => m.set(p.jogadorId, { p, idx }));
    return m;
  }, [participantes]);

  const corDe = useCallback(
    (id: string) => {
      const idx = mapaPart.get(id)?.idx ?? 0;
      return CORES_AV[idx % CORES_AV.length];
    },
    [mapaPart],
  );

  const nomeSlot = useCallback(
    (id: string) => (id === BOSS_SLOT ? bossNome : (mapaPart.get(id)?.p.nome ?? "Ninja")),
    [bossNome, mapaPart],
  );

  const curto = useCallback(
    (id: string) => {
      if (id === BOSS_SLOT) return "Boss";
      if (somenteLeitura && meuJogadorId && id === meuJogadorId) return "Você";
      return mapaPart.get(id)?.p.nome.split(" ")[0] ?? "Ninja";
    },
    [mapaPart, meuJogadorId, somenteLeitura],
  );

  const caiuSlot = useCallback(
    (id: string) => (id === BOSS_SLOT ? bossHp <= 0 : (mapaPart.get(id)?.p.hp ?? 0) <= 0),
    [bossHp, mapaPart],
  );

  // Posiciona as cartas em arco 3D (mesma matemática do protótipo SW3)
  const posicionar = useCallback(
    (posAtual: number) => {
      const palco = palcoRef.current;
      if (!palco) return;
      const W = palco.clientWidth || 560;
      const Rx = Math.min(W * 0.42, 320);
      const Ry = 56;
      const cartas = palco.querySelectorAll<HTMLElement>(".sw3-carta");
      cartas.forEach((el) => {
        const i = Number(el.dataset.i);
        const base = vezSegura - (posVisual - posAtual);
        const th = ((i - base) * 2 * Math.PI) / Math.max(1, n);
        const prof = (Math.cos(th) + 1) / 2;
        const x = Math.sin(th) * Rx;
        const y = -Math.cos(th) * Ry + Ry * 0.2;
        const s = n === 1 ? 1.15 : 0.55 + 0.6 * prof;
        el.style.transform = `translate(${x}px, ${-y}px) scale(${s})`;
        el.style.zIndex = String(Math.round(prof * 100));
        el.style.opacity = (0.35 + 0.65 * prof).toFixed(2);
      });
    },
    [n, posVisual, vezSegura],
  );

  useEffect(() => {
    const de = posTelaRef.current ?? posVisual;
    const para = posVisual;
    posTelaRef.current = para;
    const reduz =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);

    if (de === para || reduz || Math.abs(para - de) > n * 2) {
      posicionar(para);
      return;
    }

    const t0 = performance.now();
    const dur = 420 + Math.min(4, Math.abs(para - de)) * 120;
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    posicionar(de);

    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      posicionar(de + (para - de) * ease(t));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(frame);
      }
    };
    rafRef.current = requestAnimationFrame(frame);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [n, posVisual, posicionar, ordemSegura]);

  useEffect(() => {
    let rafId: number | null = null;
    const onResize = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        posicionar(posVisual);
      });
    };
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [posVisual, posicionar]);

  const passo = useCallback(
    (dir: 1 | -1) => {
      if (somenteLeitura || desabilitado || !aoMudarTurnos) return;
      let nextVez = vezSegura;
      let nextRodada = rodada;
      let nextPos = posVisual;
      let k = 0;
      let mudouRodada = false;
      do {
        nextVez += dir;
        nextPos += dir;
        k++;
        if (nextVez >= n) {
          nextVez = 0;
          nextRodada += 1;
          mudouRodada = true;
        }
        if (nextVez < 0) {
          nextVez = n - 1;
          nextRodada = Math.max(1, nextRodada - 1);
        }
      } while (pularCaidos && caiuSlot(ordemSegura[nextVez]) && k < n);

      const alvo = ordemSegura[nextVez];
      const msg = mudouRodada
        ? `Começou a rodada ${nextRodada} · Vez de ${nomeSlot(alvo)}`
        : `${dir > 0 ? "Vez de" : "Voltou para a vez de"} ${nomeSlot(alvo)}`;
      aoMudarTurnos(
        { ordem: ordemSegura, vez: nextVez, rodada: nextRodada, posVisual: nextPos, pularCaidos },
        msg,
        alvo === BOSS_SLOT ? "boss" : "turno",
        true,
      );
    },
    [aoMudarTurnos, caiuSlot, desabilitado, n, nomeSlot, ordemSegura, posVisual, pularCaidos, rodada, somenteLeitura, vezSegura],
  );

  const irParaVez = useCallback(
    (i: number) => {
      if (somenteLeitura || desabilitado || !aoMudarTurnos || i === vezSegura) return;
      const passos = (i - vezSegura + n) % n;
      const nextRodada = vezSegura + passos >= n ? rodada + 1 : rodada;
      const alvo = ordemSegura[i];
      aoMudarTurnos(
        { ordem: ordemSegura, vez: i, rodada: nextRodada, posVisual: posVisual + passos, pularCaidos },
        `Pulou para a vez de ${nomeSlot(alvo)}`,
        alvo === BOSS_SLOT ? "boss" : "turno",
        true,
      );
    },
    [aoMudarTurnos, desabilitado, n, nomeSlot, ordemSegura, posVisual, pularCaidos, rodada, somenteLeitura, vezSegura],
  );

  const ateBoss = useCallback(() => {
    if (somenteLeitura || desabilitado) return;
    for (let k = 1; k <= n; k++) {
      const i = (vezSegura + k) % n;
      if (ordemSegura[i] === BOSS_SLOT) {
        irParaVez(i);
        return;
      }
    }
  }, [desabilitado, irParaVez, n, ordemSegura, somenteLeitura, vezSegura]);

  // Atalhos de teclado da staff: → ← B e Ctrl+Z
  useEffect(() => {
    if (somenteLeitura) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        passo(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        passo(-1);
      } else if (e.key.toLowerCase() === "b" && !e.ctrlKey && !e.metaKey) {
        ateBoss();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && aoDesfazerAtalho) {
        e.preventDefault();
        aoDesfazerAtalho();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aoDesfazerAtalho, ateBoss, passo, somenteLeitura]);

  const alterarOrdem = (proxOrdem: string[], proxVez: number, msg?: string) => {
    if (!aoMudarTurnos || desabilitado) return;
    const vSeg = Math.max(0, Math.min(proxOrdem.length - 1, proxVez));
    posTelaRef.current = null;
    aoMudarTurnos(
      { ordem: proxOrdem, vez: vSeg, rodada, posVisual: vSeg, pularCaidos },
      msg ?? `Sequência: ${proxOrdem.map(curto).join(" → ")}`,
      "ordem",
      false,
    );
  };

  const mover = (de: number, para: number) => {
    if (para < 0 || para >= n || de === para) return;
    const prox = [...ordemSegura];
    const [x] = prox.splice(de, 1);
    prox.splice(para, 0, x);
    let pv = vezSegura;
    if (vezSegura === de) pv = para;
    else if (de < vezSegura && para >= vezSegura) pv--;
    else if (de > vezSegura && para <= vezSegura) pv++;
    alterarOrdem(prox, pv);
  };

  const removerVez = (i: number) => {
    if (n <= 1) return;
    const prox = ordemSegura.filter((_, idx) => idx !== i);
    let pv = vezSegura;
    if (i < pv) pv--;
    if (pv >= prox.length) pv = 0;
    alterarOrdem(prox, pv);
  };

  const inserirVez = () => {
    const prox = [...ordemSegura];
    if (addOnde === "fim") prox.push(addId);
    else prox.splice(vezSegura + 1, 0, addId);
    alterarOrdem(prox, vezSegura);
  };

  const aplicarPreset = (tipo: "todos" | "dobro" | "inter" | "primeiro") => {
    const ids = participantes.map((p) => p.jogadorId);
    const prox =
      tipo === "inter"
        ? ids.length > 0
          ? ids.flatMap((id) => [id, BOSS_SLOT])
          : [BOSS_SLOT]
        : tipo === "primeiro"
          ? [BOSS_SLOT, ...ids]
          : tipo === "dobro"
            ? [...ids, BOSS_SLOT, BOSS_SLOT]
            : [...ids, BOSS_SLOT];
    alterarOrdem(prox, 0);
  };

  const proximos: string[] = [];
  for (let k = 1; k < n && proximos.length < 3; k++) {
    const id = ordemSegura[(vezSegura + k) % n];
    if (!(pularCaidos && caiuSlot(id))) proximos.push(curto(id));
  }

  const renderAvatarChip = (id: string) => {
    if (id === BOSS_SLOT) {
      return (
        <span
          className="sw3-av boss-av sm"
          style={bossImagemUrl ? { backgroundImage: `url(${bossImagemUrl})` } : undefined}
        >
          {bossImagemUrl ? "" : "B"}
        </span>
      );
    }
    const entry = mapaPart.get(id);
    return (
      <span
        className="sw3-av sm"
        style={{
          backgroundColor: corDe(id),
          backgroundImage: entry?.p.avatarUrl ? `url(${entry.p.avatarUrl})` : undefined,
        }}
      >
        {entry?.p.avatarUrl ? "" : iniciais(entry?.p.nome ?? "N")}
      </span>
    );
  };

  const temBossNaSequencia = ordemSegura.includes(BOSS_SLOT);

  return (
    <section className="sw3-arena" aria-label="Ordem de ataque">
      <div className="sw3-arena-top">
        <h3 className="stf-h3">Ordem de ataque</h3>
        <span className="sw3-rodada num">Rodada {rodada}</span>
        {!somenteLeitura ? (
          <span className="stf-meta" style={{ marginLeft: "auto" }}>
            Clique num retrato para passar a vez direto para ele.
          </span>
        ) : null}
      </div>

      <div className="sw3-palco-wrap">
        {!somenteLeitura ? (
          <button
            type="button"
            className="sw3-seta-palco esq"
            disabled={desabilitado}
            onClick={() => passo(-1)}
            aria-label="Voltar uma vez"
          >
            ‹
          </button>
        ) : null}

        <div className="sw3-palco" ref={palcoRef}>
          {ordemSegura.map((id, i) => {
            const boss = id === BOSS_SLOT;
            const entry = boss ? null : mapaPart.get(id)?.p;
            const img = boss ? bossImagemUrl : entry?.avatarUrl ?? null;
            const caiu = caiuSlot(id);
            const ehAtual = i === vezSegura;
            const ehEu = Boolean(somenteLeitura && meuJogadorId && id === meuJogadorId);
            const cls = [
              "sw3-carta",
              boss ? "boss-c" : "",
              ehAtual ? "atual" : "",
              caiu ? "caiu" : "",
              ehEu ? "eu" : "",
            ]
              .filter(Boolean)
              .join(" ");

            const estiloRetrato = img
              ? { backgroundImage: `url(${img})` }
              : boss
                ? { background: "linear-gradient(160deg, #5a2414, #1e0f08)" }
                : { backgroundColor: corDe(id) };

            if (somenteLeitura) {
              return (
                <div key={`${id}-${i}`} className={cls} data-i={i}>
                  <span className="retrato" style={estiloRetrato}>
                    {img ? "" : boss ? "Boss" : iniciais(entry?.nome ?? "N")}
                  </span>
                  <span className="rotulo">{curto(id)}</span>
                  <span className="ord num">{i + 1}</span>
                </div>
              );
            }

            return (
              <button
                key={`${id}-${i}`}
                type="button"
                className={cls}
                data-i={i}
                disabled={desabilitado}
                onClick={() => irParaVez(i)}
                aria-label={`${ehAtual ? "Vez atual: " : "Passar a vez para "}${nomeSlot(id)}`}
              >
                <span className="retrato" style={estiloRetrato}>
                  {img ? "" : boss ? "Boss" : iniciais(entry?.nome ?? "N")}
                </span>
                <span className="rotulo">{curto(id)}</span>
                <span className="ord num">{i + 1}</span>
              </button>
            );
          })}
        </div>

        {!somenteLeitura ? (
          <button
            type="button"
            className="sw3-seta-palco dir"
            disabled={desabilitado}
            onClick={() => passo(1)}
            aria-label="Próxima vez"
          >
            ›
          </button>
        ) : null}
      </div>

      <div className="sw3-placa" aria-live="polite">
        <div className="vez">
          {bossNaVez
            ? "Turno do Boss"
            : somenteLeitura && meuJogadorId && atualId === meuJogadorId
              ? "É a sua vez"
              : "Vez de"}
        </div>
        <div className={`quem${bossNaVez ? " boss-t" : ""}`}>{nomeSlot(atualId)}</div>
        <div className="depois">Depois: {proximos.join(", ") || "—"}</div>

        {!somenteLeitura ? (
          <>
            <div className="sw3-placa-acoes">
              <button type="button" className="stf-btn sec" disabled={desabilitado} onClick={() => passo(-1)}>
                Voltar vez
              </button>
              <button type="button" className="stf-btn lg" disabled={desabilitado} onClick={() => passo(1)}>
                Próxima vez
              </button>
              <button
                type="button"
                className="stf-btn sec"
                disabled={desabilitado || bossNaVez || !temBossNaSequencia}
                onClick={ateBoss}
              >
                Avançar até o Boss
              </button>
            </div>
            <div className="sw3-atalhos">
              Atalhos: <kbd>→</kbd> próxima vez · <kbd>←</kbd> voltar · <kbd>B</kbd> até o Boss · <kbd>Ctrl Z</kbd> desfazer
            </div>
          </>
        ) : null}
      </div>

      <div className={`sw3-sequencia${editando && !somenteLeitura ? " editando" : ""}`}>
        <div className="sw3-seq-top">
          <h3 className="stf-h3">{somenteLeitura ? "Sequência da rodada" : "Sequência"}</h3>
          {!somenteLeitura ? (
            <>
              <label className="stf-check" style={{ marginLeft: "auto" }}>
                <input
                  type="checkbox"
                  checked={pularCaidos}
                  disabled={desabilitado}
                  onChange={(e) =>
                    aoMudarTurnos?.(
                      { ordem: ordemSegura, vez: vezSegura, rodada, posVisual, pularCaidos: e.target.checked },
                      null,
                      "turno",
                      false,
                    )
                  }
                />
                Pular quem estiver caído
              </label>
              <button
                type="button"
                className={`stf-btn sm${editando ? "" : " sec"}`}
                onClick={() => setEditando((v) => !v)}
              >
                {editando ? "Concluir edição" : "Editar sequência"}
              </button>
            </>
          ) : null}
        </div>

        <ol className="sw3-seq-lista">
          {ordemSegura.map((id, i) => {
            const boss = id === BOSS_SLOT;
            const caiu = caiuSlot(id);
            const ehAtual = i === vezSegura;
            return (
              <li key={`${id}-${i}`} className="sw3-seq-item">
                {i > 0 ? <span className="sw3-seta-seq" aria-hidden="true">›</span> : null}
                <div
                  className={[
                    "sw3-chip",
                    ehAtual ? "atual" : "",
                    boss ? "boss-ch" : "",
                    caiu ? "caiu" : "",
                    arrastado === i ? "arrastando" : "",
                    alvoDrop === i ? "alvo" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  draggable={!somenteLeitura && editando}
                  onDragStart={(e) => {
                    if (somenteLeitura || !editando) return;
                    setArrastado(i);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    if (somenteLeitura || !editando) return;
                    e.preventDefault();
                    setAlvoDrop(i);
                  }}
                  onDragLeave={() => setAlvoDrop(null)}
                  onDrop={(e) => {
                    if (somenteLeitura || !editando) return;
                    e.preventDefault();
                    if (arrastado !== null) mover(arrastado, i);
                    setArrastado(null);
                    setAlvoDrop(null);
                  }}
                  onDragEnd={() => {
                    setArrastado(null);
                    setAlvoDrop(null);
                  }}
                  title={nomeSlot(id)}
                >
                  <span className="n num">{i + 1}</span>
                  {renderAvatarChip(id)}
                  <span>{curto(id)}</span>
                  {!somenteLeitura && editando ? (
                    <>
                      <button
                        type="button"
                        className="mb"
                        disabled={i === 0 || desabilitado}
                        onClick={() => mover(i, i - 1)}
                        aria-label={`Mover ${curto(id)} para antes`}
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="mb"
                        disabled={i === n - 1 || desabilitado}
                        onClick={() => mover(i, i + 1)}
                        aria-label={`Mover ${curto(id)} para depois`}
                      >
                        ›
                      </button>
                      <button
                        type="button"
                        className="mb"
                        disabled={n <= 1 || desabilitado}
                        onClick={() => removerVez(i)}
                        aria-label="Remover esta vez"
                      >
                        ×
                      </button>
                    </>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>

        {!somenteLeitura && editando ? (
          <div className="sw3-seq-edicao">
            <select
              className="stf-select-sm"
              aria-label="Quem ganha a vez"
              value={addId}
              onChange={(e) => setAddId(e.target.value)}
            >
              {participantes.map((p) => (
                <option key={p.jogadorId} value={p.jogadorId}>
                  {p.nome}
                </option>
              ))}
              <option value={BOSS_SLOT}>{bossNome} (Boss)</option>
            </select>
            <select
              className="stf-select-sm"
              aria-label="Onde inserir"
              value={addOnde}
              onChange={(e) => setAddOnde(e.target.value as "depois" | "fim")}
            >
              <option value="depois">logo depois da vez atual</option>
              <option value="fim">no fim da sequência</option>
            </select>
            <button type="button" className="stf-btn sm" disabled={desabilitado} onClick={inserirVez}>
              Inserir vez
            </button>
            <span className="stf-meta" style={{ marginLeft: 6 }}>
              Modelos:
            </span>
            <button type="button" className="stf-btn sec sm" disabled={desabilitado} onClick={() => aplicarPreset("todos")}>
              Todos, depois o Boss
            </button>
            <button type="button" className="stf-btn sec sm" disabled={desabilitado} onClick={() => aplicarPreset("dobro")}>
              Boss ataca 2×
            </button>
            <button type="button" className="stf-btn sec sm" disabled={desabilitado} onClick={() => aplicarPreset("inter")}>
              Boss entre cada um
            </button>
            <button type="button" className="stf-btn sec sm" disabled={desabilitado} onClick={() => aplicarPreset("primeiro")}>
              Boss primeiro
            </button>
          </div>
        ) : null}

        {!somenteLeitura ? (
          <p className="stf-meta" style={{ marginTop: 6 }}>
            {editando
              ? "Arraste os nomes ou use ‹ › para trocar de lugar. O mesmo nome pode aparecer mais de uma vez."
              : 'Ninguém fica preso à ordem: use "Editar sequência" para trocar lugares ou dar mais vezes ao Boss.'}
          </p>
        ) : null}
      </div>
    </section>
  );
}
