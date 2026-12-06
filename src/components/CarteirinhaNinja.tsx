"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { FichaPorCargo } from "@/components/FichaPorCargo";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import {
  inferirSimboloVila,
  kanjiDaVila,
  SilhuetaNinjaSVG,
  tituloVila,
  VilaIcone,
  VILAS_INFO,
} from "@/components/VilaIcone";
import {
  carregarMembrosEquipeAction,
  salvarFichaNinjaAction,
  type MembroEquipeResumo,
} from "@/app/perfil/ficha-actions";
import { formatarRyo } from "@/lib/format";
import type { CartaoPlayer } from "@/lib/discord/roles/cartao";
import type { calcularProgressao } from "@/lib/discord/roles/progressao";
import type { UnlockedResourceStatus } from "@/lib/discord/types";
import type { JogadorPerfil } from "@/types";

export const KANJI_RANK: Record<string, string> = {
  Estudante: "学生",
  Genin: "下忍",
  "Chūnin": "中忍",
  "Jōnin": "上忍",
  "Jōnin especial": "特上",
  ANBU: "暗部",
  Sannin: "三忍",
  Kage: "影",
};

const RANKS_LISTA = Object.keys(KANJI_RANK);

const ELEMENTOS_LISTA = [
  { id: "fogo", kanji: "火", nome: "Fogo" },
  { id: "agua", kanji: "水", nome: "Água" },
  { id: "terra", kanji: "土", nome: "Terra" },
  { id: "vento", kanji: "風", nome: "Vento" },
  { id: "raio", kanji: "雷", nome: "Raio" },
] as const;

const MISSAO_RANKS: {
  rk: "S" | "A" | "B" | "C" | "D";
  label: string;
  bg: string;
  fg: string;
}[] = [
  { rk: "S", label: "S", bg: "#DB241C", fg: "#FFFFFF" },
  { rk: "A", label: "A", bg: "#F4641E", fg: "#2B1505" },
  { rk: "B", label: "B", bg: "#C98A12", fg: "#2B1505" },
  { rk: "C", label: "C", bg: "#4F6D63", fg: "#FFFFFF" },
  { rk: "D", label: "D", bg: "#0A64C3", fg: "#FFFFFF" },
];

const TEAM_CORES = ["#F26954", "#7FB6E8", "#A9D8B0", "#F7D44C", "#FDB9AB"];

const ESPECIALIDADES_DB = ["Taijutsu", "Kenjutsu", "Ninjutsu", "Genjutsu"] as const;

function RadarAtributosSVG({
  taijutsu,
  kenjutsu,
  ninjutsu,
  genjutsu,
}: {
  taijutsu: number;
  kenjutsu: number;
  ninjutsu: number;
  genjutsu: number;
}) {
  const cx = 130;
  const cy = 110;
  const R = 68;
  const vals = [taijutsu, kenjutsu, ninjutsu, genjutsu];
  const pt = (i: number, frac: number): [number, number] => {
    const ang = -Math.PI / 2 + (i * Math.PI) / 2;
    return [cx + Math.cos(ang) * R * frac, cy + Math.sin(ang) * R * frac];
  };
  const poly = (fracs: number[]) =>
    fracs
      .map((f, i) => {
        const [x, y] = pt(i, f);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const dataPts = vals.map((v) => Math.max(0, Math.min(5, v)) / 5);

  return (
    <svg
      className="radar-svg"
      viewBox="0 0 260 220"
      role="img"
      aria-label={`Atributos: Taijutsu ${taijutsu}, Kenjutsu ${kenjutsu}, Ninjutsu ${ninjutsu}, Genjutsu ${genjutsu} de 5`}
    >
      {[5, 4, 3, 2, 1].map((n, idx) => (
        <polygon
          key={n}
          points={poly([n / 5, n / 5, n / 5, n / 5])}
          fill={idx % 2 === 0 ? "#B9D8C9" : "#CFE6DA"}
          stroke="#4F6D63"
          strokeWidth={n === 5 ? 1.8 : 0.9}
        />
      ))}
      <line x1={cx} y1={cy - R} x2={cx} y2={cy + R} stroke="#4F6D63" strokeWidth="1" opacity="0.6" />
      <line x1={cx - R} y1={cy} x2={cx + R} y2={cy} stroke="#4F6D63" strokeWidth="1" opacity="0.6" />
      <polygon
        key={vals.join(",")}
        className="radar-data"
        points={poly(dataPts)}
        fill="rgba(244, 100, 30, 0.34)"
        stroke="#F4641E"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {dataPts.map((f, i) => {
        const [x, y] = pt(i, f);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="4"
            fill="#F4641E"
            stroke="#2B1505"
            strokeWidth="1.6"
          />
        );
      })}
      <text x={cx} y={cy - R - 10} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#2B1505">
        Taijutsu 体
      </text>
      <text x={cx + R + 8} y={cy + 4} textAnchor="start" fontSize="11.5" fontWeight="800" fill="#2B1505">
        Kenjutsu 剣
      </text>
      <text x={cx} y={cy + R + 18} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#2B1505">
        Ninjutsu 忍
      </text>
      <text x={cx - R - 8} y={cy + 4} textAnchor="end" fontSize="11.5" fontWeight="800" fill="#2B1505">
        Genjutsu 幻
      </text>
    </svg>
  );
}

export interface CarteirinhaNinjaProps {
  jogador: JogadorPerfil;
  cartao?: CartaoPlayer;
  progressaoPublica?: ReturnType<typeof calcularProgressao>;
  membrosEquipeIniciais?: MembroEquipeResumo[];
  podeEditar?: boolean;
}

/**
 * Carteirinha oficial Shinobi (.ncard-frame > .ncard-paper) portado 1:1 de loja-sw3.html.
 */
export function CarteirinhaNinja({
  jogador,
  cartao,
  progressaoPublica,
  membrosEquipeIniciais,
  podeEditar = false,
}: CarteirinhaNinjaProps) {
  const router = useRouter();
  const { mostrarToast } = useApp();
  const [membros, setMembros] = useState<MembroEquipeResumo[]>(
    membrosEquipeIniciais ?? [],
  );
  const [editAberto, setEditAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const mis = jogador.missoes ?? { S: 0, A: 0, B: 0, C: 0, D: 0 };
  const totalMis =
    jogador.missoesTotal ?? mis.S + mis.A + mis.B + mis.C + mis.D;
  const maxMis = Math.max(1, mis.S, mis.A, mis.B, mis.C, mis.D);
  const simbolo = jogador.simbolo ?? inferirSimboloVila(jogador.vila);
  const kanjiVila = jogador.vilaKanji || kanjiDaVila(jogador.vila, simbolo);
  const especialidades = jogador.especialidades ?? [];
  const elementos = jogador.elementos ?? [];
  const retrato = jogador.retratoUrl || jogador.avatarUrl || null;

  const [recursoAberto, setRecursoAberto] = useState<UnlockedResourceStatus | null>(null);
  const [atributoAberto, setAtributoAberto] = useState<string | null>(null);
  const progresso = cartao?.fonteConfirmada ? cartao.progresso : progressaoPublica;
  const atributos = progresso?.atributos ?? [];
  const valores = atributos.map(({ valor }) => valor);
  const eixos = valores.slice(0, 4);
  const patente = progresso
    ? progresso.patente ?? (progresso.patentes.join(" · ") || "Sem patente")
    : jogador.rank;
  const vilas = cartao?.identidade.vilas ?? [];
  const vilaFicha = vilas.length === 1 ? vilas[0].nome : vilas.length > 1 ? "Sem vila" : jogador.vila;
  const simboloFicha = vilas.length ? inferirSimboloVila(vilaFicha) : simbolo;
  const vitais = cartao?.vitais;
  const recursos = cartao?.recursos ?? [];
  const mostrarCargos = (cargos: Array<{ id: string; nome: string }>, classe = "esp-pill") =>
    cargos.map((cargo) => {
      const vinculos = recursos.filter((r) => r.matchedRoles.some((c) => c.discord_role_id === cargo.id));
      if (vinculos.length === 1) {
        return <button className={`${classe} ncard-resource`} type="button" key={cargo.id} onClick={() => setRecursoAberto(vinculos[0])}>{cargo.nome}</button>;
      }
      if (vinculos.length > 1) {
        return <details className="ncard-resource-list" key={cargo.id}>
          <summary>{cargo.nome}</summary>
          {vinculos.map((r) => <button type="button" className="esp-pill ncard-resource" key={r.resource_id}
            onClick={() => setRecursoAberto(r)}>{r.label}</button>)}
        </details>;
      }
      return <span className={classe} key={cargo.id}>{cargo.nome}</span>;
    });

  // Campos do editor Staff
  const [fRank, setFRank] = useState(jogador.rank || "Genin");
  const [fCla, setFCla] = useState(jogador.cla ?? "");
  const [fVila, setFVila] = useState(jogador.vila || "Folha");
  const [fKanji, setFKanji] = useState(kanjiVila);
  const [fEquipe, setFEquipe] = useState(jogador.equipe ?? "");
  const [fEsp, setFEsp] = useState<string>(especialidades[0] ?? "");
  const [fElems, setFElems] = useState<string[]>(elementos);
  const [fMS, setFMS] = useState(mis.S);
  const [fMA, setFMA] = useState(mis.A);
  const [fMB, setFMB] = useState(mis.B);
  const [fMC, setFMC] = useState(mis.C);
  const [fMD, setFMD] = useState(mis.D);
  const [fObs, setFObs] = useState(jogador.observacao ?? "");

  useEffect(() => {
    if (membrosEquipeIniciais || !jogador.equipe) return;
    let vivo = true;
    void carregarMembrosEquipeAction(jogador.equipe).then((r) => {
      if (vivo && r.ok) setMembros(r.data);
    });
    return () => {
      vivo = false;
    };
  }, [jogador.equipe, membrosEquipeIniciais]);

  const abrirEditor = () => {
    setFRank(jogador.rank || "Genin");
    setFCla(jogador.cla ?? "");
    setFVila(jogador.vila || "Folha");
    setFKanji(kanjiVila);
    setFEquipe(jogador.equipe ?? "");
    setFEsp(especialidades[0] ?? "");
    setFElems(elementos);
    setFMS(mis.S);
    setFMA(mis.A);
    setFMB(mis.B);
    setFMC(mis.C);
    setFMD(mis.D);
    setFObs(jogador.observacao ?? "");
    setEditAberto(true);
  };

  const toggleElem = (id: string) => {
    setFElems((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const salvarFicha = async (e: FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const r = await salvarFichaNinjaAction({
        jogadorId: jogador.id,
        vila: fVila.trim() || "Folha",
        kanjiVila: fKanji.trim() || null,
        cla: fCla.trim() || null,
        rank: fRank,
        especialidade: fEsp || null,
        elementos: fElems,
        equipe: fEquipe.trim() || null,
        observacao: fObs.trim() || null,
        missoesS: fMS,
        missoesA: fMA,
        missoesB: fMB,
        missoesC: fMC,
        missoesD: fMD,
      });
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return;
      }
      setEditAberto(false);
      mostrarToast("Ficha shinobi atualizada.");
      router.refresh();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <>
      <div className="ncard-frame">
        <article className="ncard-paper" aria-label={`Ficha shinobi de ${jogador.nome}`}>
          <div className="ncard-wm" aria-hidden="true">
            <VilaIcone simbolo={simboloFicha} vila={vilaFicha} renegado={jogador.renegado} />
          </div>

          <header className="ncard-head">
            <span className="ncard-seal" aria-hidden="true">
              <VilaIcone simbolo={simboloFicha} vila={vilaFicha} renegado={jogador.renegado} />
            </span>
            <div className="ncard-head-t">
              <span className="ncard-kicker">
                Ficha shinobi{jogador.renegado ? " · Renegado" : ""}
              </span>
              <h2>
                <NarutoText>{vilas.length > 1 ? "Vilas em conflito" : tituloVila(vilaFicha)}</NarutoText>
                {jogador.renegado ? (
                  <span className="ncard-ren-tag">Renegado</span>
                ) : null}
              </h2>
            </div>
            <span className="ncard-kanji" aria-hidden="true">
              {vilas.length === 1 ? kanjiDaVila(vilaFicha, simboloFicha) : vilas.length ? "忍" : kanjiVila}
            </span>
          </header>

          <div className="ncard-grid">
            <div className="ncard-fields">
              <div className="nf-row">
                <span className="nf-lbl">Rank</span>
                <div className="nf-box nf-rank">
                  <span className="nf-rank-k" aria-hidden="true">
                    {KANJI_RANK[patente] ?? "忍"}
                  </span>
                  <span className="nf-rank-n">{patente}</span>
                </div>
              </div>

              <div className="nf-row">
                <span className="nf-lbl">Clã</span>
                <div className="nf-box nf-pills">{cartao?.identidade.clas.length ? mostrarCargos(cartao.identidade.clas) : jogador.cla || "—"}</div>
              </div>

              {cartao ? [
                { nome: "Vila", cargos: vilas.length > 1 ? vilas : [] },
                { nome: "Raça", cargos: cartao.identidade.racas },
                { nome: "Afiliação", cargos: cartao.identidade.afiliacoes },
              ].filter(({ cargos }) => cargos.length).map(({ nome, cargos }) => (
                <div className="nf-row" key={nome}>
                  <span className="nf-lbl">{nome}</span>
                  <div className="nf-box nf-pills">{mostrarCargos(cargos)}</div>
                </div>
              )) : null}

              <div className="nf-row">
                <span className="nf-lbl">Especialidades</span>
                <div className="nf-box nf-pills">
                  {cartao?.fonteConfirmada
                    ? cartao.especialidades.length ? mostrarCargos(cartao.especialidades) : "—"
                    : especialidades.length ? especialidades.map((nome) => <span className="esp-pill" key={nome}>{nome}</span>) : "—"}
                </div>
              </div>

              <div className="nf-row">
                <span className="nf-lbl">Elementos</span>
                <div className="nf-box nf-pills">
                  {cartao?.fonteConfirmada
                    ? cartao.elementos.length ? mostrarCargos(cartao.elementos, "el-pill") : "—"
                    : elementos.length ? elementos.map((id) => {
                      const info = ELEMENTOS_LISTA.find((elemento) => elemento.id === id);
                      return <span key={id} className={`el-pill ${info?.id ?? ""}`}>{info ? `${info.kanji} ${info.nome}` : id}</span>;
                    }) : "—"}
                </div>
              </div>

              {vitais && (vitais.hpMax !== null || vitais.chakraMax !== null || vitais.conflito || vitais.combates.length > 0) ? (
                <div className="nf-row">
                  <span className="nf-lbl">HP e Chakra</span>
                  <div className="nf-box nf-pills">
                    {vitais.hpMax !== null ? <span className="esp-pill">{formatarRyo(vitais.hpMax)} HP máx.</span> : null}
                    {vitais.chakraMax !== null ? <span className="esp-pill">{formatarRyo(vitais.chakraMax)} Chakra máx.</span> : null}
                    {vitais.conflito && vitais.hpMax === null ? <span>Máximos aguardando resolução</span> : null}
                    {vitais.combates.length ? <details className="ncard-resource-list">
                      <summary>Valores atuais em combate</summary>
                      {vitais.combates.map((combate) => <p className="note-s" key={combate.id}>
                        {combate.nome}: HP {formatarRyo(combate.hp)} / {formatarRyo(combate.hpMax)} · Chakra {formatarRyo(combate.chakra)} / {formatarRyo(combate.chakraMax)}
                      </p>)}
                    </details> : null}
                  </div>
                </div>
              ) : null}
              {cartao?.conflitos.length ? <p className="note-s" role="status">
                Cargos sem prioridade configurada: {cartao.conflitos.join(", ")}.
              </p> : null}

              <div className="nf-row">
                <span className="nf-lbl">Missões</span>
                <div className="nf-box">
                  {formatarRyo(totalMis)}{" "}
                  {totalMis === 1 ? "concluída" : "concluídas"}
                </div>
              </div>

              {jogador.observacao ? (
                <div className="nf-row">
                  <span className="nf-lbl">Observação</span>
                  <div className="nf-box nf-obs">{jogador.observacao}</div>
                </div>
              ) : null}
            </div>

            <div className="ncard-portrait">
              <div className="np-frame">
                {retrato ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={retrato} alt={`Retrato de ${jogador.nome}`} />
                ) : (
                  <div className="np-empty">
                    <SilhuetaNinjaSVG />
                    <span className="np-init">
                      {jogador.nome.slice(0, 1).toUpperCase()}
                    </span>
                  </div>
                )}
              </div>
              <div className="np-meta">
                <b className="np-name">
                  <NarutoText>{jogador.nome}</NarutoText>
                </b>
                <small className="np-handle">{jogador.usuario} no Discord</small>
                <span className="np-plate">{patente}</span>
              </div>
            </div>

            <div className="ncard-radar ncard-box">
              <h3>
                <NarutoText>Atributos</NarutoText>
              </h3>
              {eixos.every((valor) => valor !== null) && eixos.length === 4 ? (
                <RadarAtributosSVG taijutsu={eixos[0]!} kenjutsu={eixos[1]!} ninjutsu={eixos[2]!} genjutsu={eixos[3]!} />
              ) : null}
              {atributos.length ? (
                <div className="radar-vals">
                  {atributos.map((atributo) => {
                    const aberto = atributoAberto === atributo.id;
                    const fichas = atributo.especializado ? recursos.filter((r) =>
                      r.resource_type === "ficha" && r.matchedRoles.some((c) => c.discord_role_id === atributo.roleId),
                    ) : [];
                    const explicacao = atributo.especializado
                      ? `Base por especialização: ${atributo.base}.${atributo.bonus && progresso?.limitBreak ? ` ${progresso.limitBreak.nome}: +${atributo.bonus}.` : ""}`
                      : atributo.valor === null
                        ? "A progressão natural precisa de uma regra de patente."
                        : `Progressão natural (${progresso?.patente ?? "sem patente"}): ${atributo.valor}. Sem cargo de especialização.`;
                    return (
                      <div className="ncard-attribute" key={atributo.id}>
                        <button className="radar-val" type="button" aria-expanded={aberto} title={explicacao}
                          onClick={() => setAtributoAberto(aberto ? null : atributo.id)}>
                          <small>{atributo.nome}</small>
                          <b>{atributo.valor === null ? "—" : `${atributo.valor}/5`}</b>
                          {atributo.valor !== null ? <meter min={0} max={5} value={atributo.valor} aria-label={atributo.nome} /> : null}
                        </button>
                        {aberto ? <div className="ncard-attribute-info">
                          <p className="note-s">{explicacao}</p>
                          {fichas.map((r) => <button type="button" key={r.resource_id} className="esp-pill ncard-resource"
                            onClick={() => setRecursoAberto(r)}>{r.label}</button>)}
                        </div> : null}
                      </div>
                    );
                  })}
                </div>
              ) : <p className="note-s">Atributos disponíveis após a sincronização dos cargos.</p>}
              {progresso?.limitBreak ? <p className="note-s">{progresso.limitBreak.nome}</p> : null}
              {progresso?.progressaoIndefinida ? <p className="note-s">
                Progressão natural pendente para {progresso.patentes.join(" · ")}.
              </p> : null}
            </div>

            <div className="ncard-missions ncard-box">
              <h3>
                <NarutoText>Missões por rank</NarutoText>
              </h3>
              <div className="m-wrap">
                <table className="m-tbl">
                  <tbody>
                    {MISSAO_RANKS.map((m) => (
                      <tr key={m.rk}>
                        <td>
                          <span
                            className="m-rk"
                            style={
                              {
                                "--mrk-bg": m.bg,
                                "--mrk-t": m.fg,
                              } as CSSProperties
                            }
                          >
                            Rank {m.label}
                          </span>
                        </td>
                        <td className="num">{formatarRyo(mis[m.rk])}</td>
                      </tr>
                    ))}
                    <tr className="m-tot">
                      <td>Total</td>
                      <td className="num">{formatarRyo(totalMis)}</td>
                    </tr>
                  </tbody>
                </table>

                <div className="m-bars" aria-hidden="true">
                  {MISSAO_RANKS.map((m) => {
                    const v = mis[m.rk];
                    const h = v === 0 ? 6 : Math.max(8, Math.round((v / maxMis) * 100));
                    return (
                      <div key={m.rk} className="m-bar-col">
                        <div
                          className="m-bar-fill"
                          style={
                            {
                              height: `${h}%`,
                              "--mrk-bg": m.bg,
                            } as CSSProperties
                          }
                        />
                        <span>{m.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="ncard-team ncard-box">
              <h3>
                <NarutoText>
                  {`Equipe: ${jogador.equipe || "Sem equipe"}`}
                </NarutoText>
              </h3>
              {jogador.equipe && membros.length > 0 ? (
                <div className="team-list">
                  {membros.map((m, idx) => {
                    const ehProprio = m.id === jogador.id;
                    const cor = TEAM_CORES[idx % TEAM_CORES.length];
                    const primeiro = m.nome.split(/\s+/)[0] || m.nome;
                    return (
                      <Link
                        key={m.id}
                        href={`/ninja/${encodeURIComponent(m.id)}`}
                        className={`team-m${ehProprio ? " self" : ""}`}
                        style={{ "--tc": cor } as CSSProperties}
                      >
                        <span className="team-av" aria-hidden="true">
                          {m.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={m.avatarUrl} alt="" />
                          ) : (
                            primeiro.slice(0, 1).toUpperCase()
                          )}
                        </span>
                        <span>{primeiro}</span>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="nf-vazio" style={{ margin: 0 }}>
                  {jogador.equipe
                    ? "Outros membros da equipe aparecem aqui conforme entram no site."
                    : "Nenhum esquadrão definido pela staff ainda."}
                </p>
              )}
            </div>
          </div>

          {cartao && (cartao.caracteristicas.length > 0 || recursos.length > 0 || cartao.girosKekkei.length > 0 || jogador.kekkei) ? (
            <details className="ncard-box ncard-resource-list">
              <summary><NarutoText>Características e recursos</NarutoText></summary>
              {cartao.caracteristicas.map(({ nome, cargos }) => (
                <div className="nf-row" key={nome}>
                  <span className="nf-lbl">{nome}</span>
                  <div className="nf-box nf-pills">{mostrarCargos(cargos)}</div>
                </div>
              ))}
              {jogador.kekkei ? <p className="note-s">Kekkei Genkai na ficha: {jogador.kekkei}</p> : null}
              {cartao.girosKekkei.length ? <p className="note-s">Resultados de giros de Kekkei Genkai: {cartao.girosKekkei.join(" · ")}</p> : null}
              {recursos.length ? <details className="ncard-resource-list">
                <summary>Recursos desbloqueados ({recursos.length})</summary>
                <div className="nf-pills">
                  {recursos.map((r) => <button type="button" className="esp-pill ncard-resource" key={r.resource_id}
                    onClick={() => setRecursoAberto(r)}>{r.label}</button>)}
                </div>
              </details> : null}
            </details>
          ) : null}

          <footer className="ncard-foot">
            <span>Ficha do RP · atributos calculados pelos cargos do Discord.</span>
            {podeEditar ? (
              <button type="button" className="btn sec sm" onClick={abrirEditor}>
                <SwIcon name="i-edit" />
                <NarutoText>Editar ficha</NarutoText>
              </button>
            ) : null}
          </footer>
        </article>
      </div>

      {recursoAberto ? <FichaPorCargo key={recursoAberto.resource_id} recurso={recursoAberto} onFechar={() => setRecursoAberto(null)} /> : null}

      {podeEditar ? (
        <BottomSheet
          aberto={editAberto}
          tituloId="h-edit-ficha"
          onFechar={() => setEditAberto(false)}
        >
          <h2 id="h-edit-ficha" style={{ fontSize: "1.4rem", marginBottom: 12 }}>
            <NarutoText>{`Editar ficha de ${jogador.nome}`}</NarutoText>
          </h2>
          <form className="tform" onSubmit={(e) => void salvarFicha(e)}>
            <div className="row2">
              <label>
                Rank
                <select value={fRank} onChange={(e) => setFRank(e.target.value)}>
                  {RANKS_LISTA.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Clã
                <input
                  value={fCla}
                  maxLength={30}
                  onChange={(e) => setFCla(e.target.value)}
                />
              </label>
            </div>

            <div className="row2">
              <label>
                Vila
                <input
                  value={fVila}
                  maxLength={30}
                  required
                  onChange={(e) => setFVila(e.target.value)}
                />
              </label>
              <label>
                Kanji da vila
                <input
                  value={fKanji}
                  maxLength={4}
                  onChange={(e) => setFKanji(e.target.value)}
                />
              </label>
            </div>

            <fieldset>
              <legend>Atalho de símbolo da vila</legend>
              <div className="vila-simb-grid">
                {VILAS_INFO.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="vila-simb-btn"
                    aria-pressed={inferirSimboloVila(fVila) === v.id}
                    onClick={() => {
                      setFVila(v.nome);
                      setFKanji(v.kanji);
                    }}
                  >
                    <VilaIcone simbolo={v.id} />
                    <span>{v.nome}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="row2">
              <label>
                Equipe
                <input
                  value={fEquipe}
                  maxLength={40}
                  onChange={(e) => setFEquipe(e.target.value)}
                />
              </label>
              <label>
                Especialidade
                <select value={fEsp} onChange={(e) => setFEsp(e.target.value)}>
                  <option value="">Nenhuma</option>
                  {ESPECIALIDADES_DB.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <fieldset>
              <legend>Elementos</legend>
              <div className="presets">
                {ELEMENTOS_LISTA.map((el) => (
                  <button
                    key={el.id}
                    type="button"
                    className={`el-toggle-btn ${el.id}`}
                    aria-pressed={fElems.includes(el.id)}
                    onClick={() => toggleElem(el.id)}
                  >
                    {el.kanji} {el.nome}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend>Missões concluídas</legend>
              <div className="mis-grid">
                {(
                  [
                    ["S", fMS, setFMS],
                    ["A", fMA, setFMA],
                    ["B", fMB, setFMB],
                    ["C", fMC, setFMC],
                    ["D", fMD, setFMD],
                  ] as const
                ).map(([rk, val, setVal]) => (
                  <label key={rk}>
                    Rank {rk}
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={val}
                      onChange={(e) => setVal(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                ))}
              </div>
            </fieldset>

            <label>
              Observação
              <input
                value={fObs}
                maxLength={120}
                onChange={(e) => setFObs(e.target.value)}
              />
            </label>

            <div className="acts" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn sec"
                onClick={() => setEditAberto(false)}
              >
                <NarutoText>Cancelar</NarutoText>
              </button>
              <button type="submit" className="btn" disabled={salvando}>
                <NarutoText>{salvando ? "Salvando..." : "Salvar ficha"}</NarutoText>
              </button>
            </div>
          </form>
        </BottomSheet>
      ) : null}
    </>
  );
}
