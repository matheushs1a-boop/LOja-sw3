"use client";

import "@/components/staff-combate.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { BOSS_SLOT, RodaTurnos } from "@/components/RodaTurnos";
import { carregarCombateJogador } from "@/app/combate/actions";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { pct, STATUS_VIDA_META, statusVida } from "@/lib/combate";
import { formatarRyo } from "@/lib/format";
import type { CombateVisaoJogador } from "@/types";

/**
 * Barra expansível "RAID" com visual Naruto na aba de Eventos.
 * Só aparece quando há evento ativo e batalha/RAID em andamento.
 * 100% somente leitura: players veem o Boss, a rodinha de turnos (sem poder girar),
 * as passivas visíveis e a vida dos players.
 */
export function RaidEventosScroll({ temEventoAtivo }: { temEventoAtivo: boolean }) {
  const { autenticado, usuarioAtual } = useApp();
  const [raid, setRaid] = useState<CombateVisaoJogador | null>(null);
  const [aberto, setAberto] = useState(false);

  const carregar = useCallback(async () => {
    if (!temEventoAtivo) {
      setRaid(null);
      return;
    }
    if (!autenticado) {
      setRaid(null);
      return;
    }
    const r = await carregarCombateJogador();
    if (r.ok && r.data && r.data.status !== "encerrado") {
      setRaid(r.data);
    } else {
      setRaid(null);
    }
  }, [autenticado, temEventoAtivo]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (!temEventoAtivo) return;
    if (!raid?.id) return;
    let ativo = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let canal: ReturnType<NonNullable<ReturnType<typeof createBrowserSupabase>>["channel"]> | null = null;
    let supa: ReturnType<typeof createBrowserSupabase> = null;
    try {
      supa = createBrowserSupabase();
      if (!supa) return;
      const agendar = () => {
        if (!ativo || timer) return;
        timer = setTimeout(() => {
          timer = null;
          if (ativo) void carregar();
        }, 250);
      };
      canal = supa
        .channel(`sw3-raid-eventos-${raid.id}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "combate_sinais", filter: `combate_id=eq.${raid.id}` },
          agendar,
        )
        .subscribe();
    } catch {
      // Realtime opcional
    }
    return () => {
      ativo = false;
      if (timer) clearTimeout(timer);
      if (supa && canal) void supa.removeChannel(canal);
    };
  }, [carregar, raid?.id, temEventoAtivo]);

  const meuId = usuarioAtual?.id ?? null;
  const ordenados = useMemo(() => {
    if (!raid) return [];
    return [...raid.participantes].sort((a, b) => Number(b.jogadorId === meuId) - Number(a.jogadorId === meuId));
  }, [meuId, raid]);

  if (!temEventoAtivo || !raid) return null;

  const bossPct = pct(raid.boss.hp, raid.boss.hpMax);
  const atualSlot = raid.ordem[raid.vezAtual] ?? BOSS_SLOT;
  const bossNaVez = atualSlot === BOSS_SLOT;
  const visiveis = raid.passivas.filter((p) => !p.oculta);
  const ocultasCount = raid.passivas.length - visiveis.length;
  const vivosCount = raid.participantes.filter((p) => p.hp > 0).length;

  return (
    <section className={`raid-sec${aberto ? " aberto" : ""}`} aria-labelledby="raid-titulo">
      <div className="raid-shell">
        <button
          type="button"
          className="raid-barra"
          data-som="ui_clique"
          aria-expanded={aberto}
          aria-controls="raid-corpo"
          onClick={() => setAberto((v) => !v)}
        >
          <span className="raid-barra-esq">
            <span className="raid-hanko" aria-hidden="true">
              戦
            </span>
            <span className="raid-barra-titulos">
              <span className="raid-kicker">
                <span className="raid-dot" aria-hidden="true" />
                <span>
                  RAID ATIVA // {raid.boss.nome} · RODADA {raid.rodada}
                </span>
              </span>
              <span className="raid-title-row">
                <span id="raid-titulo" className="raid-nome">
                  <NarutoText>RAID</NarutoText>
                </span>
                <span className="raid-chev-box" aria-hidden="true">
                  ↓
                </span>
              </span>
            </span>
          </span>

          <span className="raid-barra-dir">
            <span className="raid-mini-hp" aria-label={`HP do Boss: ${bossPct}%`}>
              <span>BOSS</span>
              <span className="raid-mini-track">
                <i style={{ width: `${bossPct}%` }} />
              </span>
              <b className="num">{bossPct}%</b>
            </span>
            <span className="raid-count-pill num">
              {String(vivosCount).padStart(2, "0")}/{String(raid.participantes.length).padStart(2, "0")} NINJAS
            </span>
          </span>
        </button>

        {aberto ? (
          <>
            <div className="raid-nuvem-div" aria-hidden="true" />
            <div id="raid-corpo" className="raid-corpo">
              <div className="raid-topo-grid">
                <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
                  <div className={`raid-boss-card${bossNaVez ? " navez" : ""}`} aria-label="Boss da Raid">
                    <div className="raid-boss-av" aria-hidden="true">
                      {raid.boss.imagemUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={raid.boss.imagemUrl} alt={raid.boss.nome} loading="lazy" decoding="async" />
                      ) : (
                        <svg viewBox="0 0 64 64" width="66" height="66">
                          <circle cx="32" cy="26" r="16" fill="#3b1c10" />
                          <path d="M16 22h32" stroke="#e8561c" strokeWidth="5" />
                          <circle cx="26" cy="28" r="2.8" fill="#ff3b2b" />
                          <circle cx="38" cy="28" r="2.8" fill="#ff3b2b" />
                          <path d="M8 64c0-14 11-22 24-22s24 8 24 22z" fill="#3b1c10" />
                          <circle cx="48" cy="12" r="7" fill="#ffd27a" />
                        </svg>
                      )}
                    </div>
                    <div className="raid-boss-info">
                      <div className="raid-boss-sub">
                        <span>
                          {raid.boss.titulo || "Boss da Raid"} · {raid.missaoTitulo}
                        </span>
                        {bossNaVez ? <span className="stf-badge vermelho">Atacando agora</span> : null}
                      </div>
                      <h3 className="raid-boss-nome">
                        <NarutoText>{raid.boss.nome}</NarutoText>
                      </h3>
                      <div
                        className="raid-boss-hp"
                        role="meter"
                        aria-valuemin={0}
                        aria-valuemax={raid.boss.hpMax}
                        aria-valuenow={raid.boss.hp}
                        aria-label="HP do Boss"
                      >
                        <div className="raid-boss-hp-fill" style={{ width: `${bossPct}%` }} />
                        <span className="sw3-marca" style={{ left: "25%" }} aria-hidden="true" />
                        <span className="sw3-marca" style={{ left: "50%" }} aria-hidden="true" />
                        <span className="sw3-marca" style={{ left: "75%" }} aria-hidden="true" />
                        <div className="raid-boss-hp-num num">
                          {raid.boss.hp === 0
                            ? "DERROTADO!"
                            : `${formatarRyo(raid.boss.hp)} / ${formatarRyo(raid.boss.hpMax)} HP (${bossPct}%)`}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Rodinha de ataque somente leitura — players não podem girar */}
                  <RodaTurnos
                    bossNome={raid.boss.nome}
                    bossImagemUrl={raid.boss.imagemUrl}
                    bossHp={raid.boss.hp}
                    participantes={raid.participantes}
                    ordem={raid.ordem}
                    vez={raid.vezAtual}
                    rodada={raid.rodada}
                    posVisual={raid.posVisual}
                    pularCaidos={raid.pularCaidos}
                    somenteLeitura
                    meuJogadorId={meuId}
                  />
                </div>

                <div className="raid-passivas-box" aria-label="Passivas visíveis do Boss">
                  <div className="sw3-caixa-top">
                    <h4 className="stf-h3">
                      <NarutoText>Passivas do Boss</NarutoText>
                    </h4>
                    <span className="stf-selo neutro">
                      {visiveis.length} revelada{visiveis.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 460, overflowY: "auto" }}>
                    {visiveis.map((pv) => (
                      <div key={pv.id} className="raid-pv-item">
                        <span className="raid-pv-selo" aria-hidden="true">
                          印
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <b>{pv.nome}</b>
                          <p className="stf-meta" style={{ margin: "3px 0 0" }}>
                            {pv.descricao || "Sem descrição."}
                          </p>
                        </div>
                      </div>
                    ))}
                    {Array.from({ length: ocultasCount }).map((_, idx) => (
                      <div key={`oc-${idx}`} className="raid-pv-item oculta">
                        <span className="raid-pv-selo" aria-hidden="true">
                          封
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <b>Passiva oculta</b>
                          <p className="stf-meta" style={{ margin: "3px 0 0" }}>
                            Ainda não revelada…
                          </p>
                        </div>
                      </div>
                    ))}
                    {raid.passivas.length === 0 ? (
                      <p className="stf-meta">Nenhuma passiva registrada.</p>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="raid-players-wrap">
                <div className="raid-sec-head">
                  <div className="sec-h" style={{ flex: 1, marginBottom: 0 }}>
                    <h4 className="stf-h3" style={{ margin: 0 }}>
                      <NarutoText>Ninjas na RAID</NarutoText>
                    </h4>
                    <span className="brush" aria-hidden="true" />
                  </div>
                  <Link href={`/combate?c=${raid.id}`} className="stf-btn sec sm">
                    Tela completa do combate
                  </Link>
                </div>
                <div className="raid-fichas-grid">
                  {ordenados.map((p) => {
                    const st = statusVida(p.hp, p.hpMax);
                    const vez = atualSlot === p.jogadorId;
                    const ehEu = meuId === p.jogadorId;
                    return (
                      <article
                        key={p.jogadorId}
                        className={`raid-ficha${st === "inconsciente" ? " caido" : ""}${vez ? " navez" : ""}${ehEu ? " eu" : ""}`}
                      >
                        {vez ? <span className="raid-tag-vez">Na vez</span> : null}
                        <header className="stf-ficha-cab">
                          <span className="stf-avatar sm" aria-hidden="true">
                            {p.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.avatarUrl} alt="" loading="lazy" decoding="async" />
                            ) : (
                              p.nome.slice(0, 1).toUpperCase()
                            )}
                          </span>
                          <div className="stf-ficha-nome">
                            <b>{p.nome}</b>
                            <small>
                              {ehEu ? <span className="sw3-tag-voce">Você</span> : `${p.rank} · ${p.vila}`}
                            </small>
                          </div>
                          <span className={`stf-vida ${st}`}>{STATUS_VIDA_META[st].label}</span>
                        </header>
                        <div className="raid-stat">
                          <span className="rot">HP</span>
                          <div className="raid-bar">
                            <i style={{ width: `${pct(p.hp, p.hpMax)}%`, background: "var(--stf-hp, #d9342a)" }} />
                          </div>
                          <span className="v num">
                            {p.hp}/{p.hpMax}
                          </span>
                        </div>
                        <div className="raid-stat">
                          <span className="rot">Chakra</span>
                          <div className="raid-bar">
                            <i style={{ width: `${pct(p.chakra, p.chakraMax)}%`, background: "var(--stf-chakra, #1f6fd1)" }} />
                          </div>
                          <span className="v num">
                            {p.chakra}/{p.chakraMax}
                          </span>
                        </div>
                        <div className="raid-stat">
                          <span className="rot">Escudo</span>
                          <div className="raid-bar">
                            <i style={{ width: `${pct(p.escudo, p.escudoMax)}%`, background: "var(--stf-escudo, #d9a21b)" }} />
                          </div>
                          <span className="v num">
                            {p.escudo}/{p.escudoMax}
                          </span>
                        </div>
                        {p.efeitos && p.efeitos.length > 0 ? (
                          <div className="sw3-efeitos">
                            {p.efeitos.map((ef) => (
                              <span key={ef} className="sw3-efeito">
                                {ef}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
