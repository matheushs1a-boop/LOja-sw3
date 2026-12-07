"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { memo, useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { BarraNivel } from "@/components/BarraNivel";

const FichaPorCargo = dynamic(
  () => import("@/components/FichaPorCargo").then((m) => m.FichaPorCargo),
  { ssr: false },
);
const EditorCapacidadesLoja = dynamic(
  () => import("@/components/staff/EditorCapacidadesLoja").then((m) => m.EditorCapacidadesLoja),
  { ssr: false },
);
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import {
  inferirSimboloVila,
  kanjiDaVila,
  SilhuetaNinjaSVG,
  simboloVilaConhecido,
  tituloVila,
  VilaIcone,
  VILAS_INFO,
} from "@/components/VilaIcone";
import {
  carregarEditorFichaAction,
  carregarMembrosEquipeAction,
  salvarFichaNinjaAction,
  type MembroEquipeResumo,
} from "@/app/perfil/ficha-actions";
import { formatarRyo } from "@/lib/format";
import { kanjiPatente, seloLimitBreak } from "@/lib/discord/roles/nomes";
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

// Ordem dos 7 eixos no gráfico (os valores vêm prontos do backend).
const EIXOS_RADAR = [
  { id: "taijutsu", kanji: "体" },
  { id: "ninjutsu", kanji: "忍" },
  { id: "genjutsu", kanji: "幻" },
  { id: "kenjutsu", kanji: "剣" },
  { id: "kinjutsu", kanji: "禁" },
  { id: "jutsu-medico", kanji: "医" },
  { id: "marionetes", kanji: "傀" },
] as const;

interface EixoRadar {
  id: string;
  nome: string;
  kanji: string;
  valor: number;
  especializado: boolean;
}

const RadarAtributosSVG = memo(function RadarAtributosSVG({ eixos }: { eixos: EixoRadar[] }) {
  const cx = 170;
  const cy = 118;
  const R = 74;
  const n = eixos.length;
  const pt = (i: number, raio: number): [number, number] => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(ang) * raio, cy + Math.sin(ang) * raio];
  };
  const poly = (frac: (i: number) => number) =>
    eixos.map((_, i) => pt(i, R * frac(i)).map((v) => v.toFixed(1)).join(",")).join(" ");
  const dados = eixos.map((e) => Math.max(0, Math.min(5, e.valor)) / 5);

  return (
    <svg
      className="radar-svg radar-7"
      viewBox="0 0 340 236"
      role="img"
      aria-label={`Atributos: ${eixos.map((e) => `${e.nome} ${e.valor}`).join(", ")} de 5`}
    >
      {[5, 4, 3, 2, 1].map((nivel, idx) => (
        <polygon
          key={nivel}
          points={poly(() => nivel / 5)}
          fill={idx % 2 === 0 ? "#B9D8C9" : "#CFE6DA"}
          stroke="#4F6D63"
          strokeWidth={nivel === 5 ? 1.8 : 0.9}
        />
      ))}
      {eixos.map((e, i) => {
        const [x, y] = pt(i, R);
        return <line key={e.id} x1={cx} y1={cy} x2={x} y2={y} stroke="#4F6D63" strokeWidth="1" opacity="0.55" />;
      })}
      <polygon
        key={eixos.map((e) => e.valor).join(",")}
        className="radar-data"
        points={poly((i) => dados[i])}
        fill="rgba(244, 100, 30, 0.34)"
        stroke="#F4641E"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {eixos.map((e, i) => {
        const [x, y] = pt(i, R * dados[i]);
        return (
          <circle
            key={e.id}
            cx={x}
            cy={y}
            r={e.especializado ? 5 : 3.6}
            fill={e.especializado ? "#DB241C" : "#F4641E"}
            stroke="#2B1505"
            strokeWidth="1.6"
          />
        );
      })}
      {eixos.map((e, i) => {
        const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        const [x, y] = pt(i, R + 12);
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        return (
          <text
            key={e.id}
            x={x}
            y={y + (sin > 0.3 ? 10 : sin < -0.3 ? -2 : 4)}
            textAnchor={cos > 0.3 ? "start" : cos < -0.3 ? "end" : "middle"}
            fontSize="10.5"
            fontWeight={e.especializado ? 900 : 700}
            fill={e.especializado ? "#B3261E" : "#2B1505"}
          >
            {`${e.nome} ${e.kanji}`}
          </text>
        );
      })}
    </svg>
  );
});

const CLASSE_ELEMENTO: Array<[RegExp, string]> = [
  [/fogo|katon/, "fogo"],
  [/agua|suiton/, "agua"],
  [/terra|doton/, "terra"],
  [/vento|futon/, "vento"],
  [/raio|raiton/, "raio"],
  [/yin\b/, "yin"],
  [/yang\b/, "yang"],
];

function classeElemento(nome: string): string {
  const n = nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return CLASSE_ELEMENTO.find(([re]) => re.test(n))?.[1] ?? "";
}

function BarraVital({ rotulo, atual, max, tipo }: { rotulo: string; atual: number; max: number; tipo: "hp" | "ck" }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (atual / max) * 100)) : 0;
  return (
    <div className={`nv-bar nv-${tipo}`}>
      <div className="nv-top">
        <span>{rotulo}</span>
        <b>{`${formatarRyo(atual)} / ${formatarRyo(max)}`}</b>
      </div>
      <div className="nv-track" role="meter" aria-label={rotulo} aria-valuemin={0} aria-valuemax={max} aria-valuenow={atual}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function CapacidadesEditorFicha({ cartao, escudoBase, kekkei }: {
  cartao: CartaoPlayer;
  escudoBase: number | null;
  kekkei?: string | null;
}) {
  const { progresso, identidade, vitais } = cartao;
  const { atual } = vitais;
  const kekkeiNomes = [...new Set([kekkei, ...cartao.girosKekkei, ...cartao.kekkeiLocais].filter((nome): nome is string => Boolean(nome)))]
    .filter((nome) => !cartao.kekkeiOcultos.includes(nome));
  const grupos = [
    { nome: "Clãs", cargos: identidade.clas },
    { nome: "Vilas", cargos: identidade.vilas },
    { nome: "Raças", cargos: identidade.racas },
    { nome: "Afiliações", cargos: identidade.afiliacoes },
    { nome: "Especialidades", cargos: cartao.especialidades },
    { nome: "Elementos", cargos: cartao.elementos },
    ...cartao.especiais,
    { nome: "Conquistas", cargos: cartao.conquistas },
    { nome: "Benefícios", cargos: cartao.beneficios },
  ].filter(({ cargos }) => cargos.length);
  const valorVital = (valor: number | null | undefined, maximo: number | null) =>
    maximo == null ? "—" : valor == null ? formatarRyo(maximo) : `${formatarRyo(valor)} / ${formatarRyo(maximo)}`;

  return (
    <section className="ficha-editor-capacidades" aria-labelledby="h-capacidades-ficha">
      <h3 id="h-capacidades-ficha"><NarutoText>Capacidades do jogador</NarutoText></h3>
      <p className="note-s">{cartao.fonteConfirmada
        ? "Cargos sincronizados com o Discord e ajustes individuais da loja."
        : "Este jogador ainda não tem uma sincronização de cargos confirmada."}</p>
      <dl>
        <div><dt>Patente</dt><dd>{progresso.patente ?? (progresso.patentes.join(" · ") || "—")}</dd></div>
        <div><dt>Limit Break</dt><dd>{cartao.limitBreak?.nome ?? "—"}</dd></div>
        {grupos.map(({ nome, cargos }) => (
          <div key={nome}><dt>{nome}</dt><dd>{cargos.map((cargo) => cargo.nome).join(" · ")}</dd></div>
        ))}
        {kekkeiNomes.length ? <div><dt>Kekkei da ficha e dos giros</dt><dd>{kekkeiNomes.join(" · ")}</dd></div> : null}
        {cartao.titulosLocais.length ? <div><dt>Títulos da loja</dt><dd>{cartao.titulosLocais.join(" · ")}</dd></div> : null}
        <div><dt>HP</dt><dd>{valorVital(atual?.hp, atual?.hpMax ?? vitais.hpMax)}</dd></div>
        <div><dt>Chakra</dt><dd>{valorVital(atual?.chakra, atual?.chakraMax ?? vitais.chakraMax)}</dd></div>
        <div><dt>Escudo</dt><dd>{valorVital(atual?.escudo, atual?.escudoMax ?? escudoBase)}</dd></div>
        {atual ? <div><dt>Combate</dt><dd>{atual.combate}</dd></div> : null}
      </dl>
      {cartao.fonteConfirmada ? (
        <details>
          <summary>Atributos e fichas liberadas</summary>
          <dl>
            {progresso.atributos.map(({ id, nome, valor }) => (
              <div key={id}><dt>{nome}</dt><dd>{valor == null ? "—" : `${valor}/5`}</dd></div>
            ))}
            <div><dt>Fichas liberadas</dt><dd>{cartao.recursos.map((recurso) => recurso.label).join(" · ") || "Nenhuma"}</dd></div>
          </dl>
        </details>
      ) : null}
    </section>
  );
}

export interface CarteirinhaNinjaProps {
  jogador: JogadorPerfil;
  cartao?: CartaoPlayer;
  progressaoPublica?: ReturnType<typeof calcularProgressao>;
  membrosEquipeIniciais?: MembroEquipeResumo[];
  podeEditar?: boolean;
  onSincronizar?: () => void;
  onEditarAvatar?: () => void;
  onFichaSalva?: () => void;
  onCartaoAtualizado?: (cartao: CartaoPlayer) => void;
  sincronizando?: boolean;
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
  onSincronizar,
  onEditarAvatar,
  onFichaSalva,
  onCartaoAtualizado,
  sincronizando = false,
}: CarteirinhaNinjaProps) {
  const router = useRouter();
  const { mostrarToast, isAdminPainel } = useApp();
  const [membros, setMembros] = useState<MembroEquipeResumo[]>(
    membrosEquipeIniciais ?? [],
  );
  const [editAberto, setEditAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [editor, setEditor] = useState<Extract<Awaited<ReturnType<typeof carregarEditorFichaAction>>, { ok: true }> | { ok: false; mensagem: string } | null>(null);

  const mis = jogador.missoes ?? { S: 0, A: 0, B: 0, C: 0, D: 0 };
  const totalMis =
    jogador.missoesTotal ?? mis.S + mis.A + mis.B + mis.C + mis.D;
  const maxMis = Math.max(1, mis.S, mis.A, mis.B, mis.C, mis.D);
  const simbolo = jogador.simbolo ?? inferirSimboloVila(jogador.vila);
  const kanjiVila = jogador.vilaKanji || kanjiDaVila(jogador.vila, simbolo);
  const especialidades = jogador.especialidades ?? [];
  const elementos = jogador.elementos ?? [];
  // O RG usa a foto de perfil (a mesma do topo e da troca de foto) em todas as telas;
  // o retrato antigo da ficha só aparece se o jogador não tiver foto de perfil.
  const retratoBruto = jogador.avatarUrl || jogador.retratoUrl;
  const MolduraRetrato = onEditarAvatar ? "button" : "div";
  // Garante resolução nítida (256px) em avatares do Discord sem baixar 512px à toa.
  const retrato = retratoBruto
    ? retratoBruto.replace(
        /^(https:\/\/cdn\.discordapp\.com\/avatars\/[^?]+)(?:\?size=\d+)?$/,
        "$1?size=256",
      )
    : null;

  const [recursoAberto, setRecursoAberto] = useState<UnlockedResourceStatus | null>(null);
  const [atributoAberto, setAtributoAberto] = useState<string | null>(null);
  const [todosElementos, setTodosElementos] = useState(false);
  const [todasHonras, setTodasHonras] = useState(false);
  const progresso = cartao?.fonteConfirmada ? cartao.progresso : progressaoPublica;
  // Só reordena para o gráfico; os valores vêm prontos do backend e só redesenham quando mudam.
  const atributos = useMemo(
    () =>
      EIXOS_RADAR.flatMap((eixo) => {
        const a = progresso?.atributos.find((x) => x.id === eixo.id);
        return a ? [{ ...a, kanji: eixo.kanji }] : [];
      }),
    [progresso?.atributos],
  );
  const patente = progresso
    ? progresso.patente ?? (progresso.patentes.join(" · ") || "Sem patente")
    : jogador.rank;
  const nomeExibido = cartao?.nome ?? jogador.nome;
  const vilas = cartao?.identidade.vilas ?? [];
  const vilaFicha = vilas.length === 1 ? vilas[0].nome : vilas.length > 1 ? vilas.map((v) => v.nome).join(" · ") : jogador.vila;
  // Com cargos: símbolo só se a vila for reconhecida (sem inventar). Sem cargos: ficha da staff.
  const simboloFicha: string | null = cartao
    ? vilas.length === 1 ? simboloVilaConhecido(vilaFicha) : null
    : simbolo;
  const kanjiFicha = cartao ? (simboloFicha ? kanjiDaVila(vilaFicha, simboloFicha) : "忍") : kanjiVila;
  const tituloFicha = cartao && vilas.length > 1 ? vilaFicha : cartao && !vilas.length ? "Sem vila" : tituloVila(vilaFicha);
  const limitBreak = cartao?.limitBreak ??
    (progresso?.limitBreak ? { nome: progresso.limitBreak.nome, selo: seloLimitBreak(progresso.limitBreak.nome) } : null);
  const racas = cartao?.identidade.racas ?? [];
  const vitais = cartao?.vitais;
  const recursos = cartao?.recursos ?? [];
  const fichasSemCargo = recursos.filter((recurso) => recurso.resource_type === "ficha" && recurso.matchedRoles.length === 0);
  const elementosCartao = cartao?.elementos ?? [];
  const LIMITE_ELEMENTOS = 4;
  const elementosVisiveis = todosElementos ? elementosCartao : elementosCartao.slice(0, LIMITE_ELEMENTOS);
  const honras = [
    ...(cartao?.conquistas ?? []).map((c) => ({ ...c, tipo: "conquista" as const })),
    ...(cartao?.beneficios ?? []).map((c) => ({ ...c, tipo: "beneficio" as const })),
    ...(cartao?.titulosLocais ?? []).map((nome) => ({ id: `titulo:${nome}`, nome, tipo: "conquista" as const })),
  ];
  const LIMITE_HONRAS = 3;
  const kekkeiExtras = cartao
    ? [...new Set([jogador.kekkei, ...cartao.girosKekkei, ...(cartao.kekkeiLocais ?? [])].filter((k): k is string => Boolean(k)))]
      .filter((k) => !cartao.kekkeiOcultos?.includes(k))
      .filter((k) => !cartao.especiais.some((g) => g.cargos.some((c) => c.nome.toLowerCase() === k.toLowerCase())))
    : [];
  const temEspeciais = Boolean(cartao && (cartao.especiais.length || kekkeiExtras.length));
  const hpMax = vitais?.atual?.hpMax ?? vitais?.hpMax ?? null;
  const chakraMax = vitais?.atual?.chakraMax ?? vitais?.chakraMax ?? null;

  // Chip de cargo: abre a ficha quando o cargo libera um recurso; senão é só texto.
  const chipCargo = (
    cargo: { id: string; nome: string; original?: string },
    classe = "esp-pill",
    rotulo?: string,
  ) => {
    const conteudo = <>{rotulo ? <small className="chip-cat">{rotulo}</small> : null}<span className="chip-txt">{cargo.nome}</span></>;
    const vinculos = recursos.filter((r) => r.matchedRoles.some((c) => c.discord_role_id === cargo.id));
    if (vinculos.length === 1) {
      return <button className={`${classe} ncard-resource`} type="button" key={cargo.id} title={`${cargo.nome} · abrir ficha`}
        onClick={() => setRecursoAberto(vinculos[0])}>{conteudo}</button>;
    }
    if (vinculos.length > 1) {
      return <details className="ncard-resource-list" key={cargo.id}>
        <summary className={classe} title={cargo.nome}>{conteudo}</summary>
        {vinculos.map((r) => <button type="button" className="esp-pill ncard-resource" key={r.resource_id}
          onClick={() => setRecursoAberto(r)}>{r.label}</button>)}
      </details>;
    }
    return <span className={classe} key={cargo.id} title={cargo.nome}>{conteudo}</span>;
  };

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

  const abrirEditor = async () => {
    setEditor(null);
    setEditAberto(true);
    try {
      const resultado = await carregarEditorFichaAction(jogador.id);
      if (resultado.ok) {
        const { ficha } = resultado.data;
        setFRank(ficha.rank);
        setFCla(ficha.cla ?? "");
        setFVila(ficha.vila);
        setFKanji(ficha.kanji_vila ?? "");
        setFEquipe(ficha.equipe ?? "");
        setFEsp(ficha.especialidade ?? "");
        setFElems(ficha.elementos);
        setFMS(ficha.missoes_s);
        setFMA(ficha.missoes_a);
        setFMB(ficha.missoes_b);
        setFMC(ficha.missoes_c);
        setFMD(ficha.missoes_d);
        setFObs(ficha.observacao ?? "");
      }
      setEditor(resultado);
    } catch {
      setEditor({ ok: false, mensagem: "Não foi possível carregar a ficha. Tente novamente." });
    }
  };

  const toggleElem = (id: string) => {
    setFElems((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const salvarFicha = async (e: FormEvent) => {
    e.preventDefault();
    if (salvando || !editor?.ok || editor.data.cartao.jogadorId !== jogador.id) return;
    setSalvando(true);
    try {
      const r = await salvarFichaNinjaAction({
        jogadorId: jogador.id,
        atualizadoEm: editor.data.ficha.updated_at,
        vila: fVila.trim(),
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
      if (onFichaSalva) onFichaSalva();
      else router.refresh();
    } catch {
      mostrarToast("Não foi possível salvar a ficha. Tente novamente.", { erro: true });
    } finally {
      setSalvando(false);
    }
  };

  const dadosEditor = editor?.ok && editor.data.cartao.jogadorId === jogador.id ? editor.data : null;

  return (
    <>
      <div className="ncard-frame">
        <article className="ncard-paper ncard-player" aria-label={`Ficha shinobi de ${nomeExibido}`}>
          {simboloFicha ? (
            <div className="ncard-wm" aria-hidden="true">
              <VilaIcone simbolo={simboloFicha} vila={vilaFicha} renegado={jogador.renegado} />
            </div>
          ) : null}

          <header className="ncard-head">
            <span className={`ncard-seal${simboloFicha ? "" : " ncard-seal-neutro"}`} aria-hidden="true">
              {simboloFicha ? <VilaIcone simbolo={simboloFicha} vila={vilaFicha} renegado={jogador.renegado} /> : "忍"}
            </span>
            <div className="ncard-head-t">
              <span className="ncard-kicker">
                Ficha shinobi{jogador.renegado ? " · Renegado" : ""}
              </span>
              <h2 title={tituloFicha}>
                <NarutoText>{tituloFicha}</NarutoText>
                {jogador.renegado ? (
                  <span className="ncard-ren-tag">Renegado</span>
                ) : null}
              </h2>
            </div>
            <span className="ncard-kanji" aria-hidden="true">{kanjiFicha}</span>
          </header>

          <div className="ncard-grid">
            <div className="ncard-fields">
              <div className="nf-row">
                <span className="nf-lbl">Patente</span>
                <div className="nf-box nf-rank" title={progresso && progresso.patentes.length > 1 ? undefined : patente}>
                  <span className="nf-rank-k" aria-hidden="true">
                    {KANJI_RANK[patente] ?? kanjiPatente(patente)}
                  </span>
                  <span className="nf-rank-n">{patente}</span>
                </div>
              </div>

              {typeof jogador.xp === "number" ? (
                <div className="nf-row">
                  <span className="nf-lbl">Nível</span>
                  <div className="nf-box">
                    <BarraNivel xp={jogador.xp} variante="compacta" />
                  </div>
                </div>
              ) : null}

              <div className="nf-row">
                <span className="nf-lbl">Clã</span>
                <div className="nf-box nf-pills">
                  {cartao?.identidade.clas.length
                    ? cartao.identidade.clas.map((c) => chipCargo(c))
                    : cartao ? <span className="nf-vazio">—</span> : jogador.cla || <span className="nf-vazio">—</span>}
                </div>
              </div>

              {cartao ? [
                { nome: "Vila", cargos: vilas.length > 1 ? vilas : [] },
                { nome: "Afiliação", cargos: cartao.identidade.afiliacoes },
              ].filter(({ cargos }) => cargos.length).map(({ nome, cargos }) => (
                <div className="nf-row" key={nome}>
                  <span className="nf-lbl">{nome}</span>
                  <div className="nf-box nf-pills">{cargos.map((c) => chipCargo(c))}</div>
                </div>
              )) : null}

              <div className="nf-row">
                <span className="nf-lbl">Especialidade</span>
                <div className="nf-box nf-pills">
                  {cartao?.fonteConfirmada
                    ? cartao.especialidades.length ? cartao.especialidades.map((c) => chipCargo(c)) : <span className="nf-vazio">—</span>
                    : especialidades.length ? especialidades.map((nome) => <span className="esp-pill" key={nome}>{nome}</span>) : <span className="nf-vazio">—</span>}
                </div>
              </div>

              <div className="nf-row">
                <span className="nf-lbl">Elementos</span>
                <div className="nf-box nf-pills">
                  {cartao?.fonteConfirmada ? (
                    elementosCartao.length ? (
                      <>
                        {elementosVisiveis.map((c) => chipCargo(c, `el-pill ${classeElemento(c.nome)}`))}
                        {elementosCartao.length > LIMITE_ELEMENTOS ? (
                          <button type="button" className="el-mais" aria-expanded={todosElementos}
                            onClick={() => setTodosElementos((v) => !v)}>
                            {todosElementos ? "menos" : `+${elementosCartao.length - LIMITE_ELEMENTOS}`}
                          </button>
                        ) : null}
                      </>
                    ) : <span className="nf-vazio">—</span>
                  ) : elementos.length ? elementos.map((id) => {
                    const info = ELEMENTOS_LISTA.find((elemento) => elemento.id === id);
                    return <span key={id} className={`el-pill ${info?.id ?? ""}`}>{info ? `${info.kanji} ${info.nome}` : id}</span>;
                  }) : <span className="nf-vazio">—</span>}
                </div>
              </div>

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
              <MolduraRetrato
                className={onEditarAvatar ? "np-frame np-frame-editavel" : "np-frame"}
                type={onEditarAvatar ? "button" : undefined}
                onClick={onEditarAvatar}
                aria-label={onEditarAvatar ? "Alterar foto de perfil" : undefined}
                aria-haspopup={onEditarAvatar ? "dialog" : undefined}
              >
                {retrato ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={retrato} alt={`Retrato de ${nomeExibido}`} width={180} height={180} decoding="async" />
                ) : (
                  <span className="np-empty">
                    <SilhuetaNinjaSVG />
                    <span className="np-init">
                      {nomeExibido.slice(0, 1).toUpperCase()}
                    </span>
                  </span>
                )}
                {onEditarAvatar ? <SwIcon name="i-edit" className="i np-editar-icone" /> : null}
              </MolduraRetrato>
              <div className="np-meta">
                <b className="np-name" title={nomeExibido}>
                  <NarutoText>{nomeExibido}</NarutoText>
                </b>
                <small className="np-handle">{jogador.usuario} no Discord</small>
                <span className="np-plate" title={patente}>{patente}</span>
                {racas.length || limitBreak ? (
                  <div className="np-extra">
                    {racas.length ? (
                      <span className="np-raca" title={`Raça: ${racas.map((r) => r.nome).join(" / ")}`}>
                        {racas.map((r) => r.nome).join(" / ")}
                      </span>
                    ) : null}
                    {limitBreak ? <span className="np-lb" title={limitBreak.nome}>{limitBreak.selo}</span> : null}
                  </div>
                ) : null}
              </div>
            </div>

            {hpMax !== null || chakraMax !== null || vitais?.conflito ? (
              <div className="ncard-vitals ncard-box">
                {hpMax !== null ? (
                  <BarraVital rotulo="HP" tipo="hp" max={hpMax} atual={vitais?.atual?.hp ?? hpMax} />
                ) : null}
                {chakraMax !== null ? (
                  <BarraVital rotulo="Chakra" tipo="ck" max={chakraMax} atual={vitais?.atual?.chakra ?? chakraMax} />
                ) : null}
                {hpMax === null && vitais?.conflito ? <p className="note-s">Máximos aguardando a staff.</p> : null}
                <p className="nv-nota">
                  {vitais?.atual ? `Em combate: ${vitais.atual.combate}` : "Fora de combate"}
                </p>
              </div>
            ) : null}

            <div className="ncard-radar ncard-box">
              <h3>
                <NarutoText>Atributos</NarutoText>
              </h3>
              {atributos.length === EIXOS_RADAR.length && atributos.every((a) => a.valor !== null) ? (
                <RadarAtributosSVG
                  eixos={atributos.map((a) => ({ id: a.id, nome: a.nome, kanji: a.kanji, valor: a.valor!, especializado: a.especializado }))}
                />
              ) : null}
              {atributos.length ? (
                <div className="radar-vals radar-vals-7">
                  {atributos.map((atributo) => {
                    const aberto = atributoAberto === atributo.id;
                    const fichas = atributo.especializado ? recursos.filter((r) =>
                      r.resource_type === "ficha" && r.matchedRoles.some((c) => c.discord_role_id === atributo.roleId),
                    ) : [];
                    const valorTxt = atributo.valor === null ? "—" : `${atributo.valor}/5`;
                    const explicacao = atributo.especializado
                      ? `${atributo.nome} — ${valorTxt} · Base por especialização: ${atributo.base}${atributo.bonus && limitBreak ? ` · ${limitBreak.nome}: +${atributo.bonus}` : ""}`
                      : atributo.valor === null
                        ? `${atributo.nome} — sem valor · A patente ainda não tem regra de progressão natural`
                        : `${atributo.nome} — ${valorTxt} · Progressão natural de ${progresso?.patente ?? "sem patente"}: ${atributo.valor} · Especialização: não possui`;
                    return (
                      <div className={`ncard-attribute${atributo.especializado ? " is-esp" : ""}`} key={atributo.id}>
                        <button className="radar-val" type="button" aria-expanded={aberto} title={explicacao}
                          onClick={() => setAtributoAberto(aberto ? null : atributo.id)}>
                          <small>{atributo.nome}</small>
                          <b>{valorTxt}</b>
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
              {progresso?.progressaoIndefinida ? <p className="note-s">
                Progressão natural pendente para {progresso.patentes.join(" · ")}.
              </p> : null}
            </div>

            {temEspeciais && cartao ? (
              <div className="ncard-especiais ncard-box">
                <h3>
                  <NarutoText>Características especiais</NarutoText>
                </h3>
                <div className="nf-pills nesp-list">
                  {cartao.especiais.flatMap((g) => g.cargos.map((c) => chipCargo(c, "esp-pill nesp-chip", g.nome)))}
                  {kekkeiExtras.map((k) => (
                    <span className="esp-pill nesp-chip" key={`kg-${k}`} title={k}>
                      <small className="chip-cat">Kekkei Genkai</small><span className="chip-txt">{k}</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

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
                            <img src={m.avatarUrl} alt="" width={32} height={32} loading="lazy" decoding="async" />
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

            {honras.length ? (
              <div className="ncard-honras ncard-box">
                <h3>
                  <NarutoText>Títulos, conquistas e benefícios</NarutoText>
                </h3>
                <ul className="nh-list">
                  {(todasHonras ? honras : honras.slice(0, LIMITE_HONRAS)).map((h) => (
                    <li key={h.id} className={`nh-item nh-${h.tipo}`} title={h.nome}>
                      <span className="nh-ic" aria-hidden="true">{h.tipo === "conquista" ? "賞" : "益"}</span>
                      <span className="nh-txt">{h.nome}</span>
                    </li>
                  ))}
                </ul>
                {honras.length > LIMITE_HONRAS ? (
                  <button type="button" className="el-mais" aria-expanded={todasHonras} onClick={() => setTodasHonras((v) => !v)}>
                    {todasHonras ? "Mostrar menos" : `Ver todos (${honras.length})`}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {cartao?.avisosStaff.length ? (
            <div className="ncard-staff-aviso" role="note">
              <b>Só a staff vê · cargos inconsistentes</b>
              <ul>{cartao.avisosStaff.map((a) => <li key={a}>{a}</li>)}</ul>
            </div>
          ) : null}

          {fichasSemCargo.length ? (
            <section className="ncard-box">
              <h3><NarutoText>Fichas liberadas pela staff</NarutoText></h3>
              <div className="acts">
                {fichasSemCargo.map((ficha) => (
                  <button type="button" className="esp-pill ncard-resource" key={ficha.resource_id} onClick={() => setRecursoAberto(ficha)}>
                    {ficha.label}
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          <footer className="ncard-foot">
            <span>Ficha do RP · atributos calculados pelos cargos do Discord.</span>
            <div className="ncard-foot-acts">
              {onSincronizar ? (
                <button
                  type="button"
                  className="btn sm"
                  disabled={sincronizando}
                  onClick={onSincronizar}
                >
                  <NarutoText>{sincronizando ? "Sincronizando..." : "Sincronizar Discord"}</NarutoText>
                </button>
              ) : null}
              {podeEditar ? (
                <button type="button" className="btn sec sm" onClick={() => void abrirEditor()}>
                  <SwIcon name="i-edit" />
                  <NarutoText>Editar ficha</NarutoText>
                </button>
              ) : null}
            </div>
          </footer>
        </article>
      </div>
      {recursoAberto ? <FichaPorCargo key={recursoAberto.resource_id} recurso={recursoAberto} onFechar={() => setRecursoAberto(null)} /> : null}

      {podeEditar ? (
        <BottomSheet
          aberto={editAberto}
          tituloId="h-edit-ficha"
          onFechar={() => {
            if (!salvando && editor) setEditAberto(false);
          }}
        >
          <h2 id="h-edit-ficha" style={{ fontSize: "1.4rem", marginBottom: 12 }}>
            <NarutoText>{`Editar ficha de ${dadosEditor?.cartao.nome ?? nomeExibido}`}</NarutoText>
          </h2>
          {editor === null ? <p role="status">Carregando ficha do Supabase…</p> : !dadosEditor ? (
            <div className="tform">
              <p className="field-err" role="alert">{editor.ok ? "A ficha aberta é de outro jogador." : editor.mensagem}</p>
              <div className="acts">
                <button type="button" className="btn sec" onClick={() => setEditAberto(false)}>Fechar</button>
                <button type="button" className="btn" onClick={() => void abrirEditor()}>Tentar novamente</button>
              </div>
            </div>
          ) : (
            <>
            {isAdminPainel && editAberto ? (
              <EditorCapacidadesLoja
                key={jogador.id}
                jogadorId={jogador.id}
                kekkei={jogador.kekkei}
                onAtualizar={(atualizado) => {
                  setEditor((anterior) => anterior?.ok && anterior.data.cartao.jogadorId === atualizado.jogadorId
                    ? { ...anterior, data: { ...anterior.data, cartao: atualizado } }
                    : anterior);
                  onCartaoAtualizado?.(atualizado);
                }}
              />
            ) : null}
            <form className="tform" onSubmit={(e) => void salvarFicha(e)}>
              <CapacidadesEditorFicha
                cartao={dadosEditor.cartao}
                escudoBase={dadosEditor.ficha.escudo_max}
                kekkei={jogador.kekkei}
              />
              {isAdminPainel ? (
                <div className="acts">
                  <Link href={`/admin/jogadores?j=${encodeURIComponent(jogador.id)}`} className="btn sec sm">Ficha de combate</Link>
                  {dadosEditor.cartao.vitais.combates[0] ? (
                    <Link href={`/admin/combate?c=${dadosEditor.cartao.vitais.combates[0].id}`} className="btn sec sm">Combate ativo</Link>
                  ) : null}
                </div>
              ) : null}
              <details className="ficha-editor-manual" open={!dadosEditor.cartao.fonteConfirmada}>
                <summary>Rank, clã, vila e especialidades da ficha manual</summary>
                <p className="note-s">Estes campos são usados nas telas que exibem a ficha manual. Use Gerenciar capacidades da loja para ajustar os dados derivados de cargos.</p>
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
              </details>

              <label>
                Equipe
                <input value={fEquipe} maxLength={40} onChange={(e) => setFEquipe(e.target.value)} />
              </label>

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
                  disabled={salvando}
                  onClick={() => setEditAberto(false)}
                >
                  <NarutoText>Cancelar</NarutoText>
                </button>
                <button type="submit" className="btn" disabled={salvando}>
                  <NarutoText>{salvando ? "Salvando..." : "Salvar ficha"}</NarutoText>
                </button>
              </div>
            </form>
            </>
          )}
        </BottomSheet>
      ) : null}
    </>
  );
}
