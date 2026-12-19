"use client";

import { Sons } from "@/lib/sons";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BarraNivel } from "@/components/BarraNivel";
import { NarutoText } from "@/components/NarutoText";
import { inferirSimboloVila, VilaIcone, VILAS_INFO } from "@/components/VilaIcone";
import {
  ajustarXpFichaAction,
  salvarFichaCompletaAction,
  type carregarEditorFichaAction,
} from "@/app/perfil/ficha-actions";
import {
  ATRIBUTOS_IDS,
  chaveCla,
  CATEGORIAS_ESPECIAIS,
  type AtributoId,
  type EspecialOverride,
  type HonraOverride,
  type LimitBreakOverride,
  type StaffFichaOverrides,
  type TipoHonra,
} from "@/lib/ficha-overrides";
import type { CartaoPlayer } from "@/lib/discord/roles/cartao";
import { formatarRyo } from "@/lib/format";
import { useChaveOperacao } from "@/lib/use-chave-operacao";
import { nivelMaximo, nivelPorXp, xpMaximo, xpParaNivel } from "@/lib/nivel";
import type { JogadorPerfil } from "@/types";

const EditorCapacidadesLoja = dynamic(
  () => import("@/components/staff/EditorCapacidadesLoja").then((m) => m.EditorCapacidadesLoja),
  { ssr: false },
);

export type AbaEditorFicha =
  | "identidade"
  | "vitais"
  | "atributos"
  | "especiais"
  | "beneficios"
  | "missoes"
  | "cargos";

export type DadosCarregadosEditor = Extract<
  Awaited<ReturnType<typeof carregarEditorFichaAction>>,
  { ok: true }
>["data"];

const ABAS: Array<{ id: AbaEditorFicha; rotulo: string }> = [
  { id: "identidade", rotulo: "Identidade & XP" },
  { id: "vitais", rotulo: "Vida, Chakra & Status" },
  { id: "atributos", rotulo: "Atributos & Elementos" },
  { id: "especiais", rotulo: "Especiais & Kekkei" },
  { id: "beneficios", rotulo: "Benefícios & Títulos" },
  { id: "missoes", rotulo: "Missões & Equipe" },
  { id: "cargos", rotulo: "Cargos & Fichas" },
];

const ATRIBUTOS_META: Array<{ id: AtributoId; nome: string; kanji: string }> = [
  { id: "taijutsu", nome: "Taijutsu", kanji: "体" },
  { id: "ninjutsu", nome: "Ninjutsu", kanji: "忍" },
  { id: "genjutsu", nome: "Genjutsu", kanji: "幻" },
  { id: "kenjutsu", nome: "Kenjutsu", kanji: "剣" },
  { id: "kinjutsu", nome: "Kinjutsu", kanji: "禁" },
  { id: "jutsu-medico", nome: "Jutsu médico", kanji: "医" },
  { id: "marionetes", nome: "Marionetes", kanji: "傀" },
];

const ESPECIALIDADES_OFICIAIS = [
  "Taijutsu",
  "Ninjutsu",
  "Genjutsu",
  "Kenjutsu",
  "Kinjutsu",
  "Jutsu médico",
  "Marionetes",
] as const;

const ELEMENTOS_BASICOS = [
  { id: "fogo", nome: "Fogo", kanji: "火" },
  { id: "agua", nome: "Água", kanji: "水" },
  { id: "terra", nome: "Terra", kanji: "土" },
  { id: "vento", nome: "Vento", kanji: "風" },
  { id: "raio", nome: "Raio", kanji: "雷" },
  { id: "yin", nome: "Yin", kanji: "陰" },
  { id: "yang", nome: "Yang", kanji: "陽" },
] as const;

const STATUS_PRESETS = [
  "Fora de combate",
  "Em combate",
  "Em missão",
  "Ferido",
  "Em treinamento",
  "Descansando",
  "Selado",
  "Indisponível",
] as const;

const STATUS_TAGS_PRESETS = [
  "Vivo",
  "Procurado",
  "Renegado",
  "Boost Ativo",
  "VIP",
  "Em Recuperação",
  "Líder de Esquadrão",
] as const;

const RANKS_DB = [
  "Estudante",
  "Genin",
  "Chūnin",
  "Jōnin",
  "Jōnin especial",
  "ANBU",
  "Sannin",
  "Kage",
] as const;

const LIMIT_BREAK_PRESETS = [
  { nome: "Limit Broken I", selo: "LB I" },
  { nome: "Limit Broken II", selo: "LB II" },
  { nome: "Unlimited", selo: "UL" },
] as const;

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function coletarEspeciaisEfetivos(cartao: CartaoPlayer, kekkeiJogador?: string | null): EspecialOverride[] {
  const lista: EspecialOverride[] = [];
  const vistos = new Set<string>();
  const add = (categoria: string, nome: string) => {
    const c = categoria.trim();
    const n = nome.trim();
    if (!c || !n) return;
    const chave = `${c.toLowerCase()}::${n.toLowerCase()}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    lista.push({ categoria: c, nome: n });
  };
  for (const grupo of cartao.especiais) {
    for (const cargo of grupo.cargos) add(grupo.nome, cargo.nome);
  }
  if (!cartao.especiaisSobrescritos) {
    const kekkeis = [...new Set([kekkeiJogador, ...cartao.girosKekkei, ...cartao.kekkeiLocais].filter((k): k is string => Boolean(k)))]
      .filter((k) => !cartao.kekkeiOcultos.includes(k));
    for (const k of kekkeis) add("Kekkei Genkai", k);
  }
  return lista;
}

function coletarHonrasEfetivas(cartao: CartaoPlayer): HonraOverride[] {
  const lista: HonraOverride[] = [];
  for (const c of cartao.conquistas) lista.push({ tipo: "conquista", nome: c.nome });
  for (const b of cartao.beneficios) lista.push({ tipo: "beneficio", nome: b.nome });
  for (const t of cartao.titulosLocais) lista.push({ tipo: "titulo", nome: t });
  return lista;
}

function mapearRankDb(patente: string, atualDb: string): (typeof RANKS_DB)[number] {
  const p = norm(patente);
  if (p.includes("kage")) return "Kage";
  if (p.includes("sannin")) return "Sannin";
  if (p.includes("anbu")) return "ANBU";
  if (p.includes("elite") || p.includes("especial")) return "Jōnin especial";
  if (p.includes("jounin") || p.includes("jonin") || p.includes("jounnin")) return "Jōnin";
  if (p.includes("chunin") || p.includes("chunnin")) return "Chūnin";
  if (p.includes("genin") || p.includes("gennin")) return "Genin";
  if (p.includes("estudante") || p.includes("academia")) return "Estudante";
  return (RANKS_DB as readonly string[]).includes(atualDb) ? (atualDb as (typeof RANKS_DB)[number]) : "Genin";
}

function mapearElementosDb(elementos: string[]): Array<"fogo" | "agua" | "terra" | "vento" | "raio"> {
  const res = new Set<"fogo" | "agua" | "terra" | "vento" | "raio">();
  for (const el of elementos) {
    const n = norm(el);
    if (n.includes("fogo") || n.includes("katon")) res.add("fogo");
    if (n.includes("agua") || n.includes("suiton")) res.add("agua");
    if (n.includes("terra") || n.includes("doton")) res.add("terra");
    if (n.includes("vento") || n.includes("futon")) res.add("vento");
    if (n.includes("raio") || n.includes("raiton")) res.add("raio");
  }
  return [...res];
}

export interface EditorFichaCompletaStaffProps {
  jogador: JogadorPerfil;
  dados: DadosCarregadosEditor;
  abaInicial?: AbaEditorFicha;
  onFechar: () => void;
  onCartaoAtualizado: (cartao: CartaoPlayer) => void;
  onSalvo: () => void;
  onToast: (mensagem: string, opcoes?: { erro?: boolean }) => void;
  /** Recebe a função que pergunta antes de fechar com alterações não salvas (Esc/fundo do modal). */
  registrarGuardaFechar?: (guarda: (() => boolean) | null) => void;
}

export function EditorFichaCompletaStaff({
  jogador,
  dados,
  abaInicial = "identidade",
  onFechar,
  onCartaoAtualizado,
  onSalvo,
  onToast,
  registrarGuardaFechar,
}: EditorFichaCompletaStaffProps) {
  const { ficha, cartao, overrides: ovInicial, sugestoes, podeEditarCargosDiscord, migrationPendente } = dados;

  const [aba, setAba] = useState<AbaEditorFicha>(abaInicial);
  const [salvando, setSalvando] = useState(false);

  // ---------- Identidade ----------
  const [nomeCustom, setNomeCustom] = useState(ovInicial.nome !== undefined);
  const [nome, setNome] = useState(ovInicial.nome ?? cartao.nome ?? jogador.nome);

  const [patenteCustom, setPatenteCustom] = useState(Boolean(ovInicial.patente));
  const [patente, setPatente] = useState(
    ovInicial.patente ?? cartao.progresso.patente ?? ficha.rank,
  );

  const vilaEfetiva = ovInicial.vila ?? cartao.identidade.vilas[0]?.nome ?? ficha.vila;
  const [vilaCustom, setVilaCustom] = useState(Boolean(ovInicial.vila || ovInicial.kanjiVila));
  const [vila, setVila] = useState(vilaEfetiva);
  const [kanjiVila, setKanjiVila] = useState(ovInicial.kanjiVila ?? ficha.kanji_vila ?? "");
  const [renegadoModo, setRenegadoModo] = useState<"auto" | "sim" | "nao">(
    ovInicial.renegado === true ? "sim" : ovInicial.renegado === false ? "nao" : "auto",
  );

  const [clasCustom, setClasCustom] = useState(Array.isArray(ovInicial.clas));
  // A lista parte do que o cartão mostra (inclui o clã do Spin de Clãs quando ele está visível).
  const [clas, setClas] = useState<string[]>(
    cartao.identidade.clas.length
      ? cartao.identidade.clas.map((c) => c.nome)
      : ovInicial.clas ?? (ficha.cla ? [ficha.cla] : []),
  );
  const claSpin = cartao.claSpin ?? null;
  const [novoCla, setNovoCla] = useState("");
  const [claCatalogo, setClaCatalogo] = useState("");

  const [racasCustom, setRacasCustom] = useState(Array.isArray(ovInicial.racas));
  const [racas, setRacas] = useState<string[]>(
    ovInicial.racas ?? cartao.identidade.racas.map((r) => r.nome),
  );
  const [novaRaca, setNovaRaca] = useState("");

  const [afiliacoesCustom, setAfiliacoesCustom] = useState(Array.isArray(ovInicial.afiliacoes));
  const [afiliacoes, setAfiliacoes] = useState<string[]>(
    ovInicial.afiliacoes ?? cartao.identidade.afiliacoes.map((a) => a.nome),
  );
  const [novaAfiliacao, setNovaAfiliacao] = useState("");

  const [lbModo, setLbModo] = useState<"auto" | "nenhum" | "custom">(
    ovInicial.limitBreak
      ? ovInicial.limitBreak.ativo
        ? "custom"
        : "nenhum"
      : "auto",
  );
  const [lbNome, setLbNome] = useState(
    ovInicial.limitBreak && ovInicial.limitBreak.ativo
      ? ovInicial.limitBreak.nome
      : cartao.limitBreak?.nome ?? "Limit Broken I",
  );
  const [lbSelo, setLbSelo] = useState(
    ovInicial.limitBreak && ovInicial.limitBreak.ativo
      ? ovInicial.limitBreak.selo
      : cartao.limitBreak?.selo ?? "LB I",
  );

  // ---------- XP & Nível (bot Iro) ----------
  const semTeto = dados.semTetoNivel;
  const chaveXp = useChaveOperacao();
  const nivelMax = nivelMaximo(semTeto);
  const xpMax = xpMaximo(semTeto);
  const [xpAtual, setXpAtual] = useState<number | null>(dados.xp ?? jogador.xp ?? null);
  const [xpModo, setXpModo] = useState<"definir_nivel" | "definir_xp" | "adicionar" | "remover">("definir_nivel");
  const [xpValor, setXpValor] = useState("");
  const [xpMotivo, setXpMotivo] = useState("Ajuste da staff na ficha");
  const [salvandoXp, setSalvandoXp] = useState(false);

  // ---------- Vitais & Status ----------
  const hpMaxEfetivo = ovInicial.hpMax ?? cartao.vitais.hpMax ?? ficha.hp_max ?? null;
  const chakraMaxEfetivo = ovInicial.chakraMax ?? cartao.vitais.chakraMax ?? ficha.chakra_max ?? null;
  const escudoMaxEfetivo = ovInicial.escudoMax ?? cartao.vitais.escudoMax ?? ficha.escudo_max ?? null;

  const [hpMaxStr, setHpMaxStr] = useState(ovInicial.hpMax != null ? String(ovInicial.hpMax) : "");
  const [hpAtualStr, setHpAtualStr] = useState(ovInicial.hpAtual != null ? String(ovInicial.hpAtual) : "");
  const [chakraMaxStr, setChakraMaxStr] = useState(ovInicial.chakraMax != null ? String(ovInicial.chakraMax) : "");
  const [chakraAtualStr, setChakraAtualStr] = useState(ovInicial.chakraAtual != null ? String(ovInicial.chakraAtual) : "");
  const [escudoMaxStr, setEscudoMaxStr] = useState(ovInicial.escudoMax != null ? String(ovInicial.escudoMax) : "");
  const [escudoAtualStr, setEscudoAtualStr] = useState(ovInicial.escudoAtual != null ? String(ovInicial.escudoAtual) : "");

  const [statusTexto, setStatusTexto] = useState(ovInicial.statusTexto ?? "");
  const [statusTags, setStatusTags] = useState<string[]>(ovInicial.statusTags ?? []);
  const [novaStatusTag, setNovaStatusTag] = useState("");

  // ---------- Atributos, Especialidades & Elementos ----------
  const [atributosOv, setAtributosOv] = useState<Partial<Record<AtributoId, number | null>>>(
    ovInicial.atributos ?? {},
  );

  const [espCustom, setEspCustom] = useState(Array.isArray(ovInicial.especialidades));
  const [especialidades, setEspecialidades] = useState<string[]>(
    ovInicial.especialidades ??
      (cartao.especialidades.length ? cartao.especialidades.map((e) => e.nome) : ficha.especialidade ? [ficha.especialidade] : []),
  );
  const [novaEsp, setNovaEsp] = useState("");

  const [elemsCustom, setElemsCustom] = useState(Array.isArray(ovInicial.elementos));
  const [elementos, setElementos] = useState<string[]>(
    ovInicial.elementos ?? cartao.elementos.map((e) => e.nome),
  );
  const [elemCatalogo, setElemCatalogo] = useState("");
  const [novoElem, setNovoElem] = useState("");

  // ---------- Características Especiais & Kekkei ----------
  const [especiaisCustom, setEspeciaisCustom] = useState(Array.isArray(ovInicial.especiais));
  const [especiais, setEspeciais] = useState<EspecialOverride[]>(
    ovInicial.especiais ?? coletarEspeciaisEfetivos(cartao, jogador.kekkei),
  );
  const [espCat, setEspCat] = useState<string>("Kekkei Genkai");
  const [espNome, setEspNome] = useState("");

  // ---------- Títulos, Conquistas e Benefícios ----------
  const [honrasCustom, setHonrasCustom] = useState(Array.isArray(ovInicial.honras));
  const [honras, setHonras] = useState<HonraOverride[]>(
    ovInicial.honras ?? coletarHonrasEfetivas(cartao),
  );
  const [honraTipo, setHonraTipo] = useState<TipoHonra>("beneficio");
  const [honraNome, setHonraNome] = useState("");

  // ---------- Missões, Equipe & Observação ----------
  const [equipe, setEquipe] = useState(ficha.equipe ?? "");
  const [observacao, setObservacao] = useState(ficha.observacao ?? "");
  const [misS, setMisS] = useState(ficha.missoes_s);
  const [misA, setMisA] = useState(ficha.missoes_a);
  const [misB, setMisB] = useState(ficha.missoes_b);
  const [misC, setMisC] = useState(ficha.missoes_c);
  const [misD, setMisD] = useState(ficha.missoes_d);

  // Sugestões da categoria selecionada em Características Especiais
  const sugestoesEspecialCat = useMemo(() => {
    switch (espCat) {
      case "Sennin": return sugestoes.sennin;
      case "Técnica especial": return sugestoes.tecnicasEspeciais;
      case "Kekkei Genkai": return sugestoes.kekkeiGenkai;
      case "Jinchuuriki": return sugestoes.jinchuuriki;
      case "Dōjutsu": return sugestoes.dojutsu;
      case "Reencarnação": return sugestoes.reencarnacoes;
      case "Transformação": return sugestoes.transformacoes;
      default: return [];
    }
  }, [espCat, sugestoes]);

  const sugestoesHonra = useMemo(() => {
    if (honraTipo === "beneficio") return sugestoes.beneficios;
    if (honraTipo === "conquista") return sugestoes.conquistas;
    return [];
  }, [honraTipo, sugestoes]);

  const parseIntOpcional = (valor: string, min = 0): number | null => {
    const t = valor.trim();
    if (!t) return null;
    const n = Number(t);
    if (!Number.isFinite(n)) return null;
    return Math.max(min, Math.min(9_999_999, Math.trunc(n)));
  };

  // Monta o objeto StaffFichaOverrides apenas com as seções personalizadas pela staff
  const construirOverrides = (): StaffFichaOverrides => {
    const ov: StaffFichaOverrides = {};
    if (nomeCustom && nome.trim()) ov.nome = nome.trim();
    if (vilaCustom && vila.trim()) {
      ov.vila = vila.trim();
      if (kanjiVila.trim()) ov.kanjiVila = kanjiVila.trim();
    }
    if (renegadoModo !== "auto") ov.renegado = renegadoModo === "sim";
    if (patenteCustom && patente.trim()) ov.patente = patente.trim();
    if (clasCustom) {
      // O clã do spin vem do banco: não vira clã da staff. Se a staff o removeu, fica oculto.
      const spinNaLista = Boolean(claSpin && clas.some((c) => chaveCla(c) === chaveCla(claSpin)));
      ov.clas = claSpin ? clas.filter((c) => chaveCla(c) !== chaveCla(claSpin)) : clas;
      if (claSpin && !spinNaLista) ov.claSpinOculto = claSpin;
    }
    if (racasCustom) ov.racas = racas;
    if (afiliacoesCustom) ov.afiliacoes = afiliacoes;
    if (lbModo === "nenhum") {
      ov.limitBreak = { ativo: false };
    } else if (lbModo === "custom" && lbNome.trim() && lbSelo.trim()) {
      const lb: LimitBreakOverride = { ativo: true, nome: lbNome.trim(), selo: lbSelo.trim() };
      ov.limitBreak = lb;
    }

    const hpMaxN = parseIntOpcional(hpMaxStr, 1);
    const hpAtualN = parseIntOpcional(hpAtualStr, 0);
    const ckMaxN = parseIntOpcional(chakraMaxStr, 0);
    const ckAtualN = parseIntOpcional(chakraAtualStr, 0);
    const esMaxN = parseIntOpcional(escudoMaxStr, 0);
    const esAtualN = parseIntOpcional(escudoAtualStr, 0);
    // O valor atual nunca passa do máximo (digitado ou automático).
    const teto = (atual: number | null, max: number | null | undefined) =>
      atual === null ? null : typeof max === "number" ? Math.min(atual, max) : atual;
    if (hpMaxN !== null) ov.hpMax = hpMaxN;
    if (hpAtualN !== null) ov.hpAtual = teto(hpAtualN, hpMaxN ?? hpMaxEfetivo) ?? undefined;
    if (ckMaxN !== null) ov.chakraMax = ckMaxN;
    if (ckAtualN !== null) ov.chakraAtual = teto(ckAtualN, ckMaxN ?? chakraMaxEfetivo) ?? undefined;
    if (esMaxN !== null) ov.escudoMax = esMaxN;
    if (esAtualN !== null) ov.escudoAtual = teto(esAtualN, esMaxN) ?? undefined;
    if (statusTexto.trim()) ov.statusTexto = statusTexto.trim();
    if (statusTags.length > 0) ov.statusTags = statusTags;

    const atrLimpos: Partial<Record<AtributoId, number>> = {};
    for (const id of ATRIBUTOS_IDS) {
      const v = atributosOv[id];
      if (typeof v === "number" && Number.isFinite(v)) atrLimpos[id] = v;
    }
    if (Object.keys(atrLimpos).length > 0) ov.atributos = atrLimpos;

    if (espCustom) ov.especialidades = especialidades;
    if (elemsCustom) ov.elementos = elementos;
    if (especiaisCustom) ov.especiais = especiais;
    if (honrasCustom) ov.honras = honras;
    return ov;
  };

  const qtdPersonalizacoes = useMemo(() => {
    let n = 0;
    if (nomeCustom) n++;
    if (vilaCustom) n++;
    if (renegadoModo !== "auto") n++;
    if (patenteCustom) n++;
    if (clasCustom) n++;
    if (racasCustom) n++;
    if (afiliacoesCustom) n++;
    if (lbModo !== "auto") n++;
    if (hpMaxStr.trim() || hpAtualStr.trim() || chakraMaxStr.trim() || chakraAtualStr.trim() || escudoMaxStr.trim() || escudoAtualStr.trim()) n++;
    if (statusTexto.trim() || statusTags.length > 0) n++;
    if (Object.values(atributosOv).some((v) => typeof v === "number")) n++;
    if (espCustom) n++;
    if (elemsCustom) n++;
    if (especiaisCustom) n++;
    if (honrasCustom) n++;
    return n;
  }, [
    afiliacoesCustom, atributosOv, chakraAtualStr, chakraMaxStr, clasCustom, elemsCustom,
    escudoAtualStr, escudoMaxStr, espCustom, especiaisCustom, honrasCustom, hpAtualStr,
    hpMaxStr, lbModo, nomeCustom, patenteCustom, racasCustom, renegadoModo, statusTags.length,
    statusTexto, vilaCustom,
  ]);

  const aplicarXp = async () => {
    const n = Number(xpValor);
    if (!xpValor.trim() || !Number.isInteger(n) || n < 0) {
      onToast("Digite um número inteiro válido para XP/nível.", { erro: true });
      return;
    }
    if ((xpModo === "adicionar" || xpModo === "remover") && n === 0) {
      onToast("Use um valor maior que zero.", { erro: true });
      return;
    }
    if ((xpModo === "adicionar" || xpModo === "remover") && n > 2_000_000) {
      onToast("O limite é 2.000.000 de XP por vez.", { erro: true });
      return;
    }
    if (xpModo === "definir_nivel" && n > nivelMax) {
      onToast(`O nível vai de 0 a ${nivelMax}.`, { erro: true });
      return;
    }
    if (xpModo === "definir_xp" && n > xpMax) {
      onToast(`O XP máximo é ${formatarRyo(xpMax)}.`, { erro: true });
      return;
    }
    if (xpMotivo.trim().length < 3) {
      onToast("Informe um motivo com pelo menos 3 caracteres.", { erro: true });
      return;
    }
    setSalvandoXp(true);
    try {
      const r = await ajustarXpFichaAction({
        jogadorId: jogador.id,
        modo: xpModo,
        valor: n,
        motivo: xpMotivo.trim(),
        chave: chaveXp.para(jogador.id, xpModo, n, xpMotivo.trim()),
      });
      if (!r.ok) {
        onToast(r.mensagem, { erro: true });
        return;
      }
      chaveXp.concluir();
      setXpAtual(r.data.xp);
      setXpValor("");
      onToast(`XP atualizado: Nv. ${r.data.nivel} (${formatarRyo(r.data.xp)} XP).`);
      onSalvo();
    } catch {
      onToast("Não foi possível atualizar o XP agora.", { erro: true });
    } finally {
      setSalvandoXp(false);
    }
  };

  const restaurarTudo = () => {
    if (!window.confirm("Restaurar TODAS as personalizações da staff para o modo automático (Discord)? Você ainda precisará clicar em Salvar.")) return;
    setNomeCustom(false);
    setNome(cartao.nome ?? jogador.nome);
    setPatenteCustom(false);
    setVilaCustom(false);
    setRenegadoModo("auto");
    setClasCustom(false);
    setRacasCustom(false);
    setAfiliacoesCustom(false);
    setLbModo("auto");
    setHpMaxStr("");
    setHpAtualStr("");
    setChakraMaxStr("");
    setChakraAtualStr("");
    setEscudoMaxStr("");
    setEscudoAtualStr("");
    setStatusTexto("");
    setStatusTags([]);
    setAtributosOv({});
    setEspCustom(false);
    setElemsCustom(false);
    setEspeciaisCustom(false);
    setHonrasCustom(false);
    onToast("Campos restaurados para automático. Clique em Salvar tudo para confirmar.");
  };

  const salvarTudo = async (e: FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    setSalvando(true);
    try {
      const overrides = construirOverrides();
      const vilaBase = (vilaCustom ? vila : ficha.vila).trim().slice(0, 30);
      const espDbMatch = (["Taijutsu", "Kenjutsu", "Ninjutsu", "Genjutsu"] as const).find((sp) =>
        especialidades.some((item) => norm(item) === norm(sp)),
      );
      const r = await salvarFichaCompletaAction({
        jogadorId: jogador.id,
        nomeNinja: nomeCustom && nome.trim().length >= 2 ? nome.trim().slice(0, 40) : null,
        vila: vilaBase.length >= 2 ? vilaBase : ficha.vila,
        kanjiVila: vilaCustom ? (kanjiVila.trim().slice(0, 4) || null) : ficha.kanji_vila,
        cla: clasCustom ? (clas[0]?.slice(0, 30) || null) : ficha.cla,
        rank: patenteCustom ? mapearRankDb(patente, ficha.rank) : (RANKS_DB as readonly string[]).includes(ficha.rank) ? (ficha.rank as (typeof RANKS_DB)[number]) : "Genin",
        especialidade: espCustom ? (espDbMatch ?? null) : (ficha.especialidade as "Taijutsu" | "Kenjutsu" | "Ninjutsu" | "Genjutsu" | null),
        elementos: elemsCustom ? mapearElementosDb(elementos) : mapearElementosDb(ficha.elementos),
        equipe: equipe.trim() || null,
        observacao: observacao.trim() || null,
        missoesS: misS,
        missoesA: misA,
        missoesB: misB,
        missoesC: misC,
        missoesD: misD,
        hpMaxBase: overrides.hpMax ?? null,
        chakraMaxBase: overrides.chakraMax ?? null,
        escudoMaxBase: overrides.escudoMax ?? null,
        overrides,
      });

      if (!r.ok) {
        onToast(r.mensagem, { erro: true });
        return;
      }

      onCartaoAtualizado(r.data.cartao);
      onSalvo();
      Sons.tocar("ui_sucesso");
      onToast("Ficha shinobi atualizada por completo!");
      onFechar();
    } catch {
      onToast("Não foi possível salvar a ficha. Tente novamente.", { erro: true });
    } finally {
      setSalvando(false);
    }
  };

  // Helpers de adição em listas
  const adicionarItemLista = (
    valor: string,
    lista: string[],
    setLista: (v: string[]) => void,
    marcarCustom: () => void,
  ) => {
    const limpo = valor.trim();
    if (!limpo) return;
    // Mesmos limites do schema do servidor (ficha-overrides.ts).
    const limite =
      setLista === setRacas || setLista === setAfiliacoes || setLista === setStatusTags ? 12 : 20;
    if (lista.length >= limite && !lista.some((x) => norm(x) === norm(limpo))) {
      onToast(`Limite de ${limite} itens nesta lista. Remova um antes de adicionar outro.`, { erro: true });
      return;
    }
    marcarCustom();
    if (!lista.some((x) => norm(x) === norm(limpo))) {
      setLista([...lista, limpo]);
    }
  };

  const removerItemLista = (
    item: string,
    lista: string[],
    setLista: (v: string[]) => void,
    marcarCustom: () => void,
  ) => {
    marcarCustom();
    setLista(lista.filter((x) => x !== item));
  };

  const totalMissoes = misS + misA + misB + misC + misD;

  // Detecta alterações não salvas comparando com o estado em que o editor abriu.
  const assinatura = JSON.stringify([
    construirOverrides(), equipe, observacao, misS, misA, misB, misC, misD,
  ]);
  const [assinaturaInicial] = useState(assinatura);
  const temAlteracoes = assinatura !== assinaturaInicial;
  const podeFechar = useCallback(() => {
    if (salvando) return false;
    return !temAlteracoes || window.confirm("Descartar as alterações que ainda não foram salvas?");
  }, [salvando, temAlteracoes]);
  const fecharSeguro = () => {
    if (podeFechar()) onFechar();
  };
  useEffect(() => {
    registrarGuardaFechar?.(podeFechar);
    return () => registrarGuardaFechar?.(null);
  }, [podeFechar, registrarGuardaFechar]);

  // Mantém a aba ativa visível na faixa de abas com rolagem (celular).
  return (
    <form
      className="fse-root"
      onSubmit={(e) => void salvarTudo(e)}
      onKeyDown={(e) => {
        // Enter num campo não salva a ficha inteira; só o botão "Salvar tudo" salva.
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
    >
      <header className="fse-head">
        <div className="fse-head-info">
          <div className="fse-eyebrow">Modo Staff · Edição Completa</div>
          <h2 id="h-edit-ficha" className="fse-title">
            <NarutoText>{`Editar ficha de ${nome || jogador.nome}`}</NarutoText>
          </h2>
        </div>
        <button type="button" className="fse-close" aria-label="Fechar editor" onClick={fecharSeguro}>
          ✕
        </button>
      </header>

      <nav className="fse-tabs" role="tablist" aria-label="Seções da ficha">
        {ABAS.map((item) => {
          const ativa = aba === item.id;
          const temMod =
            (item.id === "identidade" && (nomeCustom || vilaCustom || patenteCustom || clasCustom || racasCustom || afiliacoesCustom || lbModo !== "auto" || renegadoModo !== "auto")) ||
            (item.id === "vitais" && Boolean(hpMaxStr || hpAtualStr || chakraMaxStr || chakraAtualStr || escudoMaxStr || escudoAtualStr || statusTexto || statusTags.length)) ||
            (item.id === "atributos" && (espCustom || elemsCustom || Object.values(atributosOv).some((v) => typeof v === "number"))) ||
            (item.id === "especiais" && especiaisCustom) ||
            (item.id === "beneficios" && honrasCustom);
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={ativa}
              className="fse-tab"
              onClick={() => setAba(item.id)}
            >
              <span>{item.rotulo}</span>
              {temMod ? (
                <span className="fse-tab-dot" title="Personalizado pela Staff">
                  <span className="sr-only"> (personalizado pela Staff)</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="fse-body">
        {migrationPendente ? (
          <div className="fse-aviso-mig" role="status">
            <strong>Atenção:</strong> a migration <code>20261206000043_staff_edicao_completa_ficha.sql</code> ainda
            não foi aplicada no Supabase. Aplique-a no SQL Editor do Supabase para persistir todas as
            personalizações avançadas da ficha.
          </div>
        ) : null}

        {/* ==================== ABA 1: IDENTIDADE & XP ==================== */}
        {aba === "identidade" ? (
          <>
            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Nome e Patente
                  <span className={`fse-badge ${nomeCustom || patenteCustom ? "is-custom" : "is-auto"}`}>
                    {nomeCustom || patenteCustom ? "Staff" : "Auto"}
                  </span>
                </h3>
                {(nomeCustom || patenteCustom) ? (
                  <button
                    type="button"
                    className="fse-auto-btn"
                    onClick={() => {
                      setNomeCustom(false);
                      setNome(cartao.nome ?? jogador.nome);
                      setPatenteCustom(false);
                      setPatente(cartao.progresso.patente ?? ficha.rank);
                    }}
                  >
                    Voltar ao automático
                  </button>
                ) : null}
              </div>

              <div className="fse-grid2">
                <label className="fse-field">
                  Nome exibido do ninja
                  <input
                    value={nome}
                    maxLength={40}
                    onChange={(e) => {
                      setNome(e.target.value);
                      setNomeCustom(true);
                    }}
                  />
                </label>

                <label className="fse-field">
                  Patente (texto livre ou do catálogo)
                  <input
                    value={patente}
                    maxLength={60}
                    list="fse-patentes-list"
                    onChange={(e) => {
                      setPatente(e.target.value);
                      setPatenteCustom(true);
                    }}
                  />
                  <datalist id="fse-patentes-list">
                    {[...new Set([...sugestoes.patentes, ...RANKS_DB])].map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </label>
              </div>

              {sugestoes.patentes.length > 0 ? (
                <div className="fse-presets">
                  {sugestoes.patentes.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="fse-pill-btn"
                      aria-pressed={patenteCustom && norm(patente) === norm(p)}
                      onClick={() => {
                        setPatente(p);
                        setPatenteCustom(true);
                      }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              ) : null}
            </section>

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Vila, Kanji e Renegado
                  <span className={`fse-badge ${vilaCustom || renegadoModo !== "auto" ? "is-custom" : "is-auto"}`}>
                    {vilaCustom || renegadoModo !== "auto" ? "Staff" : "Auto"}
                  </span>
                </h3>
                {(vilaCustom || renegadoModo !== "auto") ? (
                  <button
                    type="button"
                    className="fse-auto-btn"
                    onClick={() => {
                      setVilaCustom(false);
                      setVila(cartao.identidade.vilas[0]?.nome ?? ficha.vila);
                      setKanjiVila(ficha.kanji_vila ?? "");
                      setRenegadoModo("auto");
                    }}
                  >
                    Voltar ao automático
                  </button>
                ) : null}
              </div>

              <div className="fse-grid3">
                <label className="fse-field">
                  Vila
                  <input
                    value={vila}
                    maxLength={40}
                    onChange={(e) => {
                      setVila(e.target.value);
                      setVilaCustom(true);
                    }}
                  />
                </label>
                <label className="fse-field">
                  Kanji da vila
                  <input
                    value={kanjiVila}
                    maxLength={4}
                    placeholder="Ex.: 葉"
                    onChange={(e) => {
                      setKanjiVila(e.target.value);
                      setVilaCustom(true);
                    }}
                  />
                </label>
                <label className="fse-field">
                  Selo Renegado
                  <select
                    value={renegadoModo}
                    onChange={(e) => setRenegadoModo(e.target.value as "auto" | "sim" | "nao")}
                  >
                    <option value="auto">Automático</option>
                    <option value="sim">Sim (Renegado)</option>
                    <option value="nao">Não</option>
                  </select>
                </label>
              </div>

              <div className="vila-simb-grid">
                {VILAS_INFO.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="vila-simb-btn"
                    aria-pressed={inferirSimboloVila(vila) === v.id}
                    onClick={() => {
                      setVila(v.nome);
                      setKanjiVila(v.kanji);
                      setVilaCustom(true);
                    }}
                  >
                    <VilaIcone simbolo={v.id} />
                    <span>{v.nome}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Clã(s)
                  <span className={`fse-badge ${clasCustom ? "is-custom" : "is-auto"}`}>
                    {clasCustom ? "Staff" : "Auto"}
                  </span>
                </h3>
                {clasCustom ? (
                  <button
                    type="button"
                    className="fse-auto-btn"
                    onClick={() => {
                      setClasCustom(false);
                      setClas(cartao.identidade.clas.map((c) => c.nome));
                    }}
                  >
                    Voltar ao automático
                  </button>
                ) : null}
              </div>

              <div className="fse-chips">
                {clas.length ? (
                  clas.map((c) => (
                    <span className="fse-chip" key={c}>
                      <span>{c}</span>
                      <button
                        type="button"
                        className="fse-chip-rm"
                        aria-label={`Remover clã ${c}`}
                        onClick={() => removerItemLista(c, clas, setClas, () => setClasCustom(true))}
                      >
                        ×
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="note-s">Nenhum clã definido.</span>
                )}
              </div>

              <div className="fse-add-row">
                <select
                  aria-label="Escolher clã do catálogo"
                  value={claCatalogo}
                  onChange={(e) => {
                    const v = e.target.value;
                    setClaCatalogo("");
                    if (v) adicionarItemLista(v, clas, setClas, () => setClasCustom(true));
                  }}
                >
                  <option value="">+ Escolher clã ({sugestoes.clas.length})</option>
                  {sugestoes.clas.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  value={novoCla}
                  maxLength={60}
                  aria-label="Novo clã"
                  placeholder="Ou digite um clã personalizado..."
                  onChange={(e) => setNovoCla(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      adicionarItemLista(novoCla, clas, setClas, () => setClasCustom(true));
                      setNovoCla("");
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    adicionarItemLista(novoCla, clas, setClas, () => setClasCustom(true));
                    setNovoCla("");
                  }}
                >
                  Adicionar
                </button>
              </div>
            </section>

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Raça, Afiliação e Limit Break
                  <span className={`fse-badge ${racasCustom || afiliacoesCustom || lbModo !== "auto" ? "is-custom" : "is-auto"}`}>
                    {racasCustom || afiliacoesCustom || lbModo !== "auto" ? "Staff" : "Auto"}
                  </span>
                </h3>
              </div>

              <div className="fse-grid2">
                <div style={{ display: "grid", gap: 8 }}>
                  <div className="fse-sec-head">
                    <strong style={{ fontSize: "0.86rem" }}>Raça(s)</strong>
                    {racasCustom ? (
                      <button
                        type="button"
                        className="fse-auto-btn"
                        onClick={() => {
                          setRacasCustom(false);
                          setRacas(cartao.identidade.racas.map((r) => r.nome));
                        }}
                      >
                        Auto
                      </button>
                    ) : null}
                  </div>
                  <div className="fse-chips">
                    {racas.length ? racas.map((r) => (
                      <span className="fse-chip" key={r}>
                        <span>{r}</span>
                        <button
                          type="button"
                          className="fse-chip-rm"
                          aria-label={`Remover raça ${r}`}
                          onClick={() => removerItemLista(r, racas, setRacas, () => setRacasCustom(true))}
                        >
                          ×
                        </button>
                      </span>
                    )) : <span className="note-s">Nenhuma raça.</span>}
                  </div>
                  <div className="fse-add-row">
                    <input
                      value={novaRaca}
                      maxLength={60}
                      list="fse-racas-list"
                      aria-label="Nova raça"
                  placeholder="Ex.: Humano, Otsutsuki..."
                      onChange={(e) => setNovaRaca(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          adicionarItemLista(novaRaca, racas, setRacas, () => setRacasCustom(true));
                          setNovaRaca("");
                        }
                      }}
                    />
                    <datalist id="fse-racas-list">
                      {sugestoes.racas.map((r) => <option key={r} value={r} />)}
                    </datalist>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        adicionarItemLista(novaRaca, racas, setRacas, () => setRacasCustom(true));
                        setNovaRaca("");
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  <div className="fse-sec-head">
                    <strong style={{ fontSize: "0.86rem" }}>Afiliação(ões)</strong>
                    {afiliacoesCustom ? (
                      <button
                        type="button"
                        className="fse-auto-btn"
                        onClick={() => {
                          setAfiliacoesCustom(false);
                          setAfiliacoes(cartao.identidade.afiliacoes.map((a) => a.nome));
                        }}
                      >
                        Auto
                      </button>
                    ) : null}
                  </div>
                  <div className="fse-chips">
                    {afiliacoes.length ? afiliacoes.map((a) => (
                      <span className="fse-chip" key={a}>
                        <span>{a}</span>
                        <button
                          type="button"
                          className="fse-chip-rm"
                          aria-label={`Remover afiliação ${a}`}
                          onClick={() => removerItemLista(a, afiliacoes, setAfiliacoes, () => setAfiliacoesCustom(true))}
                        >
                          ×
                        </button>
                      </span>
                    )) : <span className="note-s">Nenhuma afiliação.</span>}
                  </div>
                  <div className="fse-add-row">
                    <input
                      value={novaAfiliacao}
                      maxLength={60}
                      list="fse-afil-list"
                      aria-label="Nova afiliação"
                  placeholder="Ex.: Akatsuki, ANBU..."
                      onChange={(e) => setNovaAfiliacao(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          adicionarItemLista(novaAfiliacao, afiliacoes, setAfiliacoes, () => setAfiliacoesCustom(true));
                          setNovaAfiliacao("");
                        }
                      }}
                    />
                    <datalist id="fse-afil-list">
                      {sugestoes.afiliacoes.map((a) => <option key={a} value={a} />)}
                    </datalist>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        adicionarItemLista(novaAfiliacao, afiliacoes, setAfiliacoes, () => setAfiliacoesCustom(true));
                        setNovaAfiliacao("");
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: "grid", gap: 8 }}>
                <strong style={{ fontSize: "0.86rem" }}>Limit Break</strong>
                <div className="fse-presets">
                  <button
                    type="button"
                    className="fse-pill-btn"
                    aria-pressed={lbModo === "auto"}
                    onClick={() => setLbModo("auto")}
                  >
                    Automático
                  </button>
                  <button
                    type="button"
                    className="fse-pill-btn"
                    aria-pressed={lbModo === "nenhum"}
                    onClick={() => setLbModo("nenhum")}
                  >
                    Nenhum (ocultar)
                  </button>
                  {LIMIT_BREAK_PRESETS.map((p) => (
                    <button
                      key={p.selo}
                      type="button"
                      className="fse-pill-btn"
                      aria-pressed={lbModo === "custom" && lbSelo === p.selo && lbNome === p.nome}
                      onClick={() => {
                        setLbModo("custom");
                        setLbNome(p.nome);
                        setLbSelo(p.selo);
                      }}
                    >
                      {p.selo} · {p.nome}
                    </button>
                  ))}
                </div>
                {lbModo === "custom" ? (
                  <div className="fse-grid2">
                    <label className="fse-field">
                      Nome do Limit Break
                      <input value={lbNome} maxLength={60} onChange={(e) => setLbNome(e.target.value)} />
                    </label>
                    <label className="fse-field">
                      Selo (ex.: LB I, LB II, UL)
                      <input value={lbSelo} maxLength={16} onChange={(e) => setLbSelo(e.target.value)} />
                    </label>
                  </div>
                ) : null}
              </div>
            </section>

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>Nível e XP (bot Iro)</h3>
                <span className="note-s">Salva direto no bot ao clicar em Aplicar XP</span>
              </div>
              {xpAtual !== null ? (
                <BarraNivel xp={xpAtual} semTeto={semTeto} />
              ) : (
                <p className="note-s">XP indisponível para este jogador no momento.</p>
              )}
              <div className="fse-grid3">
                <label className="fse-field">
                  Ação
                  <select value={xpModo} onChange={(e) => setXpModo(e.target.value as typeof xpModo)}>
                    <option value="definir_nivel">Definir nível</option>
                    <option value="definir_xp">Definir XP total</option>
                    <option value="adicionar">Adicionar XP</option>
                    <option value="remover">Remover XP</option>
                  </select>
                </label>
                <label className="fse-field">
                  {xpModo === "definir_nivel" ? "Novo nível" : "Quantidade de XP"}
                  <input
                    type="number"
                    min={0}
                    max={xpModo === "definir_nivel" ? nivelMax : xpModo === "definir_xp" ? xpMax : 2_000_000}
                    value={xpValor}
                    placeholder={xpModo === "definir_nivel" ? "Ex.: 50" : "Ex.: 10000"}
                    onChange={(e) => setXpValor(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (!salvandoXp && xpValor.trim()) void aplicarXp();
                      }
                    }}
                  />
                </label>
                <label className="fse-field">
                  Motivo (auditoria)
                  <input
                    value={xpMotivo}
                    maxLength={200}
                    onChange={(e) => setXpMotivo(e.target.value)}
                  />
                </label>
              </div>
              <div className="acts">
                <button
                  type="button"
                  className="btn sm"
                  disabled={salvandoXp || !xpValor.trim()}
                  onClick={() => void aplicarXp()}
                >
                  {salvandoXp ? "Aplicando XP..." : "Aplicar XP agora"}
                </button>
                {xpValor.trim() && Number.isInteger(Number(xpValor)) && Number(xpValor) >= 0 && xpAtual !== null ? (
                  <span className="note-s">
                    Prévia:{" "}
                    {xpModo === "definir_nivel"
                      ? `Nv. ${Math.min(nivelMax, Number(xpValor))} (${formatarRyo(xpParaNivel(Math.min(nivelMax, Number(xpValor))))} XP)`
                      : xpModo === "definir_xp"
                        ? `Nv. ${nivelPorXp(Number(xpValor), semTeto)}`
                        : xpModo === "adicionar"
                          ? `Nv. ${nivelPorXp(xpAtual + Number(xpValor), semTeto)}`
                          : `Nv. ${nivelPorXp(xpAtual - Number(xpValor), semTeto)}`}
                  </span>
                ) : null}
              </div>
            </section>
          </>
        ) : null}

        {/* ==================== ABA 2: VIDA, CHAKRA & STATUS ==================== */}
        {aba === "vitais" ? (
          <>
            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Vida (HP), Chakra e Escudo
                  <span className={`fse-badge ${hpMaxStr || hpAtualStr || chakraMaxStr || chakraAtualStr || escudoMaxStr || escudoAtualStr ? "is-custom" : "is-auto"}`}>
                    {hpMaxStr || hpAtualStr || chakraMaxStr || chakraAtualStr || escudoMaxStr || escudoAtualStr ? "Staff" : "Auto"}
                  </span>
                </h3>
                {(hpMaxStr || hpAtualStr || chakraMaxStr || chakraAtualStr || escudoMaxStr || escudoAtualStr) ? (
                  <button
                    type="button"
                    className="fse-auto-btn"
                    onClick={() => {
                      setHpMaxStr("");
                      setHpAtualStr("");
                      setChakraMaxStr("");
                      setChakraAtualStr("");
                      setEscudoMaxStr("");
                      setEscudoAtualStr("");
                    }}
                  >
                    Voltar vitais ao automático
                  </button>
                ) : null}
              </div>
              <p className="note-s" style={{ margin: 0 }}>
                Deixe em branco para usar o valor automático (cargo do Discord ou combate ativo).
                Atualmente exibido: HP máx {hpMaxEfetivo != null ? formatarRyo(hpMaxEfetivo) : "—"} · Chakra máx {chakraMaxEfetivo != null ? formatarRyo(chakraMaxEfetivo) : "—"}
                {escudoMaxEfetivo ? ` · Escudo ${formatarRyo(escudoMaxEfetivo)}` : ""}.
              </p>

              {sugestoes.vitaisPresets.length > 0 ? (
                <div style={{ display: "grid", gap: 6 }}>
                  <strong style={{ fontSize: "0.82rem" }}>Atalhos rápidos de HP / Chakra</strong>
                  <div className="fse-presets">
                    {sugestoes.vitaisPresets.map((preset) => (
                      <button
                        key={preset.nome}
                        type="button"
                        className="fse-pill-btn"
                        aria-pressed={hpMaxStr === String(preset.hp) && chakraMaxStr === String(preset.chakra)}
                        onClick={() => {
                          setHpMaxStr(String(preset.hp));
                          setHpAtualStr(String(preset.hp));
                          setChakraMaxStr(String(preset.chakra));
                          setChakraAtualStr(String(preset.chakra));
                        }}
                      >
                        {formatarRyo(preset.hp)} HP / {formatarRyo(preset.chakra)} CK
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="fse-grid2">
                <label className="fse-field">
                  HP Atual
                  <input
                    type="number"
                    min={0}
                    max={9999999}
                    value={hpAtualStr}
                    placeholder={hpMaxEfetivo != null ? `Auto (${hpMaxEfetivo})` : "Automático"}
                    onChange={(e) => setHpAtualStr(e.target.value)}
                  />
                </label>
                <label className="fse-field">
                  HP Máximo
                  <input
                    type="number"
                    min={1}
                    max={9999999}
                    value={hpMaxStr}
                    placeholder={hpMaxEfetivo != null ? `Auto (${hpMaxEfetivo})` : "Ex.: 32000"}
                    onChange={(e) => setHpMaxStr(e.target.value)}
                  />
                </label>
              </div>

              <div className="fse-grid2">
                <label className="fse-field">
                  Chakra Atual
                  <input
                    type="number"
                    min={0}
                    max={9999999}
                    value={chakraAtualStr}
                    placeholder={chakraMaxEfetivo != null ? `Auto (${chakraMaxEfetivo})` : "Automático"}
                    onChange={(e) => setChakraAtualStr(e.target.value)}
                  />
                </label>
                <label className="fse-field">
                  Chakra Máximo
                  <input
                    type="number"
                    min={0}
                    max={9999999}
                    value={chakraMaxStr}
                    placeholder={chakraMaxEfetivo != null ? `Auto (${chakraMaxEfetivo})` : "Ex.: 16000"}
                    onChange={(e) => setChakraMaxStr(e.target.value)}
                  />
                </label>
              </div>

              <div className="fse-grid2">
                <label className="fse-field">
                  Escudo Atual (opcional)
                  <input
                    type="number"
                    min={0}
                    max={9999999}
                    value={escudoAtualStr}
                    placeholder="0"
                    onChange={(e) => setEscudoAtualStr(e.target.value)}
                  />
                </label>
                <label className="fse-field">
                  Escudo Máximo (opcional)
                  <input
                    type="number"
                    min={0}
                    max={9999999}
                    value={escudoMaxStr}
                    placeholder="0"
                    onChange={(e) => setEscudoMaxStr(e.target.value)}
                  />
                </label>
              </div>

              <div className="acts">
                <button
                  type="button"
                  className="btn sec sm"
                  onClick={() => {
                    const hm = hpMaxStr.trim() || (hpMaxEfetivo != null ? String(hpMaxEfetivo) : "");
                    const cm = chakraMaxStr.trim() || (chakraMaxEfetivo != null ? String(chakraMaxEfetivo) : "");
                    if (hm) setHpAtualStr(hm);
                    if (cm) setChakraAtualStr(cm);
                  }}
                >
                  Encher HP e Chakra
                </button>
              </div>
            </section>

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Status do Ninja
                  <span className={`fse-badge ${statusTexto.trim() || statusTags.length ? "is-custom" : "is-auto"}`}>
                    {statusTexto.trim() || statusTags.length ? "Staff" : "Auto"}
                  </span>
                </h3>
                {(statusTexto.trim() || statusTags.length > 0) ? (
                  <button
                    type="button"
                    className="fse-auto-btn"
                    onClick={() => {
                      setStatusTexto("");
                      setStatusTags([]);
                    }}
                  >
                    Limpar status
                  </button>
                ) : null}
              </div>

              <label className="fse-field">
                Texto de status (exibido abaixo das barras de HP/Chakra)
                <input
                  value={statusTexto}
                  maxLength={80}
                  placeholder="Deixe vazio para automático (Fora de combate / Em combate)"
                  onChange={(e) => setStatusTexto(e.target.value)}
                />
              </label>

              <div className="fse-presets">
                {STATUS_PRESETS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className="fse-pill-btn"
                    aria-pressed={statusTexto === st}
                    onClick={() => setStatusTexto(st)}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div style={{ display: "grid", gap: 8 }}>
                <strong style={{ fontSize: "0.84rem" }}>Selos / Tags de status extras</strong>
                <div className="fse-chips">
                  {statusTags.length ? (
                    statusTags.map((tag) => (
                      <span className="fse-chip" key={tag}>
                        <span>{tag}</span>
                        <button
                          type="button"
                          className="fse-chip-rm"
                          aria-label={`Remover tag ${tag}`}
                          onClick={() => setStatusTags(statusTags.filter((t) => t !== tag))}
                        >
                          ×
                        </button>
                      </span>
                    ))
                  ) : (
                    <span className="note-s">Nenhuma tag extra de status.</span>
                  )}
                </div>
                <div className="fse-presets">
                  {STATUS_TAGS_PRESETS.map((tag) => {
                    const ativo = statusTags.some((t) => norm(t) === norm(tag));
                    return (
                      <button
                        key={tag}
                        type="button"
                        className="fse-pill-btn"
                        aria-pressed={ativo}
                        onClick={() =>
                          setStatusTags(
                            ativo
                              ? statusTags.filter((t) => norm(t) !== norm(tag))
                              : [...statusTags, tag],
                          )
                        }
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <div className="fse-add-row">
                  <input
                    value={novaStatusTag}
                    maxLength={40}
                    aria-label="Nova tag de status"
                  placeholder="Adicionar tag de status personalizada..."
                    onChange={(e) => setNovaStatusTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const v = novaStatusTag.trim();
                        if (v && !statusTags.some((t) => norm(t) === norm(v))) {
                          setStatusTags([...statusTags, v]);
                        }
                        setNovaStatusTag("");
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      const v = novaStatusTag.trim();
                      if (v && !statusTags.some((t) => norm(t) === norm(v))) {
                        setStatusTags([...statusTags, v]);
                      }
                      setNovaStatusTag("");
                    }}
                  >
                    Adicionar
                  </button>
                </div>
              </div>
            </section>
          </>
        ) : null}

        {/* ==================== ABA 3: ATRIBUTOS, ESPECIALIDADES & ELEMENTOS ==================== */}
        {aba === "atributos" ? (
          <>
            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Atributos do Radar (0 a 5)
                  <span className={`fse-badge ${Object.values(atributosOv).some((v) => typeof v === "number") ? "is-custom" : "is-auto"}`}>
                    {Object.values(atributosOv).some((v) => typeof v === "number") ? "Staff" : "Auto"}
                  </span>
                </h3>
                {Object.values(atributosOv).some((v) => typeof v === "number") ? (
                  <button
                    type="button"
                    className="fse-auto-btn"
                    onClick={() => setAtributosOv({})}
                  >
                    Restaurar todos ao automático
                  </button>
                ) : null}
              </div>
              <p className="note-s" style={{ margin: 0 }}>
                Escolha qualquer nota de 0 a 5 (aceita meios pontos como 3,5 ou 4,5). Clique em Auto em qualquer atributo para voltar ao cálculo pelos cargos.
              </p>

              <div className="fse-attr-grid">
                {ATRIBUTOS_META.map((meta) => {
                  const calc = cartao.progresso.atributos.find((a) => a.id === meta.id);
                  const custom = atributosOv[meta.id];
                  const ehCustom = typeof custom === "number";
                  const valorAtual = ehCustom ? custom : calc?.valor ?? null;
                  return (
                    <div key={meta.id} className={`fse-attr-card${ehCustom ? " is-custom" : ""}`}>
                      <div className="fse-attr-top">
                        <b>{meta.nome} {meta.kanji}</b>
                        <span className="fse-attr-val">
                          {valorAtual === null ? "—" : `${valorAtual}/5`}
                          {ehCustom ? " · Staff" : " · Auto"}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={5}
                        step={0.5}
                        aria-label={`Ajustar ${meta.nome}`}
                        value={valorAtual ?? 0}
                        onChange={(e) =>
                          setAtributosOv((prev) => ({ ...prev, [meta.id]: Number(e.target.value) }))
                        }
                      />
                      <div className="fse-attr-steps">
                        {[0, 1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            className="fse-step-btn"
                            aria-pressed={ehCustom && custom === n}
                            onClick={() =>
                              setAtributosOv((prev) => ({ ...prev, [meta.id]: n }))
                            }
                          >
                            {n}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="fse-auto-btn"
                          style={{ marginLeft: "auto" }}
                          onClick={() =>
                            setAtributosOv((prev) => {
                              const next = { ...prev };
                              delete next[meta.id];
                              return next;
                            })
                          }
                        >
                          Auto
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Especialidades
                  <span className={`fse-badge ${espCustom ? "is-custom" : "is-auto"}`}>
                    {espCustom ? "Staff" : "Auto"}
                  </span>
                </h3>
                {espCustom ? (
                  <button
                    type="button"
                    className="fse-auto-btn"
                    onClick={() => {
                      setEspCustom(false);
                      setEspecialidades(cartao.especialidades.map((e) => e.nome));
                    }}
                  >
                    Voltar ao automático
                  </button>
                ) : null}
              </div>

              <div className="fse-presets">
                {ESPECIALIDADES_OFICIAIS.map((sp) => {
                  const ativo = especialidades.some((e) => norm(e) === norm(sp));
                  return (
                    <button
                      key={sp}
                      type="button"
                      className="fse-pill-btn"
                      aria-pressed={ativo}
                      onClick={() => {
                        setEspCustom(true);
                        setEspecialidades(
                          ativo
                            ? especialidades.filter((e) => norm(e) !== norm(sp))
                            : [...especialidades, sp],
                        );
                      }}
                    >
                      {sp}
                    </button>
                  );
                })}
              </div>

              <div className="fse-chips">
                {especialidades.map((sp) => (
                  <span className="fse-chip" key={sp}>
                    <span>{sp}</span>
                    <button
                      type="button"
                      className="fse-chip-rm"
                      aria-label={`Remover especialidade ${sp}`}
                      onClick={() => removerItemLista(sp, especialidades, setEspecialidades, () => setEspCustom(true))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>

              <div className="fse-add-row">
                <input
                  value={novaEsp}
                  maxLength={60}
                  aria-label="Nova especialidade"
                  placeholder="Adicionar especialidade personalizada (ex.: Fuinjutsu, Sensorial)..."
                  onChange={(e) => setNovaEsp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      adicionarItemLista(novaEsp, especialidades, setEspecialidades, () => setEspCustom(true));
                      setNovaEsp("");
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    adicionarItemLista(novaEsp, especialidades, setEspecialidades, () => setEspCustom(true));
                    setNovaEsp("");
                  }}
                >
                  Adicionar
                </button>
              </div>
            </section>

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>
                  Elementos
                  <span className={`fse-badge ${elemsCustom ? "is-custom" : "is-auto"}`}>
                    {elemsCustom ? "Staff" : "Auto"}
                  </span>
                </h3>
                {elemsCustom ? (
                  <button
                    type="button"
                    className="fse-auto-btn"
                    onClick={() => {
                      setElemsCustom(false);
                      setElementos(cartao.elementos.map((e) => e.nome));
                    }}
                  >
                    Voltar ao automático
                  </button>
                ) : null}
              </div>

              <div className="fse-presets">
                {ELEMENTOS_BASICOS.map((el) => {
                  const ativo = elementos.some((x) => norm(x) === norm(el.nome));
                  return (
                    <button
                      key={el.id}
                      type="button"
                      className={`el-toggle-btn ${el.id}`}
                      aria-pressed={ativo}
                      onClick={() => {
                        setElemsCustom(true);
                        setElementos(
                          ativo
                            ? elementos.filter((x) => norm(x) !== norm(el.nome))
                            : [...elementos, el.nome],
                        );
                      }}
                    >
                      {el.kanji} {el.nome}
                    </button>
                  );
                })}
              </div>

              <div className="fse-chips">
                {elementos.length ? (
                  elementos.map((el) => (
                    <span className="fse-chip" key={el}>
                      <span>{el}</span>
                      <button
                        type="button"
                        className="fse-chip-rm"
                        aria-label={`Remover elemento ${el}`}
                        onClick={() => removerItemLista(el, elementos, setElementos, () => setElemsCustom(true))}
                      >
                        ×
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="note-s">Nenhum elemento selecionado.</span>
                )}
              </div>

              <div className="fse-add-row">
                <select
                  aria-label="Escolher elemento do catálogo"
                  value={elemCatalogo}
                  onChange={(e) => {
                    const v = e.target.value;
                    setElemCatalogo("");
                    if (v) adicionarItemLista(v, elementos, setElementos, () => setElemsCustom(true));
                  }}
                >
                  <option value="">+ Elemento do catálogo ({sugestoes.elementos.length})</option>
                  {sugestoes.elementos.map((el) => (
                    <option key={el} value={el}>
                      {el}
                    </option>
                  ))}
                </select>
                <input
                  value={novoElem}
                  maxLength={60}
                  aria-label="Novo elemento"
                  placeholder="Ou digite um elemento personalizado..."
                  onChange={(e) => setNovoElem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      adicionarItemLista(novoElem, elementos, setElementos, () => setElemsCustom(true));
                      setNovoElem("");
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    adicionarItemLista(novoElem, elementos, setElementos, () => setElemsCustom(true));
                    setNovoElem("");
                  }}
                >
                  Adicionar
                </button>
              </div>
            </section>
          </>
        ) : null}

        {/* ==================== ABA 4: CARACTERÍSTICAS ESPECIAIS & KEKKEI ==================== */}
        {aba === "especiais" ? (
          <section className="fse-sec">
            <div className="fse-sec-head">
              <h3>
                Características Especiais & Kekkei Genkai
                <span className={`fse-badge ${especiaisCustom ? "is-custom" : "is-auto"}`}>
                  {especiaisCustom ? "Staff" : "Auto"}
                </span>
              </h3>
              {especiaisCustom ? (
                <button
                  type="button"
                  className="fse-auto-btn"
                  onClick={() => {
                    setEspeciaisCustom(false);
                    setEspeciais(coletarEspeciaisEfetivos(cartao, jogador.kekkei));
                  }}
                >
                  Voltar ao automático
                </button>
              ) : null}
            </div>

            <p className="note-s" style={{ margin: 0 }}>
              Edite, remova ou adicione qualquer Sennin, Técnica especial, Kekkei Genkai, Jinchuuriki, Dōjutsu, Reencarnação ou Transformação.
            </p>

            <div className="fse-chips">
              {especiais.length ? (
                especiais.map((item, idx) => (
                  <span className="fse-chip" key={`${item.categoria}:${item.nome}:${idx}`}>
                    <small>{item.categoria}</small>
                    <span>{item.nome}</span>
                    <button
                      type="button"
                      className="fse-chip-rm"
                      aria-label={`Remover ${item.nome}`}
                      onClick={() => {
                        setEspeciaisCustom(true);
                        setEspeciais(especiais.filter((_, i) => i !== idx));
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))
              ) : (
                <span className="note-s">Nenhuma característica especial na ficha.</span>
              )}
            </div>

            <div className="fse-presets">
              {CATEGORIAS_ESPECIAIS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className="fse-pill-btn"
                  aria-pressed={espCat === cat}
                  onClick={() => setEspCat(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="fse-add-row">
              <select
                aria-label="Categoria da característica especial"
                value={espCat}
                onChange={(e) => setEspCat(e.target.value)}
              >
                {CATEGORIAS_ESPECIAIS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <input
                value={espNome}
                maxLength={100}
                aria-label="Nome da característica especial"
                  placeholder={`Nome (${espCat}) — ex.: Salmoura, Sharingan, Ki...`}
                onChange={(e) => setEspNome(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const limpo = espNome.trim();
                    if (limpo) {
                      setEspeciaisCustom(true);
                      if (!especiais.some((x) => norm(x.categoria) === norm(espCat) && norm(x.nome) === norm(limpo))) {
                        setEspeciais([...especiais, { categoria: espCat, nome: limpo }]);
                      }
                      setEspNome("");
                    }
                  }
                }}
              />
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  const limpo = espNome.trim();
                  if (!limpo) return;
                  setEspeciaisCustom(true);
                  if (!especiais.some((x) => norm(x.categoria) === norm(espCat) && norm(x.nome) === norm(limpo))) {
                    setEspeciais([...especiais, { categoria: espCat, nome: limpo }]);
                  }
                  setEspNome("");
                }}
              >
                Adicionar
              </button>
            </div>

            {sugestoesEspecialCat.length > 0 ? (
              <div style={{ display: "grid", gap: 6 }}>
                <strong style={{ fontSize: "0.8rem" }}>Sugestões de {espCat} do catálogo:</strong>
                <div className="fse-presets">
                  {sugestoesEspecialCat.map((s) => {
                    const jaTem = especiais.some((x) => norm(x.categoria) === norm(espCat) && norm(x.nome) === norm(s));
                    return (
                      <button
                        key={s}
                        type="button"
                        className="fse-pill-btn"
                        aria-pressed={jaTem}
                        onClick={() => {
                          setEspeciaisCustom(true);
                          if (jaTem) {
                            setEspeciais(especiais.filter((x) => !(norm(x.categoria) === norm(espCat) && norm(x.nome) === norm(s))));
                          } else {
                            setEspeciais([...especiais, { categoria: espCat, nome: s }]);
                          }
                        }}
                      >
                        {jaTem ? "✓ " : "+ "}
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* ==================== ABA 5: TÍTULOS, CONQUISTAS E BENEFÍCIOS ==================== */}
        {aba === "beneficios" ? (
          <section className="fse-sec">
            <div className="fse-sec-head">
              <h3>
                Títulos, Conquistas e Benefícios
                <span className={`fse-badge ${honrasCustom ? "is-custom" : "is-auto"}`}>
                  {honrasCustom ? "Staff" : "Auto"}
                </span>
              </h3>
              {honrasCustom ? (
                <button
                  type="button"
                  className="fse-auto-btn"
                  onClick={() => {
                    setHonrasCustom(false);
                    setHonras(coletarHonrasEfetivas(cartao));
                  }}
                >
                  Voltar ao automático
                </button>
              ) : null}
            </div>

            <div className="fse-chips">
              {honras.length ? (
                honras.map((item, idx) => (
                  <span className={`fse-chip tipo-${item.tipo}`} key={`${item.tipo}:${item.nome}:${idx}`}>
                    <small>
                      {item.tipo === "beneficio" ? "Benefício" : item.tipo === "conquista" ? "Conquista" : "Título"}
                    </small>
                    <span>{item.nome}</span>
                    <button
                      type="button"
                      className="fse-chip-rm"
                      aria-label={`Remover ${item.nome}`}
                      onClick={() => {
                        setHonrasCustom(true);
                        setHonras(honras.filter((_, i) => i !== idx));
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))
              ) : (
                <span className="note-s">Nenhum título, conquista ou benefício na ficha.</span>
              )}
            </div>

            <div className="fse-add-row">
              <select
                aria-label="Tipo"
                value={honraTipo}
                onChange={(e) => setHonraTipo(e.target.value as TipoHonra)}
              >
                <option value="beneficio">Benefício (益)</option>
                <option value="conquista">Conquista (賞)</option>
                <option value="titulo">Título (称)</option>
              </select>
              <input
                value={honraNome}
                maxLength={120}
                aria-label="Nome do benefício, conquista ou título"
                  placeholder="Ex.: VIP Shinobi, Vencedor do Torneio, Slot extra de Clã..."
                onChange={(e) => setHonraNome(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const limpo = honraNome.trim();
                    if (limpo) {
                      setHonrasCustom(true);
                      if (!honras.some((x) => x.tipo === honraTipo && norm(x.nome) === norm(limpo))) {
                        setHonras([...honras, { tipo: honraTipo, nome: limpo }]);
                      }
                      setHonraNome("");
                    }
                  }
                }}
              />
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  const limpo = honraNome.trim();
                  if (!limpo) return;
                  setHonrasCustom(true);
                  if (!honras.some((x) => x.tipo === honraTipo && norm(x.nome) === norm(limpo))) {
                    setHonras([...honras, { tipo: honraTipo, nome: limpo }]);
                  }
                  setHonraNome("");
                }}
              >
                Adicionar
              </button>
            </div>

            {sugestoesHonra.length > 0 ? (
              <div style={{ display: "grid", gap: 6 }}>
                <strong style={{ fontSize: "0.8rem" }}>Sugestões do catálogo:</strong>
                <div className="fse-presets">
                  {sugestoesHonra.map((s) => {
                    const jaTem = honras.some((x) => x.tipo === honraTipo && norm(x.nome) === norm(s));
                    return (
                      <button
                        key={s}
                        type="button"
                        className="fse-pill-btn"
                        aria-pressed={jaTem}
                        onClick={() => {
                          setHonrasCustom(true);
                          if (jaTem) {
                            setHonras(honras.filter((x) => !(x.tipo === honraTipo && norm(x.nome) === norm(s))));
                          } else {
                            setHonras([...honras, { tipo: honraTipo, nome: s }]);
                          }
                        }}
                      >
                        {jaTem ? "✓ " : "+ "}
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* ==================== ABA 6: MISSÕES, EQUIPE & OBSERVAÇÃO ==================== */}
        {aba === "missoes" ? (
          <>
            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>Missões por Rank</h3>
                <span className="fse-badge is-auto">Total: {formatarRyo(totalMissoes)}</span>
              </div>
              <div className="mis-grid">
                {(
                  [
                    ["S", misS, setMisS],
                    ["A", misA, setMisA],
                    ["B", misB, setMisB],
                    ["C", misC, setMisC],
                    ["D", misD, setMisD],
                  ] as const
                ).map(([rk, val, setVal]) => (
                  <label className="fse-field" key={rk}>
                    Rank {rk}
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={val}
                      onChange={(e) => setVal(Math.max(0, Math.min(9999, Number(e.target.value) || 0)))}
                    />
                  </label>
                ))}
              </div>
            </section>

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>Equipe e Observação</h3>
              </div>
              <label className="fse-field">
                Equipe / Esquadrão
                <input
                  value={equipe}
                  maxLength={40}
                  placeholder="Ex.: Time 7"
                  onChange={(e) => setEquipe(e.target.value)}
                />
              </label>
              <label className="fse-field">
                Observação na ficha
                <input
                  value={observacao}
                  maxLength={120}
                  placeholder="Nota visível na carteirinha do ninja..."
                  onChange={(e) => setObservacao(e.target.value)}
                />
              </label>
            </section>
          </>
        ) : null}

        {/* ==================== ABA 7: CARGOS DO DISCORD & FICHAS ==================== */}
        {aba === "cargos" ? (
          <>
            {podeEditarCargosDiscord ? (
              <EditorCapacidadesLoja
                key={jogador.id}
                jogadorId={jogador.id}
                kekkei={jogador.kekkei}
                onAtualizar={(atualizado) => {
                  onCartaoAtualizado(atualizado);
                }}
              />
            ) : (
              <section className="fse-sec">
                <p className="note-s" style={{ margin: 0 }}>
                  Alterações diretas de cargos no Discord e desbloqueios de fichas são restritas a ADM e DONO.
                  Todas as outras abas acima já permitem editar a ficha completa do jogador!
                </p>
              </section>
            )}

            <section className="fse-sec">
              <div className="fse-sec-head">
                <h3>Atalhos e Restauração</h3>
              </div>
              <div className="acts">
                {podeEditarCargosDiscord ? (
                  <>
                    <Link
                      href={`/admin/jogadores?j=${encodeURIComponent(jogador.id)}`}
                      className="btn sec sm"
                      onClick={onFechar}
                    >
                      Painel completo do jogador
                    </Link>
                    {cartao.vitais.combates[0] ? (
                      <Link
                        href={`/admin/combate?c=${cartao.vitais.combates[0].id}`}
                        className="btn sec sm"
                        onClick={onFechar}
                      >
                        Combate ativo
                      </Link>
                    ) : null}
                  </>
                ) : null}
                <button
                  type="button"
                  className="btn sec sm"
                  onClick={restaurarTudo}
                >
                  Restaurar tudo para automático (Discord)
                </button>
              </div>
            </section>
          </>
        ) : null}
      </div>

      <footer className="fse-foot">
        <span className="fse-foot-info">
          {qtdPersonalizacoes > 0
            ? `${qtdPersonalizacoes} ${qtdPersonalizacoes === 1 ? "seção personalizada" : "seções personalizadas"} pela Staff`
            : "Usando dados automáticos do Discord"}
        </span>
        <div className="acts">
          <button type="button" className="btn sec" disabled={salvando} onClick={fecharSeguro}>
            <NarutoText>Cancelar</NarutoText>
          </button>
          <button type="submit" className="btn" disabled={salvando}>
            <NarutoText>{salvando ? "Salvando..." : "Salvar tudo"}</NarutoText>
          </button>
        </div>
      </footer>
    </form>
  );
}
