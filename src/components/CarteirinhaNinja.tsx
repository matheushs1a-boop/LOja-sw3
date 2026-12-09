"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { BarraNivel } from "@/components/BarraNivel";
import { SwIcon } from "@/components/Icons";
import { NarutoText } from "@/components/NarutoText";
import {
  inferirSimboloVila,
  kanjiDaVila,
  SilhuetaNinjaSVG,
  simboloVilaConhecido,
  tituloVila,
  VilaIcone,
} from "@/components/VilaIcone";
import {
  carregarEditorFichaAction,
  carregarMembrosEquipeAction,
  lerVitaisAoVivoAction,
  type MembroEquipeResumo,
} from "@/app/perfil/ficha-actions";
import { formatarRyo } from "@/lib/format";
import { kanjiPatente, seloLimitBreak } from "@/lib/discord/roles/nomes";
import type { CartaoPlayer } from "@/lib/discord/roles/cartao";
import type { calcularProgressao } from "@/lib/discord/roles/progressao";
import type { UnlockedResourceStatus } from "@/lib/discord/types";
import type { AbaEditorFicha } from "@/components/staff/EditorFichaCompletaStaff";
import type { JogadorPerfil } from "@/types";
import { carregarEquipeAction, sairDaEquipeAction } from "@/app/perfil/equipe-actions";
import type { EquipeDoJogador } from "@/lib/equipe";

import "./staff/editor-ficha-completa.css";

const FichaPorCargo = dynamic(
  () => import("@/components/FichaPorCargo").then((m) => m.FichaPorCargo),
  { ssr: false },
);
// Editor de equipe (staff monta; player convida): carregado só quando abre.
const EditorEquipe = dynamic(
  () => import("@/components/equipe/EditorEquipe").then((m) => m.EditorEquipe),
  { ssr: false },
);
const EditorFichaCompletaStaff = dynamic(
  () => import("@/components/staff/EditorFichaCompletaStaff").then((m) => m.EditorFichaCompletaStaff),
  { ssr: false },
);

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
  const n = nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return CLASSE_ELEMENTO.find(([re]) => re.test(n))?.[1] ?? "";
}

function BarraVital({ rotulo, atual, max, tipo }: { rotulo: string; atual: number; max: number; tipo: "hp" | "ck" | "sh" }) {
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

export interface CarteirinhaNinjaProps {
  jogador: JogadorPerfil;
  cartao?: CartaoPlayer;
  progressaoPublica?: ReturnType<typeof calcularProgressao>;
  membrosEquipeIniciais?: MembroEquipeResumo[];
  /** Equipe montada pela staff (0057), já carregada pela página. */
  equipeInicial?: EquipeDoJogador | null;
  podeEditar?: boolean;
  abrirEditorInicial?: boolean;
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
  equipeInicial,
  podeEditar = false,
  abrirEditorInicial = false,
  onSincronizar,
  onEditarAvatar,
  onFichaSalva,
  onCartaoAtualizado,
  sincronizando = false,
}: CarteirinhaNinjaProps) {
  const router = useRouter();
  const { mostrarToast, isAdmin, usuarioAtual } = useApp();
  const [membros, setMembros] = useState<MembroEquipeResumo[]>(
    membrosEquipeIniciais ?? [],
  );
  // Equipe da 0057 (compartilhada entre as fichas). null = ainda carregando.
  const [equipe, setEquipe] = useState<EquipeDoJogador | null>(equipeInicial ?? null);
  const [editorEquipeAberto, setEditorEquipeAberto] = useState(false);
  // Só usa a equipe nova quando a 0057 está no banco; senão, a equipe antiga (texto da ficha).
  const equipeNova = equipe?.disponivel ? equipe : null;
  const [saindoEquipe, setSaindoEquipe] = useState(false);
  const podeSairEquipe = usuarioAtual?.id === jogador.id && !!equipeNova?.equipe;

  async function confirmarSaidaDaEquipe() {
    if (!podeSairEquipe || saindoEquipe) return;
    if (!window.confirm(`Sair da equipe ${equipeNova?.equipe?.nome}? Você perderá o acesso às fichas dos companheiros.`)) return;

    setSaindoEquipe(true);
    try {
      const resultado = await sairDaEquipeAction();
      if (!resultado.ok) {
        mostrarToast(resultado.mensagem, { erro: true });
        return;
      }
      setEquipe({ disponivel: true, equipe: null, membros: [] });
      mostrarToast("Você saiu da equipe.");
    } catch {
      mostrarToast("Não foi possível sair da equipe agora.", { erro: true });
    } finally {
      setSaindoEquipe(false);
    }
  }
  const [editAberto, setEditAberto] = useState(false);
  // O editor completo registra aqui a pergunta "descartar alterações?" usada pelo Esc e pelo fundo do modal.
  const guardaFecharRef = useRef<(() => boolean) | null>(null);
  const registrarGuardaFechar = useCallback((guarda: (() => boolean) | null) => {
    guardaFecharRef.current = guarda;
  }, []);
  const [abaEditor, setAbaEditor] = useState<AbaEditorFicha>("identidade");
  const [editor, setEditor] = useState<
    | Extract<Awaited<ReturnType<typeof carregarEditorFichaAction>>, { ok: true }>
    | { ok: false; mensagem: string }
    | null
  >(null);

  const mis = jogador.missoes ?? { S: 0, A: 0, B: 0, C: 0, D: 0 };
  const totalMis =
    jogador.missoesTotal ?? mis.S + mis.A + mis.B + mis.C + mis.D;
  const maxMis = Math.max(1, mis.S, mis.A, mis.B, mis.C, mis.D);
  const simbolo = jogador.simbolo ?? inferirSimboloVila(jogador.vila);
  const kanjiVila = jogador.vilaKanji || kanjiDaVila(jogador.vila, simbolo);
  const especialidades = jogador.especialidades ?? [];
  const elementos = jogador.elementos ?? [];
  // O RG usa a foto do RG do bot (player_status.fotodorgshinobi); sem ela (ou se o
  // link quebrar), a foto de perfil; o retrato antigo da ficha é o último recurso.
  const [fotoRgFalhou, setFotoRgFalhou] = useState<string | null>(null);
  const fotoRg = cartao?.fotoRg && cartao.fotoRg !== fotoRgFalhou ? cartao.fotoRg : null;
  const retratoBruto = fotoRg || jogador.avatarUrl || jogador.retratoUrl;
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
  const renegadoExibido = cartao?.renegadoOverride ?? Boolean(jogador.renegado);
  const vilas = cartao?.identidade.vilas ?? [];
  const vilaFicha = vilas.length === 1 ? vilas[0].nome : vilas.length > 1 ? vilas.map((v) => v.nome).join(" · ") : jogador.vila;
  // Com cargos: símbolo só se a vila for reconhecida (sem inventar). Sem cargos: ficha da staff.
  const simboloFicha: string | null = cartao
    ? vilas.length === 1 ? simboloVilaConhecido(vilaFicha) : null
    : simbolo;
  const kanjiFicha = cartao?.kanjiVilaOverride
    ? cartao.kanjiVilaOverride
    : cartao ? (simboloFicha ? kanjiDaVila(vilaFicha, simboloFicha) : "忍") : kanjiVila;
  const tituloFicha = cartao && vilas.length > 1 ? vilaFicha : cartao && !vilas.length ? "Sem vila" : tituloVila(vilaFicha);
  const limitBreak = cartao?.limitBreak ??
    (progresso?.limitBreak ? { nome: progresso.limitBreak.nome, selo: seloLimitBreak(progresso.limitBreak.nome) } : null);
  const racas = cartao?.identidade.racas ?? [];
  const vitais = cartao?.vitais;
  // HP/Chakra do bot atualizam sozinhos (a cada 20 s, só com a aba visível).
  const [vitaisAoVivo, setVitaisAoVivo] = useState<{
    hp: number | null; hpMax: number | null; chakra: number | null; chakraMax: number | null;
  } | null>(null);
  const jogadorIdVivo = cartao ? jogador.id : null;
  useEffect(() => {
    if (!jogadorIdVivo || !/^[0-9a-f-]{36}$/i.test(jogadorIdVivo)) return;
    let vivo = true;
    const atualizar = () => {
      if (document.visibilityState !== "visible") return;
      void lerVitaisAoVivoAction(jogadorIdVivo)
        .then((r) => { if (vivo && r.ok) setVitaisAoVivo(r.data); })
        .catch(() => {});
    };
    const t = window.setInterval(atualizar, 20_000);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      vivo = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [jogadorIdVivo]);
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
  const kekkeiExtras = cartao && !cartao.especiaisSobrescritos
    ? [...new Set([jogador.kekkei, ...cartao.girosKekkei, ...(cartao.kekkeiLocais ?? [])].filter((k): k is string => Boolean(k)))]
      .filter((k) => !cartao.kekkeiOcultos?.includes(k))
      .filter((k) => !cartao.especiais.some((g) => g.cargos.some((c) => c.nome.toLowerCase() === k.toLowerCase())))
    : [];
  const temEspeciais = Boolean(cartao && (cartao.especiais.length || kekkeiExtras.length));
  // Máximo: staff > bot (ao vivo) > cargos/ficha. Atual: staff > combate do site > bot > máximo.
  const hpMax = (cartao?.overrides?.hpMax == null ? vitaisAoVivo?.hpMax : null) ?? vitais?.hpMax ?? vitais?.atual?.hpMax ?? null;
  const chakraMax = (cartao?.overrides?.chakraMax == null ? vitaisAoVivo?.chakraMax : null) ?? vitais?.chakraMax ?? vitais?.atual?.chakraMax ?? null;
  const escudoMax = vitais?.escudoMax ?? vitais?.atual?.escudoMax ?? null;
  const hpAtual = vitais?.hpAtualOverride ?? vitais?.atual?.hp ?? vitaisAoVivo?.hp ?? vitais?.bot?.hp ?? hpMax;
  const chakraAtual = vitais?.chakraAtualOverride ?? vitais?.atual?.chakra ?? vitaisAoVivo?.chakra ?? vitais?.bot?.chakra ?? chakraMax;
  const escudoAtual = vitais?.escudoAtualOverride ?? vitais?.atual?.escudo ?? escudoMax;
  const mostrarEscudo = (escudoMax ?? 0) > 0 || (escudoAtual ?? 0) > 0;
  const statusTags = cartao?.statusTags ?? [];
  const statusNota = cartao?.statusTexto || (vitais?.atual ? `Em combate: ${vitais.atual.combate}` : "Fora de combate");
  const mostrarBlocoVitais =
    hpMax !== null ||
    chakraMax !== null ||
    mostrarEscudo ||
    Boolean(vitais?.conflito) ||
    Boolean(cartao?.statusTexto) ||
    statusTags.length > 0 ||
    podeEditar;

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

  useEffect(() => {
    if (equipeInicial !== undefined || !/^[0-9a-f-]{36}$/i.test(jogador.id)) return;
    let vivo = true;
    const carregar = () => {
      void carregarEquipeAction(jogador.id)
        .then((r) => { if (vivo && r.ok) setEquipe(r.data); })
        .catch(() => {});
    };
    carregar();
    // Convite aceito, alguém saiu, staff mexeu: recarrega o card.
    window.addEventListener("sw:equipe-mudou", carregar);
    return () => {
      vivo = false;
      window.removeEventListener("sw:equipe-mudou", carregar);
    };
  }, [jogador.id, equipeInicial]);

  useEffect(() => {
    if (membrosEquipeIniciais || !jogador.equipe) return;
    let vivo = true;
    void carregarMembrosEquipeAction(jogador.equipe)
      .then((r) => {
        if (vivo && r.ok) setMembros(r.data);
      })
      .catch(() => {}); // sem rede: a equipe aparece só com os nomes já carregados
    return () => {
      vivo = false;
    };
  }, [jogador.equipe, membrosEquipeIniciais]);

  const abrirEditor = useCallback(async (abaDestino: AbaEditorFicha = "identidade") => {
    setAbaEditor(abaDestino);
    setEditor(null);
    setEditAberto(true);
    try {
      const resultado = await carregarEditorFichaAction(jogador.id);
      setEditor(resultado);
    } catch {
      setEditor({ ok: false, mensagem: "Não foi possível carregar a ficha. Tente novamente." });
    }
  }, [jogador.id]);

  const autoAbriuRef = useRef(false);
  useEffect(() => {
    if (!abrirEditorInicial || !podeEditar || autoAbriuRef.current) return;
    autoAbriuRef.current = true;
    const timer = window.setTimeout(() => {
      void abrirEditor("identidade");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [abrirEditor, abrirEditorInicial, podeEditar]);

  const dadosEditor = editor?.ok && editor.data.cartao.jogadorId === jogador.id ? editor.data : null;

  return (
    <>
      <div className="ncard-frame">
        <article className="ncard-paper ncard-player" aria-label={`Ficha shinobi de ${nomeExibido}`}>
          {podeEditar ? (
            <div className="ncard-staff-bar" role="region" aria-label="Atalhos do Modo Staff">
              <span className="ncard-staff-bar-lbl">Modo Staff · Editar tudo</span>
              <div className="ncard-staff-bar-acts">
                <button type="button" className="ncard-staff-quick is-primary" onClick={() => void abrirEditor("identidade")}>
                  Identidade &amp; Clã
                </button>
                <button type="button" className="ncard-staff-quick" onClick={() => void abrirEditor("vitais")}>
                  Vida, Chakra &amp; Status
                </button>
                <button type="button" className="ncard-staff-quick" onClick={() => void abrirEditor("atributos")}>
                  Atributos &amp; Elementos
                </button>
                <button type="button" className="ncard-staff-quick" onClick={() => void abrirEditor("especiais")}>
                  Kekkei &amp; Especiais
                </button>
                <button type="button" className="ncard-staff-quick" onClick={() => void abrirEditor("beneficios")}>
                  Benefícios &amp; Títulos
                </button>
                <button type="button" className="ncard-staff-quick" onClick={() => void abrirEditor("missoes")}>
                  Missões &amp; Equipe
                </button>
              </div>
            </div>
          ) : null}

          {simboloFicha ? (
            <div className="ncard-wm" aria-hidden="true">
              <VilaIcone simbolo={simboloFicha} vila={vilaFicha} renegado={renegadoExibido} />
            </div>
          ) : null}

          <header className="ncard-head">
            <span className={`ncard-seal${simboloFicha ? "" : " ncard-seal-neutro"}`} aria-hidden="true">
              {simboloFicha ? <VilaIcone simbolo={simboloFicha} vila={vilaFicha} renegado={renegadoExibido} /> : "忍"}
            </span>
            <div className="ncard-head-t">
              <span className="ncard-kicker">
                Ficha shinobi{renegadoExibido ? " · Renegado" : ""}
              </span>
              <h2 title={tituloFicha}>
                <NarutoText>{tituloFicha}</NarutoText>
                {renegadoExibido ? (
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
                  <img src={retrato} alt={`Retrato de ${nomeExibido}`} width={180} height={180} decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => { if (fotoRg) setFotoRgFalhou(fotoRg); }} />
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

            {mostrarBlocoVitais ? (
              <div className="ncard-vitals ncard-box">
                {podeEditar ? (
                  <div className="ncard-box-head" style={{ marginBottom: 0 }}>
                    <span className="note-s" style={{ margin: 0, fontWeight: 800 }}>Vitais &amp; Status</span>
                    <button type="button" className="ncard-mini-edit" onClick={() => void abrirEditor("vitais")}>
                      Editar
                    </button>
                  </div>
                ) : null}
                {hpMax !== null ? (
                  <BarraVital rotulo="HP" tipo="hp" max={hpMax} atual={hpAtual ?? hpMax} />
                ) : null}
                {chakraMax !== null ? (
                  <BarraVital rotulo="Chakra" tipo="ck" max={chakraMax} atual={chakraAtual ?? chakraMax} />
                ) : null}
                {mostrarEscudo ? (
                  <BarraVital rotulo="Escudo" tipo="sh" max={Math.max(escudoMax ?? 0, escudoAtual ?? 0, 1)} atual={escudoAtual ?? 0} />
                ) : null}
                {hpMax === null && vitais?.conflito ? <p className="note-s">Máximos aguardando a staff.</p> : null}
                <p className="nv-nota">{statusNota}</p>
                {statusTags.length > 0 ? (
                  <div className="nv-status-tags">
                    {statusTags.map((tag) => (
                      <span className="nv-status-tag" key={tag}>{tag}</span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="ncard-radar ncard-box">
              <div className="ncard-box-head">
                <h3>
                  <NarutoText>Atributos</NarutoText>
                </h3>
                {podeEditar ? (
                  <button type="button" className="ncard-mini-edit" onClick={() => void abrirEditor("atributos")}>
                    Editar
                  </button>
                ) : null}
              </div>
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
                    const explicacao = atributo.definidoPorStaff
                      ? `${atributo.nome} — ${valorTxt} · Definido pela staff`
                      : atributo.especializado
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

            {(temEspeciais || podeEditar) ? (
              <div className="ncard-especiais ncard-box">
                <div className="ncard-box-head">
                  <h3>
                    <NarutoText>Características especiais</NarutoText>
                  </h3>
                  {podeEditar ? (
                    <button type="button" className="ncard-mini-edit" onClick={() => void abrirEditor("especiais")}>
                      Editar
                    </button>
                  ) : null}
                </div>
                {temEspeciais && cartao ? (
                  <div className="nf-pills nesp-list">
                    {cartao.especiais.flatMap((g) => g.cargos.map((c) => chipCargo(c, "esp-pill nesp-chip", g.nome)))}
                    {kekkeiExtras.map((k) => (
                      <span className="esp-pill nesp-chip" key={`kg-${k}`} title={k}>
                        <small className="chip-cat">Kekkei Genkai</small><span className="chip-txt">{k}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="nf-vazio" style={{ margin: 0 }}>Nenhuma característica especial definida.</p>
                )}
              </div>
            ) : null}

            <div className="ncard-missions ncard-box">
              <div className="ncard-box-head">
                <h3>
                  <NarutoText>Missões por rank</NarutoText>
                </h3>
                {podeEditar ? (
                  <button type="button" className="ncard-mini-edit" onClick={() => void abrirEditor("missoes")}>
                    Editar
                  </button>
                ) : null}
              </div>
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
              <div className="ncard-box-head">
                <h3>
                  <NarutoText>
                    {`Equipe: ${(equipeNova ? equipeNova.equipe?.nome : jogador.equipe) || "Sem equipe"}`}
                  </NarutoText>
                </h3>
                {isAdmin && equipeNova ? (
                  <button type="button" className="ncard-mini-edit" onClick={() => setEditorEquipeAberto(true)}>
                    Gerenciar equipe
                  </button>
                ) : equipeNova && usuarioAtual?.id === jogador.id ? (
                  <button type="button" className="ncard-mini-edit" onClick={() => setEditorEquipeAberto(true)}>
                    {equipeNova.equipe ? "Gerenciar" : "Convidar"}
                  </button>
                ) : podeEditar && !equipeNova ? (
                  <button type="button" className="ncard-mini-edit" onClick={() => void abrirEditor("missoes")}>
                    Editar
                  </button>
                ) : null}
              </div>
              {equipeNova?.equipe ? (
                <div className="team-list">
                  {equipeNova.membros.map((m, idx) => {
                    const ehProprio = m.jogadorId === jogador.id;
                    const cor = TEAM_CORES[idx % TEAM_CORES.length];
                    const nomeMembro = m.discord?.trim() || m.nome;
                    const conteudo = (
                      <>
                        <span className="team-av" aria-hidden="true">
                          {m.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={m.avatarUrl} alt="" width={32} height={32} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                          ) : (
                            nomeMembro.slice(0, 1).toUpperCase()
                          )}
                        </span>
                        <span className="team-m-nome">{nomeMembro}</span>
                        {m.tipo === "npc" ? <span className="team-npc">NPC</span> : null}
                      </>
                    );
                    return m.tipo === "jogador" && m.jogadorId ? (
                      <Link
                        key={m.membroId ?? m.jogadorId}
                        href={`/ninja/${encodeURIComponent(m.jogadorId)}`}
                        className={`team-m${ehProprio ? " self" : ""}`}
                        style={{ "--tc": cor } as CSSProperties}
                        title={m.discord ? `@${m.discord}` : m.nome}
                      >
                        {conteudo}
                      </Link>
                    ) : (
                      <span
                        key={m.membroId ?? m.nome}
                        className="team-m team-m-npc"
                        style={{ "--tc": cor } as CSSProperties}
                        title={m.descricao ? `${m.nome}: ${m.descricao}` : m.nome}
                      >
                        {conteudo}
                      </span>
                    );
                  })}
                </div>
              ) : equipeNova ? (
                <p className="nf-vazio" style={{ margin: 0 }}>
                  {isAdmin
                    ? "Sem equipe. Clique em Editar para montar."
                    : usuarioAtual?.id === jogador.id
                      ? "Sem equipe. Clique em Convidar para chamar companheiros."
                      : "Nenhum esquadrão definido ainda."}
                </p>
              ) : jogador.equipe && membros.length > 0 ? (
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
              {podeSairEquipe ? (
                <button type="button" className="ncard-mini-edit team-sair" disabled={saindoEquipe}
                  onClick={() => void confirmarSaidaDaEquipe()}>
                  {saindoEquipe ? "Saindo…" : "Sair da equipe"}
                </button>
              ) : null}
            </div>

            {(honras.length > 0 || podeEditar) ? (
              <div className="ncard-honras ncard-box">
                <div className="ncard-box-head">
                  <h3>
                    <NarutoText>Títulos, conquistas e benefícios</NarutoText>
                  </h3>
                  {podeEditar ? (
                    <button type="button" className="ncard-mini-edit" onClick={() => void abrirEditor("beneficios")}>
                      Editar
                    </button>
                  ) : null}
                </div>
                {honras.length > 0 ? (
                  <>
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
                  </>
                ) : (
                  <p className="nf-vazio" style={{ margin: 0 }}>Nenhum título, conquista ou benefício ainda.</p>
                )}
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
            <span>Ficha do RP · atributos calculados pelos cargos do Discord ou definidos pela staff.</span>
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
                <button type="button" className="btn sec sm" onClick={() => void abrirEditor("identidade")}>
                  <SwIcon name="i-edit" />
                  <NarutoText>Editar ficha</NarutoText>
                </button>
              ) : null}
            </div>
          </footer>
        </article>
      </div>
      {recursoAberto ? <FichaPorCargo key={recursoAberto.resource_id} recurso={recursoAberto} onFechar={() => setRecursoAberto(null)} /> : null}

      {equipeNova && editorEquipeAberto && (isAdmin || usuarioAtual?.id === jogador.id) ? (
        <EditorEquipe
          aberto={editorEquipeAberto}
          onFechar={() => setEditorEquipeAberto(false)}
          ehStaff={isAdmin}
          viewerId={usuarioAtual?.id ?? null}
          donoId={jogador.id}
          donoNome={nomeExibido}
          donoAvatar={retrato ?? null}
          nomeLegado={jogador.equipe ?? null}
          equipe={equipeNova}
          onMudou={setEquipe}
        />
      ) : null}
      {podeEditar ? (
        <BottomSheet
          aberto={editAberto}
          tituloId="h-edit-ficha"
          variante="modal"
          className="ficha-staff-modal"
          onFechar={() => {
            if (editor === null) return;
            if (guardaFecharRef.current && !guardaFecharRef.current()) return;
            setEditAberto(false);
          }}
        >
          {editor === null ? (
            <div style={{ padding: 24 }}>
              <h2 id="h-edit-ficha" style={{ fontSize: "1.3rem", marginBottom: 10 }}>
                <NarutoText>{`Editar ficha de ${nomeExibido}`}</NarutoText>
              </h2>
              <p role="status">Carregando editor completo da ficha…</p>
            </div>
          ) : !dadosEditor ? (
            <div className="tform" style={{ padding: 24 }}>
              <h2 id="h-edit-ficha" style={{ fontSize: "1.3rem", marginBottom: 10 }}>
                <NarutoText>{`Editar ficha de ${nomeExibido}`}</NarutoText>
              </h2>
              <p className="field-err" role="alert">
                {editor.ok ? "A ficha aberta é de outro jogador." : editor.mensagem}
              </p>
              <div className="acts">
                <button type="button" className="btn sec" onClick={() => setEditAberto(false)}>Fechar</button>
                <button type="button" className="btn" onClick={() => void abrirEditor(abaEditor)}>Tentar novamente</button>
              </div>
            </div>
          ) : (
            <EditorFichaCompletaStaff
              key={`${jogador.id}:${abaEditor}`}
              jogador={jogador}
              dados={dadosEditor}
              abaInicial={abaEditor}
              onFechar={() => setEditAberto(false)}
              registrarGuardaFechar={registrarGuardaFechar}
              onCartaoAtualizado={(atualizado) => {
                setEditor((anterior) =>
                  anterior?.ok && anterior.data.cartao.jogadorId === atualizado.jogadorId
                    ? { ...anterior, data: { ...anterior.data, cartao: atualizado } }
                    : anterior,
                );
                onCartaoAtualizado?.(atualizado);
              }}
              onSalvo={() => {
                if (onFichaSalva) onFichaSalva();
                else router.refresh();
              }}
              onToast={mostrarToast}
            />
          )}
        </BottomSheet>
      ) : null}
    </>
  );
}
