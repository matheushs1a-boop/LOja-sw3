"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { BOSS_SLOT, RodaTurnos } from "@/components/RodaTurnos";
import { carregarCombateJogador } from "@/app/combate/actions";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { CHAVE_COMBATE_LOCAL, descreverAcao, pct, STATUS_VIDA_META, statusVida } from "@/lib/combate";
import { formatarRyo } from "@/lib/format";
import { combateMockInicial } from "@/lib/mock-staff";
import type { CombateDetalhe, CombateVisaoJogador } from "@/types";

function converterDetalheParaJogador(c: CombateDetalhe): CombateVisaoJogador {
  return {
    id: c.id,
    missaoId: c.missaoId,
    missaoTitulo: c.missaoTitulo,
    status: c.status,
    rodada: c.rodada ?? 1,
    vezAtual: c.vezAtual ?? 0,
    posVisual: c.posVisual ?? 0,
    ordem: c.ordem && c.ordem.length > 0 ? c.ordem : [...c.lista.map((p) => p.jogadorId), BOSS_SLOT],
    pularCaidos: c.pularCaidos !== false,
    boss: {
      nome: c.bossNome,
      titulo: c.bossTitulo ?? "Boss",
      imagemUrl: c.bossImagemUrl,
      hp: c.bossHp,
      hpMax: c.bossHpMax,
    },
    // Em modo local, filtramos para simular exatamente o contrato do banco:
    // passivas ocultas nunca carregam nome nem descrição.
    passivas: (c.passivas ?? []).map((pv) => ({
      id: pv.id,
      nome: pv.oculta ? null : pv.nome,
      descricao: pv.oculta ? null : pv.descricao,
      oculta: pv.oculta,
      ordem: pv.ordem,
    })),
    participantes: c.lista,
    eventos: c.eventos
      .filter((e) => e.publico !== false)
      .slice(0, 35)
      .map((e) => ({
        id: e.id,
        acao: e.acao,
        texto: e.texto ?? `${descreverAcao(e.acao, e.recurso, e.delta)} · ${e.alvo}`,
        tipoIcone: e.tipoIcone ?? (e.acao === "dano" ? "dano" : e.acao === "cura" ? "cura" : "turno"),
        recurso: e.recurso,
        delta: e.delta,
        alvo: e.alvo,
        criadoEm: e.criadoEm,
      })),
  };
}

function lerPreviewLocal(jogadoresFallback: ReturnType<typeof useApp>["jogadores"]): CombateVisaoJogador | null {
  try {
    const bruto = localStorage.getItem(CHAVE_COMBATE_LOCAL);
    if (bruto) {
      const parsed = JSON.parse(bruto) as CombateDetalhe | null;
      if (parsed && parsed.status !== "encerrado") return converterDetalheParaJogador(parsed);
      return null;
    }
  } catch {
    // ignora
  }
  return converterDetalheParaJogador(combateMockInicial(jogadoresFallback));
}

export default function CombateJogadorPage() {
  const { modoSupabase, autenticado, usuarioAtual, jogadores, mostrarToast } = useApp();
  const params = useSearchParams();
  const combateParam = params.get("c");

  const [combate, setCombate] = useState<CombateVisaoJogador | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [simularComo, setSimularComo] = useState<string>("");

  const [bossPerdaPct, setBossPerdaPct] = useState(0);
  const [novasReveladas, setNovasReveladas] = useState<Set<number>>(new Set());
  const ultimoRef = useRef<{ vezKey: string | null; reveladas: Set<number>; bossHp: number | null }>({
    vezKey: null,
    reveladas: new Set(),
    bossHp: null,
  });
  const perdaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const meuId = modoSupabase ? (usuarioAtual?.id ?? null) : (simularComo || usuarioAtual?.id || null);

  const aplicarEstado = useCallback(
    (proximo: CombateVisaoJogador | null) => {
      setCombate(proximo);
      if (!proximo) {
        ultimoRef.current = { vezKey: null, reveladas: new Set(), bossHp: null };
        return;
      }
      const visiveis = proximo.passivas.filter((p) => !p.oculta);
      const prev = ultimoRef.current;

      if (prev.bossHp !== null && proximo.boss.hp < prev.bossHp) {
        const diff = pct(prev.bossHp, proximo.boss.hpMax) - pct(proximo.boss.hp, proximo.boss.hpMax);
        setBossPerdaPct(Math.max(0, diff));
        if (perdaTimerRef.current) clearTimeout(perdaTimerRef.current);
        perdaTimerRef.current = setTimeout(() => setBossPerdaPct(0), 420);
      }

      if (prev.vezKey !== null) {
        const recem = visiveis.filter((p) => !prev.reveladas.has(p.id));
        if (recem.length > 0) {
          setNovasReveladas(new Set(recem.map((r) => r.id)));
          recem.forEach((p) => {
            if (p.nome) mostrarToast(`Passiva revelada: ${p.nome}`);
          });
        }
        const novaChaveVez = `${proximo.vezAtual}|${proximo.rodada}`;
        const atualSlot = proximo.ordem[proximo.vezAtual];
        if (novaChaveVez !== prev.vezKey && meuId && atualSlot === meuId) {
          mostrarToast("Sua vez de atacar!");
        }
      }

      ultimoRef.current = {
        vezKey: `${proximo.vezAtual}|${proximo.rodada}`,
        reveladas: new Set(visiveis.map((p) => p.id)),
        bossHp: proximo.boss.hp,
      };
    },
    [meuId, mostrarToast],
  );

  const carregar = useCallback(async () => {
    if (!modoSupabase) {
      aplicarEstado(lerPreviewLocal(jogadores));
      setCarregando(false);
      return;
    }
    if (!autenticado) {
      setCombate(null);
      setCarregando(false);
      return;
    }
    const r = await carregarCombateJogador(combateParam);
    if (r.ok) {
      setErro(null);
      aplicarEstado(r.data);
    } else {
      setErro(r.mensagem);
    }
    setCarregando(false);
  }, [aplicarEstado, autenticado, combateParam, jogadores, modoSupabase]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Atualização ao vivo:
  // - Com Supabase: escuta `combate_sinais` (zero dados sensíveis trafegam pelo Realtime)
  //   e recarrega a RPC filtrada `combate_visao_jogador`.
  // - Sem Supabase: escuta `storage` do painel Staff aberto em outra aba.
  useEffect(() => {
    if (!modoSupabase) {
      const onStorage = (e: StorageEvent) => {
        if (e.key === CHAVE_COMBATE_LOCAL) aplicarEstado(lerPreviewLocal(jogadores));
      };
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    }
    if (!combate?.id) return;
    let canal: ReturnType<ReturnType<typeof createBrowserSupabase>["channel"]> | null = null;
    let supa: ReturnType<typeof createBrowserSupabase> | null = null;
    try {
      supa = createBrowserSupabase();
      canal = supa
        .channel(`sw3-combate-jogador-${combate.id}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "combate_sinais", filter: `combate_id=eq.${combate.id}` },
          () => {
            void carregarCombateJogador(combate.id).then((r) => {
              if (r.ok) aplicarEstado(r.data);
            });
          },
        )
        .subscribe();
    } catch {
      // Realtime opcional
    }
    return () => {
      if (supa && canal) void supa.removeChannel(canal);
    };
  }, [aplicarEstado, combate?.id, jogadores, modoSupabase]);

  const participantesOrdenados = useMemo(() => {
    if (!combate) return [];
    return [...combate.participantes].sort((a, b) => Number(b.jogadorId === meuId) - Number(a.jogadorId === meuId));
  }, [combate, meuId]);

  const atualSlot = combate ? combate.ordem[combate.vezAtual] : null;
  const bossNaVez = atualSlot === BOSS_SLOT;
  const ehMinhaVez = Boolean(combate && meuId && atualSlot === meuId);
  const visiveis = combate ? combate.passivas.filter((p) => !p.oculta) : [];
  const ocultasCount = combate ? combate.passivas.length - visiveis.length : 0;
  const bossPct = combate ? pct(combate.boss.hp, combate.boss.hpMax) : 0;

  return (
    <section className="sw3-combate-jog" aria-labelledby="h-combate-jog">
      <header className="sw3-cj-cab">
        <div>
          <h1 id="h-combate-jog" className="stf-h1">
            <NarutoText>Combate</NarutoText>
          </h1>
          <p className="stf-sub">
            {combate ? (
              <>
                <span className="sw3-aovivo-pill">Ao vivo</span> · {combate.missaoTitulo}
              </>
            ) : (
              "Shinobi World 3 · Visão somente leitura"
            )}
          </p>
        </div>

        <div className="stf-acoes">
          {!modoSupabase && combate ? (
            <label className="sw3-quem-sou">
              <span>Você é</span>
              <select
                className="stf-select-sm"
                value={simularComo}
                onChange={(e) => setSimularComo(e.target.value)}
                aria-label="Simular visualização como ninja"
              >
                <option value="">Espectador</option>
                {combate.participantes.map((p) => (
                  <option key={p.jogadorId} value={p.jogadorId}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <Link href="/missoes" className="stf-btn sec sm">
            Voltar às missões
          </Link>
        </div>
      </header>

      {ehMinhaVez ? (
        <div className="sw3-sua-vez" role="status">
          <b>Sua vez!</b> Faça seu ataque no canal de RP.
        </div>
      ) : null}

      {modoSupabase && !autenticado ? (
        <div className="panel" style={{ maxWidth: 540 }}>
          <h2>
            <NarutoText>Entre com o Discord</NarutoText>
          </h2>
          <p className="note-s" style={{ margin: "8px 0 14px" }}>
            Faça login para acompanhar ao vivo os combates em que seu ninja está participando.
          </p>
          <a href="/auth/login?next=/combate" className="btn">
            <NarutoText>Entrar com Discord</NarutoText>
          </a>
        </div>
      ) : carregando ? (
        <p className="stf-meta">Carregando combate…</p>
      ) : erro ? (
        <p className="field-err" role="alert">
          {erro}
        </p>
      ) : !combate ? (
        <div className="sw3-espera">
          <h2 className="stf-h2">
            <NarutoText>Nenhuma luta em andamento</NarutoText>
          </h2>
          <p className="stf-meta">
            Quando a staff abrir um combate numa missão em que você participa, ele aparece aqui automaticamente.
          </p>
          <Link href="/missoes" className="stf-btn sm" style={{ marginTop: 12 }}>
            Ver missões
          </Link>
        </div>
      ) : (
        <div className="sw3-cj-grade">
          <div className="sw3-cj-col">
            <section className={`stf-boss${bossNaVez ? " navez" : ""}`} aria-label="Boss">
              <div className="stf-boss-img" aria-hidden="true">
                {combate.boss.imagemUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={combate.boss.imagemUrl} alt={combate.boss.nome} />
                ) : (
                  <svg viewBox="0 0 64 64" width="60" height="60">
                    <circle cx="32" cy="26" r="16" fill="#3b1c10" />
                    <path d="M16 22h32" stroke="#e8561c" strokeWidth="5" />
                    <circle cx="26" cy="28" r="2.6" fill="#ff3b2b" />
                    <circle cx="38" cy="28" r="2.6" fill="#ff3b2b" />
                    <path d="M8 64c0-14 11-22 24-22s24 8 24 22z" fill="#3b1c10" />
                    <circle cx="48" cy="12" r="7" fill="#ffd27a" />
                  </svg>
                )}
              </div>
              <div className="stf-boss-info">
                <div className="stf-boss-sub">
                  <span>{combate.boss.titulo || "Boss"}</span>
                </div>
                <h2 className="stf-boss-nome">
                  {combate.boss.nome}
                  {bossNaVez ? <span className="stf-tag-vez inline">Atacando</span> : null}
                </h2>
                <div
                  className="stf-boss-barra"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={combate.boss.hpMax}
                  aria-valuenow={combate.boss.hp}
                  aria-label="HP do Boss"
                >
                  <div className="stf-boss-fill" style={{ width: `${bossPct}%` }} />
                  <div
                    className="stf-boss-perda"
                    style={{ left: `${bossPct}%`, width: `${bossPerdaPct}%` }}
                  />
                  <span className="sw3-marca" style={{ left: "25%" }} aria-hidden="true" />
                  <span className="sw3-marca" style={{ left: "50%" }} aria-hidden="true" />
                  <span className="sw3-marca" style={{ left: "75%" }} aria-hidden="true" />
                  <div className="stf-boss-num num">
                    {combate.boss.hp === 0
                      ? "Derrotado!"
                      : `${formatarRyo(combate.boss.hp)} / ${formatarRyo(combate.boss.hpMax)}`}
                  </div>
                </div>
              </div>
            </section>

            <RodaTurnos
              bossNome={combate.boss.nome}
              bossImagemUrl={combate.boss.imagemUrl}
              bossHp={combate.boss.hp}
              participantes={combate.participantes}
              ordem={combate.ordem}
              vez={combate.vezAtual}
              rodada={combate.rodada}
              posVisual={combate.posVisual}
              pularCaidos={combate.pularCaidos}
              somenteLeitura
              meuJogadorId={meuId}
            />

            <section aria-labelledby="h-ninjas-luta">
              <h2 id="h-ninjas-luta" className="stf-h2" style={{ marginBottom: 10 }}>
                <NarutoText>Ninjas na luta</NarutoText>
              </h2>
              <div className="stf-fichas">
                {participantesOrdenados.map((p) => {
                  const st = statusVida(p.hp, p.hpMax);
                  const vez = atualSlot === p.jogadorId;
                  const ehEu = meuId === p.jogadorId;
                  return (
                    <article
                      key={p.jogadorId}
                      className={`stf-ficha${st === "inconsciente" ? " caido" : ""}${vez ? " navez" : ""}${ehEu ? " eu" : ""}`}
                    >
                      {vez ? <span className="stf-tag-vez">Na vez</span> : null}
                      <header className="stf-ficha-cab">
                        <span className="stf-avatar sm" aria-hidden="true">
                          {p.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.avatarUrl} alt="" />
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

                      <div className="sw3-stat-row">
                        <span>HP</span>
                        <div className="sw3-mini">
                          <i style={{ width: `${pct(p.hp, p.hpMax)}%`, background: "var(--hp, #d9342a)" }} />
                        </div>
                        <b className="num">
                          {p.hp}/{p.hpMax}
                        </b>
                      </div>
                      <div className="sw3-stat-row">
                        <span>Chakra</span>
                        <div className="sw3-mini">
                          <i style={{ width: `${pct(p.chakra, p.chakraMax)}%`, background: "var(--chakra, #1f6fd1)" }} />
                        </div>
                        <b className="num">
                          {p.chakra}/{p.chakraMax}
                        </b>
                      </div>
                      <div className="sw3-stat-row">
                        <span>Escudo</span>
                        <div className="sw3-mini">
                          <i style={{ width: `${pct(p.escudo, p.escudoMax)}%`, background: "var(--escudo, #d9a21b)" }} />
                        </div>
                        <b className="num">
                          {p.escudo}/{p.escudoMax}
                        </b>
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
            </section>
          </div>

          <aside className="sw3-cj-col">
            <section className="sw3-caixa" aria-label="Passivas do Boss">
              <div className="sw3-caixa-top">
                <h3 className="stf-h3">Passivas do Boss</h3>
                <span className="stf-selo neutro">
                  {visiveis.length} conhecida{visiveis.length !== 1 ? "s" : ""}
                </span>
              </div>
              <ul className="sw3-passivas-lista">
                {visiveis.map((pv) => (
                  <li key={pv.id} className={`sw3-passiva${novasReveladas.has(pv.id) ? " nova" : ""}`}>
                    <b>{pv.nome}</b>
                    <p>{pv.descricao || "Sem descrição."}</p>
                  </li>
                ))}
                {Array.from({ length: ocultasCount }).map((_, idx) => (
                  <li key={`oculta-${idx}`} className="sw3-passiva oculta">
                    <b>Passiva oculta</b>
                    <p>Ainda não revelada…</p>
                  </li>
                ))}
                {combate.passivas.length === 0 ? (
                  <li className="stf-meta">Este Boss não tem passivas.</li>
                ) : null}
              </ul>
            </section>

            <section className="sw3-caixa" aria-label="Acontecimentos">
              <div className="sw3-caixa-top">
                <h3 className="stf-h3">Acontecimentos</h3>
              </div>
              <ul className="sw3-feed">
                {combate.eventos.length === 0 ? (
                  <li className="stf-meta">Nada ainda.</li>
                ) : (
                  combate.eventos.map((e) => (
                    <li key={e.id}>
                      <span className={`sw3-ic${e.tipoIcone ? ` ic-${e.tipoIcone}` : ""}`} aria-hidden="true" />
                      <div>
                        <div>{e.texto || `${descreverAcao(e.acao, e.recurso, e.delta)} · ${e.alvo}`}</div>
                        <small className="stf-meta">{e.criadoEm}</small>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </section>
          </aside>
        </div>
      )}
    </section>
  );
}
