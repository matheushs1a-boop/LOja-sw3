import "server-only";
import { createServiceSupabase } from "@/lib/supabase/server";
import {
  normalizarStaffFichaOverrides,
  temQualquerOverride,
  type AtributoId,
  type StaffFichaOverrides,
} from "@/lib/ficha-overrides";
import { supabaseBridgeDisponivel } from "../supabase-bridge";
import type { DiscordRoleCatalogItem } from "../types";
import { carregarConfigSistemaCargos, extrairCaracteristicasPersonagem } from "./catalog";
import { cargosPersonagem, getUnlockedResources } from "./permissions";
import { limparNomeCargo, resolverNomeExibicao, seloLimitBreak } from "./nomes";
import { calcularProgressao, resolverCaracteristicaExclusiva } from "./progressao";

type CargoNoCartao = { id: string; nome: string; original: string };

function apresentarCargos(cargos: DiscordRoleCatalogItem[]): CargoNoCartao[] {
  return cargos.map(({ discord_role_id, display_name }) => ({
    id: discord_role_id,
    nome: limparNomeCargo(display_name),
    original: display_name,
  }));
}

function normTexto(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function mapearListaComPreservacao(
  nomes: string[],
  existentes: CargoNoCartao[],
  prefixoId: string,
): CargoNoCartao[] {
  const porNome = new Map(existentes.map((c) => [normTexto(c.nome), c]));
  return nomes.map((nome, idx) => {
    const match = porNome.get(normTexto(nome));
    return match ? { ...match, nome } : { id: `${prefixoId}:${idx}:${nome}`, nome, original: nome };
  });
}

async function carregarNome(userId: string): Promise<string | null> {
  if (!supabaseBridgeDisponivel() || userId.startsWith("discord:")) return null;
  const service = createServiceSupabase();
  const completo = await service.from("profiles")
    .select("nome_ninja, cadastro_completo, discord_username, discord_nick, discord_global_name")
    .eq("id", userId).maybeSingle();
  // Sem a migration 0023 as colunas novas não existem: lê só o que já havia.
  const perfil = completo.error
    ? (await service.from("profiles").select("nome_ninja, discord_username").eq("id", userId).maybeSingle()).data
    : completo.data;
  if (!perfil) return null;
  const p = perfil as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" ? v : null);
  return resolverNomeExibicao({
    nomeNinja: texto(p.nome_ninja),
    cadastroCompleto: p.cadastro_completo === true,
    apelidoServidor: texto(p.discord_nick),
    nomeExibicaoDiscord: texto(p.discord_global_name),
    usuarioDiscord: texto(p.discord_username),
  });
}

export async function carregarCartaoPlayer(userId: string) {
  const [{ snapshot, resources, adminPolicy }, config, nome, vitaisBruto, girosKekkei, claSpin] = await Promise.all([
    getUnlockedResources(userId, { requireFreshSync: true }),
    carregarConfigSistemaCargos(),
    carregarNome(userId),
    carregarVitaisBruto(userId),
    carregarGiros(userId),
    carregarClaSpin(userId),
  ]);
  const cargos = cargosPersonagem(snapshot);
  const ajustes = snapshot.ajustesLocais ?? [];
  const titulosLocaisBase = ajustes.filter((a) => a.tipo === "titulo" && a.ativo).map((a) => a.alvo);
  const kekkeiLocais = ajustes.filter((a) => a.tipo === "kekkei" && a.ativo).map((a) => a.alvo);
  const kekkeiOcultos = ajustes.filter((a) => a.tipo === "kekkei" && !a.ativo).map((a) => a.alvo);
  const overrides = normalizarStaffFichaOverrides(vitaisBruto.ficha?.staff_overrides);
  const temOverrides = temQualquerOverride(overrides);

  const traits = extrairCaracteristicasPersonagem(cargos, config.hp_chakra_conflict_policy);
  const { clas, vilas, racas, hpChakra } = traits;
  const selecionar = (opcoes: DiscordRoleCatalogItem[]) => {
    const escolhido = resolverCaracteristicaExclusiva(opcoes);
    return apresentarCargos(escolhido ? [escolhido] : opcoes);
  };
  const progressoBase = calcularProgressao(cargos);
  const vitaisBase = montarVitais(vitaisBruto, hpChakra.maxHp, hpChakra.maxChakra, hpChakra.hasConflict);

  // Inconsistências de cargos: só a staff vê (o jogador vê o resultado resolvido).
  const avisosStaff: string[] = [];
  const nomes = (lista: DiscordRoleCatalogItem[]) => lista.map((c) => limparNomeCargo(c.display_name)).join(", ");
  if (progressoBase.patentes.length > 1 && !overrides.patente) {
    avisosStaff.push(progressoBase.patente
      ? `Patentes ao mesmo tempo: ${progressoBase.patentes.join(", ")}. Exibida a maior pela prioridade: ${progressoBase.patente}.`
      : `Patentes ao mesmo tempo sem prioridade configurada: ${progressoBase.patentes.join(", ")}.`);
  }
  for (const [campo, opcoes, ignorar] of [
    ["Clãs", clas, Array.isArray(overrides.clas)],
    ["Vilas", vilas, Boolean(overrides.vila)],
    ["Raças", racas, Array.isArray(overrides.racas)],
  ] as const) {
    if (ignorar || opcoes.length < 2) continue;
    const escolhido = resolverCaracteristicaExclusiva(opcoes);
    avisosStaff.push(escolhido
      ? `${campo} ao mesmo tempo: ${nomes(opcoes)}. Exibido pela prioridade: ${limparNomeCargo(escolhido.display_name)}.`
      : `${campo} ao mesmo tempo: ${nomes(opcoes)}. Exibidos todos até a staff definir a regra.`);
  }
  if (hpChakra.hasConflict && overrides.hpMax == null && overrides.chakraMax == null) {
    avisosStaff.push(`Vários cargos de HP/Chakra (${hpChakra.conflictingRoles.length}). Regra aplicada: ${hpChakra.policyApplied}.`);
  }

  const doTipo = (tipo: string) => cargos.filter((c) => c.functional_category === tipo && !c.metadata?.hide_from_character_profile);

  const clasBase = selecionar(clas);
  const vilasBase = selecionar(vilas);
  const racasBase = selecionar(racas);
  const afiliacoesBase = apresentarCargos(traits.afiliacoes);
  const especialidadesBase = apresentarCargos(traits.especialidades);
  const elementosBase = apresentarCargos(traits.elementos);
  const conquistasBase = apresentarCargos(traits.conquistas);
  const beneficiosBase = apresentarCargos(traits.beneficios);
  const especiaisBase = [
    { nome: "Sennin", cargos: apresentarCargos(traits.sennin) },
    { nome: "Técnica especial", cargos: apresentarCargos([...traits.tecnicasEspeciais, ...traits.dojutsu.filter((c) => c.metadata.technique)]) },
    { nome: "Jinchuuriki", cargos: apresentarCargos(traits.jinchuuriki) },
    { nome: "Kekkei Genkai", cargos: apresentarCargos(doTipo("kekkei_genkai")) },
    { nome: "Dōjutsu", cargos: apresentarCargos(traits.dojutsu.filter((c) => !c.metadata.technique)) },
    { nome: "Reencarnação", cargos: apresentarCargos(traits.reencarnacoes) },
    { nome: "Transformação", cargos: apresentarCargos(doTipo("transformacao")) },
    { nome: "Outro", cargos: apresentarCargos(traits.outrosRelevantes.filter((c) => !["kekkei_genkai", "transformacao"].includes(c.functional_category))) },
  ].filter(({ cargos: itens }) => itens.length);

  // Aplica overrides de identidade, especialidades e elementos (preservando IDs de cargos para abrir fichas).
  const clasSemSpin = Array.isArray(overrides.clas)
    ? mapearListaComPreservacao(overrides.clas, clasBase, "staff:cla")
    : clasBase;
  // Clã do Spin de Clãs (0045): soma aos clãs do Discord/staff sem repetir.
  // Se a staff removeu esse clã na edição da ficha, ele só volta quando o spin sortear outro.
  const spinOculto = Boolean(claSpin && overrides.claSpinOculto && normTexto(overrides.claSpinOculto) === normTexto(claSpin));
  const clasFinal = claSpin && !spinOculto && !clasSemSpin.some((c) => normTexto(c.nome).replace(/^cla\s+/, "") === normTexto(claSpin))
    ? [...clasSemSpin, { id: `spin:cla:${claSpin}`, nome: claSpin, original: claSpin }]
    : clasSemSpin;
  const vilasFinal = overrides.vila
    ? mapearListaComPreservacao([overrides.vila], vilasBase, "staff:vila")
    : vilasBase;
  const racasFinal = Array.isArray(overrides.racas)
    ? mapearListaComPreservacao(overrides.racas, racasBase, "staff:raca")
    : racasBase;
  const afiliacoesFinal = Array.isArray(overrides.afiliacoes)
    ? mapearListaComPreservacao(overrides.afiliacoes, afiliacoesBase, "staff:afiliacao")
    : afiliacoesBase;
  const especialidadesFinal = Array.isArray(overrides.especialidades)
    ? mapearListaComPreservacao(overrides.especialidades, especialidadesBase, "staff:esp")
    : especialidadesBase;
  const elementosFinal = Array.isArray(overrides.elementos)
    ? mapearListaComPreservacao(overrides.elementos, elementosBase, "staff:elem")
    : elementosBase;

  const limitBreakFinal = overrides.limitBreak
    ? overrides.limitBreak.ativo
      ? { nome: overrides.limitBreak.nome, selo: overrides.limitBreak.selo }
      : null
    : progressoBase.limitBreak
      ? { nome: progressoBase.limitBreak.nome, selo: seloLimitBreak(progressoBase.limitBreak.nome) }
      : null;

  // Progressão e atributos com override individual por eixo.
  const espSet = Array.isArray(overrides.especialidades)
    ? new Set(overrides.especialidades.map(normTexto))
    : null;
  const atributosFinal = progressoBase.atributos.map((atr) => {
    const valStaff = overrides.atributos?.[atr.id as AtributoId];
    const espEfetiva = espSet ? espSet.has(normTexto(atr.nome)) : atr.especializado;
    if (typeof valStaff === "number" && Number.isFinite(valStaff)) {
      return {
        ...atr,
        valor: valStaff,
        especializado: espEfetiva,
        definidoPorStaff: true,
      };
    }
    return espSet ? { ...atr, especializado: espEfetiva } : atr;
  });
  const todosAtributosPreenchidos = atributosFinal.every((a) => a.valor !== null);
  const progresso = {
    ...progressoBase,
    patente: overrides.patente ?? progressoBase.patente,
    patentes: overrides.patente ? [overrides.patente] : progressoBase.patentes,
    progressaoIndefinida: todosAtributosPreenchidos ? false : progressoBase.progressaoIndefinida,
    atributos: atributosFinal,
  };

  // Vitais com override de HP, Chakra e Escudo (atuais e máximos).
  const vitais = {
    ...vitaisBase,
    hpMax: overrides.hpMax ?? vitaisBase.hpMax,
    chakraMax: overrides.chakraMax ?? vitaisBase.chakraMax,
    escudoMax: overrides.escudoMax ?? vitaisBase.escudoMax,
    hpAtualOverride: overrides.hpAtual ?? null,
    chakraAtualOverride: overrides.chakraAtual ?? null,
    escudoAtualOverride: overrides.escudoAtual ?? null,
    conflito: overrides.hpMax != null || overrides.chakraMax != null ? false : vitaisBase.conflito,
  };

  // Características especiais: quando editadas pela staff, agrupa por categoria preservando IDs quando existirem.
  const todosCargosEspeciaisBase = especiaisBase.flatMap((g) => g.cargos);
  const especiaisSobrescritos = Array.isArray(overrides.especiais);
  const especiaisFinal = especiaisSobrescritos
    ? agruparEspeciaisOverride(overrides.especiais!, todosCargosEspeciaisBase)
    : especiaisBase;

  // Títulos, conquistas e benefícios.
  const honrasSobrescritas = Array.isArray(overrides.honras);
  let conquistasFinal = conquistasBase;
  let beneficiosFinal = beneficiosBase;
  let titulosLocaisFinal = titulosLocaisBase;
  if (honrasSobrescritas) {
    const lista = overrides.honras!;
    conquistasFinal = mapearListaComPreservacao(
      lista.filter((h) => h.tipo === "conquista").map((h) => h.nome),
      conquistasBase,
      "staff:conquista",
    );
    beneficiosFinal = mapearListaComPreservacao(
      lista.filter((h) => h.tipo === "beneficio").map((h) => h.nome),
      beneficiosBase,
      "staff:beneficio",
    );
    titulosLocaisFinal = lista.filter((h) => h.tipo === "titulo").map((h) => h.nome);
  }

  const cartao = {
    jogadorId: userId,
    nome: overrides.nome ?? nome,
    fonteConfirmada:
      Boolean(snapshot.lastRoleSyncAt) && ["member", "not_member"].includes(snapshot.guildMembershipStatus) ||
      cargos.length > 0 ||
      temOverrides,
    progresso,
    identidade: {
      clas: clasFinal,
      vilas: vilasFinal,
      racas: racasFinal,
      afiliacoes: afiliacoesFinal,
    },
    kanjiVilaOverride: overrides.kanjiVila ?? null,
    renegadoOverride: typeof overrides.renegado === "boolean" ? overrides.renegado : null,
    especialidades: especialidadesFinal,
    elementos: elementosFinal,
    limitBreak: limitBreakFinal,
    // Só o que o jogador tem; grupos vazios saem da lista.
    especiais: especiaisFinal,
    especiaisSobrescritos,
    conquistas: conquistasFinal,
    beneficios: beneficiosFinal,
    recursos: resources.filter((r) => r.unlocked && r.resource_type !== "admin"),
    vitais,
    /** Foto do RG do bot (player_status.fotodorgshinobi); null = usa a do perfil. */
    fotoRg: vitaisBruto.bot?.foto ?? null,
    statusTexto: overrides.statusTexto ?? null,
    statusTags: overrides.statusTags ?? [],
    girosKekkei,
    claSpin,
    titulosLocais: titulosLocaisFinal,
    kekkeiLocais,
    kekkeiOcultos,
    overrides,
    avisosStaff: adminPolicy.isStaff ? avisosStaff : [],
  };
  // avisosStaff do cartão segue o dono da ficha; a versão completa é para quem confere o cargo de quem vê.
  return { cartao, avisosStaff, snapshot, traits, resources, adminPolicy };
}

function agruparEspeciaisOverride(
  itens: NonNullable<StaffFichaOverrides["especiais"]>,
  existentes: CargoNoCartao[],
): Array<{ nome: string; cargos: CargoNoCartao[] }> {
  const porNome = new Map(existentes.map((c) => [normTexto(c.nome), c]));
  const grupos = new Map<string, CargoNoCartao[]>();
  itens.forEach((item, idx) => {
    const lista = grupos.get(item.categoria) ?? [];
    const match = porNome.get(normTexto(item.nome));
    lista.push(
      match
        ? { ...match, nome: item.nome }
        : { id: `staff:esp:${idx}:${item.categoria}:${item.nome}`, nome: item.nome, original: item.nome },
    );
    grupos.set(item.categoria, lista);
  });
  return [...grupos.entries()].map(([nome, cargos]) => ({ nome, cargos }));
}

/** HP/Chakra e foto do bot Iro (player_status). Só leitura: o bot é a fonte da verdade. */
export type VitaisBot = {
  hp: number | null;
  hpMax: number | null;
  chakra: number | null;
  chakraMax: number | null;
  foto: string | null;
};

/** Número do bot ("42460", "-7850"); vazio, "NaN" ou texto = null. */
function numeroBotOuNulo(valor: unknown): number | null {
  const t = String(valor ?? "").trim();
  if (!/^-?[0-9]+([.,][0-9]+)?$/.test(t)) return null;
  const n = Math.round(Number(t.replace(",", ".")));
  return Number.isFinite(n) ? n : null;
}

function fotoValida(valor: unknown): string | null {
  const t = String(valor ?? "").trim();
  return /^https:\/\/[^\s"'<>]{8,1900}$/.test(t) ? t : null;
}

/** Lê HP, Chakra (atual e máximo) e a foto do RG no player_status do bot. */
export async function lerVitaisBot(userId: string): Promise<VitaisBot | null> {
  if (!supabaseBridgeDisponivel() || userId.startsWith("discord:")) return null;
  const service = createServiceSupabase();
  const { data: pf } = await service.from("profiles").select("discord_id").eq("id", userId).maybeSingle();
  if (!pf?.discord_id) return null;
  const { data: ps, error } = await service.from("player_status")
    .select("hp, hp_maximo, chakra, chakra_maximo, fotodorgshinobi")
    .eq("user_id", String(pf.discord_id)).maybeSingle();
  if (error || !ps) return null;
  const max = (v: unknown) => {
    const n = numeroBotOuNulo(v);
    return n !== null && n > 0 ? n : null;
  };
  const hpMax = max(ps.hp_maximo);
  const chakraMax = max(ps.chakra_maximo);
  return {
    // Atual só vale quando o bot tem o máximo (senão é resto de ficha antiga).
    hp: hpMax !== null ? numeroBotOuNulo(ps.hp) : null,
    hpMax,
    chakra: chakraMax !== null ? numeroBotOuNulo(ps.chakra) : null,
    chakraMax,
    foto: fotoValida(ps.fotodorgshinobi),
  };
}

type FichaVitaisRow = {
  hp_max?: number | null;
  chakra_max?: number | null;
  escudo_max?: number | null;
  staff_overrides?: unknown;
};

async function carregarVitaisBruto(userId: string) {
  if (!supabaseBridgeDisponivel() || userId.startsWith("discord:")) {
    return { ficha: null as FichaVitaisRow | null, participantes: [] as Array<Record<string, unknown>>, bot: null as VitaisBot | null };
  }
  const service = createServiceSupabase();
  const [fichaCompleta, participantes, bot] = await Promise.all([
    service.from("ninja_fichas").select("hp_max, chakra_max, escudo_max, staff_overrides").eq("jogador_id", userId).maybeSingle(),
    service.from("combate_participantes")
      .select("combate_id, hp, hp_max, chakra, chakra_max, escudo, escudo_max, combates!inner(boss_nome, status)")
      .eq("jogador_id", userId).eq("combates.status", "em_andamento").order("combate_id", { ascending: false }),
    lerVitaisBot(userId).catch(() => null),
  ]);
  // Fallback antes da migration 0043 (quando staff_overrides ainda não existe na tabela).
  const fichaData = fichaCompleta.error
    ? (await service.from("ninja_fichas").select("hp_max, chakra_max, escudo_max").eq("jogador_id", userId).maybeSingle()).data
    : fichaCompleta.data;
  return {
    ficha: (fichaData as FichaVitaisRow | null) ?? null,
    participantes: (participantes.data ?? []) as Array<Record<string, unknown>>,
    bot,
  };
}

function montarVitais(
  bruto: Awaited<ReturnType<typeof carregarVitaisBruto>>,
  hpCargo: number | null,
  chakraCargo: number | null,
  conflito: boolean,
) {
  const vitais = {
    hpMax: hpCargo,
    chakraMax: chakraCargo,
    escudoMax: bruto.ficha?.escudo_max != null && Number(bruto.ficha.escudo_max) > 0
      ? Number(bruto.ficha.escudo_max)
      : null as number | null,
    hpAtualOverride: null as number | null,
    chakraAtualOverride: null as number | null,
    escudoAtualOverride: null as number | null,
    /** HP/Chakra atuais do bot (player_status), fora de combate do site. */
    bot: bruto.bot ? { hp: bruto.bot.hp, chakra: bruto.bot.chakra } : null,
    conflito,
    atual: null as null | {
      hp: number; hpMax: number; chakra: number; chakraMax: number; escudo: number | null; escudoMax: number | null; combate: string;
    },
    combates: [] as Array<{
      id: number; nome: string; hp: number; hpMax: number; chakra: number; chakraMax: number; escudo: number | null; escudoMax: number | null;
    }>,
  };
  // Máximos do bot (player_status) valem mais que os dos cargos: o bot é a fonte da verdade.
  if (bruto.bot?.hpMax) vitais.hpMax = bruto.bot.hpMax;
  if (bruto.bot?.chakraMax) vitais.chakraMax = bruto.bot.chakraMax;
  if (bruto.bot?.hpMax || bruto.bot?.chakraMax) vitais.conflito = false;
  if (!conflito) {
    vitais.hpMax ??= bruto.ficha?.hp_max ?? null;
    vitais.chakraMax ??= bruto.ficha?.chakra_max ?? null;
  }
  for (const p of bruto.participantes) {
    const combatesRel = p.combates as { boss_nome?: string } | { boss_nome?: string }[] | null;
    const combate = Array.isArray(combatesRel) ? combatesRel[0] : combatesRel;
    if (!combate) continue;
    vitais.combates.push({
      id: Number(p.combate_id),
      nome: String(combate.boss_nome ?? ""),
      hp: Number(p.hp),
      hpMax: Number(p.hp_max),
      chakra: Number(p.chakra),
      chakraMax: Number(p.chakra_max),
      escudo: p.escudo == null ? null : Number(p.escudo),
      escudoMax: p.escudo_max == null ? null : Number(p.escudo_max),
    });
  }
  // Valor atual: o do combate em andamento mais recente (gravado no banco pelo
  // combate). A sincronização de cargos nunca mexe nesses números.
  const ultimo = vitais.combates[0];
  if (ultimo) {
    const { hp, hpMax, chakra, chakraMax, escudo, escudoMax, nome } = ultimo;
    vitais.atual = { hp, hpMax, chakra, chakraMax, escudo, escudoMax, combate: nome };
  }
  return vitais;
}

async function carregarGiros(userId: string): Promise<string[]> {
  if (!supabaseBridgeDisponivel() || userId.startsWith("discord:")) return [];
  const { data } = await createServiceSupabase().from("giros_jogador")
    .select("giro_opcoes(nome)").eq("jogador_id", userId).eq("tipo", "kekkei")
    .order("criado_em", { ascending: false });
  return [...new Set((data ?? []).flatMap(({ giro_opcoes }) => {
    const opcao = Array.isArray(giro_opcoes) ? giro_opcoes[0] : giro_opcoes;
    return opcao?.nome ? [String(opcao.nome)] : [];
  }))];
}

/** Clã sorteado no Spin de Clãs; null sem sorteio ou sem a migration 0045. */
async function carregarClaSpin(userId: string): Promise<string | null> {
  if (!supabaseBridgeDisponivel() || userId.startsWith("discord:")) return null;
  const { data, error } = await createServiceSupabase().from("spin_clas_jogador")
    .select("cla_nome").eq("jogador_id", userId).maybeSingle();
  if (error) return null;
  return typeof data?.cla_nome === "string" && data.cla_nome ? data.cla_nome : null;
}

export type CartaoPlayer = Awaited<ReturnType<typeof carregarCartaoPlayer>>["cartao"];
