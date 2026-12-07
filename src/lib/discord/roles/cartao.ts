import "server-only";
import { createServiceSupabase } from "@/lib/supabase/server";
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
  const [{ snapshot, resources, adminPolicy }, config, nome, vitaisBruto, girosKekkei] = await Promise.all([
    getUnlockedResources(userId, { requireFreshSync: true }),
    carregarConfigSistemaCargos(),
    carregarNome(userId),
    carregarVitaisBruto(userId),
    carregarGiros(userId),
  ]);
  const cargos = cargosPersonagem(snapshot);
  const ajustes = snapshot.ajustesLocais ?? [];
  const titulosLocais = ajustes.filter((a) => a.tipo === "titulo" && a.ativo).map((a) => a.alvo);
  const kekkeiLocais = ajustes.filter((a) => a.tipo === "kekkei" && a.ativo).map((a) => a.alvo);
  const kekkeiOcultos = ajustes.filter((a) => a.tipo === "kekkei" && !a.ativo).map((a) => a.alvo);
  const traits = extrairCaracteristicasPersonagem(cargos, config.hp_chakra_conflict_policy);
  const { clas, vilas, racas, hpChakra } = traits;
  const selecionar = (opcoes: DiscordRoleCatalogItem[]) => {
    const escolhido = resolverCaracteristicaExclusiva(opcoes);
    return apresentarCargos(escolhido ? [escolhido] : opcoes);
  };
  const progresso = calcularProgressao(cargos);
  const vitais = montarVitais(vitaisBruto, hpChakra.maxHp, hpChakra.maxChakra, hpChakra.hasConflict);

  // Inconsistências de cargos: só a staff vê (o jogador vê o resultado resolvido).
  const avisosStaff: string[] = [];
  const nomes = (lista: DiscordRoleCatalogItem[]) => lista.map((c) => limparNomeCargo(c.display_name)).join(", ");
  if (progresso.patentes.length > 1) {
    avisosStaff.push(progresso.patente
      ? `Patentes ao mesmo tempo: ${progresso.patentes.join(", ")}. Exibida a maior pela prioridade: ${progresso.patente}.`
      : `Patentes ao mesmo tempo sem prioridade configurada: ${progresso.patentes.join(", ")}.`);
  }
  for (const [campo, opcoes] of [["Clãs", clas], ["Vilas", vilas], ["Raças", racas]] as const) {
    if (opcoes.length < 2) continue;
    const escolhido = resolverCaracteristicaExclusiva(opcoes);
    avisosStaff.push(escolhido
      ? `${campo} ao mesmo tempo: ${nomes(opcoes)}. Exibido pela prioridade: ${limparNomeCargo(escolhido.display_name)}.`
      : `${campo} ao mesmo tempo: ${nomes(opcoes)}. Exibidos todos até a staff definir a regra.`);
  }
  if (hpChakra.hasConflict) {
    avisosStaff.push(`Vários cargos de HP/Chakra (${hpChakra.conflictingRoles.length}). Regra aplicada: ${hpChakra.policyApplied}.`);
  }

  const doTipo = (tipo: string) => cargos.filter((c) => c.functional_category === tipo && !c.metadata?.hide_from_character_profile);
  const cartao = {
    jogadorId: userId,
    nome,
    fonteConfirmada: Boolean(snapshot.lastRoleSyncAt) && ["member", "not_member"].includes(snapshot.guildMembershipStatus) || cargos.length > 0,
    progresso,
    identidade: {
      clas: selecionar(clas),
      vilas: selecionar(vilas),
      racas: selecionar(racas),
      afiliacoes: apresentarCargos(traits.afiliacoes),
    },
    especialidades: apresentarCargos(traits.especialidades),
    elementos: apresentarCargos(traits.elementos),
    limitBreak: progresso.limitBreak
      ? { nome: progresso.limitBreak.nome, selo: seloLimitBreak(progresso.limitBreak.nome) }
      : null,
    // Só o que o jogador tem; grupos vazios saem da lista.
    especiais: [
      { nome: "Sennin", cargos: apresentarCargos(traits.sennin) },
      { nome: "Técnica especial", cargos: apresentarCargos([...traits.tecnicasEspeciais, ...traits.dojutsu.filter((c) => c.metadata.technique)]) },
      { nome: "Jinchuuriki", cargos: apresentarCargos(traits.jinchuuriki) },
      { nome: "Kekkei Genkai", cargos: apresentarCargos(doTipo("kekkei_genkai")) },
      { nome: "Dōjutsu", cargos: apresentarCargos(traits.dojutsu.filter((c) => !c.metadata.technique)) },
      { nome: "Reencarnação", cargos: apresentarCargos(traits.reencarnacoes) },
      { nome: "Transformação", cargos: apresentarCargos(doTipo("transformacao")) },
      { nome: "Outro", cargos: apresentarCargos(traits.outrosRelevantes.filter((c) => !["kekkei_genkai", "transformacao"].includes(c.functional_category))) },
    ].filter(({ cargos: itens }) => itens.length),
    conquistas: apresentarCargos(traits.conquistas),
    beneficios: apresentarCargos(traits.beneficios),
    recursos: resources.filter((r) => r.unlocked && r.resource_type !== "admin"),
    vitais,
    girosKekkei,
    titulosLocais,
    kekkeiLocais,
    kekkeiOcultos,
    avisosStaff: adminPolicy.isStaff ? avisosStaff : [],
  };
  return { cartao, snapshot, traits, resources, adminPolicy };
}

async function carregarVitaisBruto(userId: string) {
  if (!supabaseBridgeDisponivel() || userId.startsWith("discord:")) {
    return { ficha: null as { hp_max?: number | null; chakra_max?: number | null } | null, participantes: [] as Array<Record<string, unknown>> };
  }
  const service = createServiceSupabase();
  const [ficha, participantes] = await Promise.all([
    service.from("ninja_fichas").select("hp_max, chakra_max").eq("jogador_id", userId).maybeSingle(),
    service.from("combate_participantes")
      .select("combate_id, hp, hp_max, chakra, chakra_max, escudo, escudo_max, combates!inner(boss_nome, status)")
      .eq("jogador_id", userId).eq("combates.status", "em_andamento").order("combate_id", { ascending: false }),
  ]);
  return {
    ficha: ficha.data as { hp_max?: number | null; chakra_max?: number | null } | null,
    participantes: (participantes.data ?? []) as Array<Record<string, unknown>>,
  };
}

function montarVitais(
  bruto: Awaited<ReturnType<typeof carregarVitaisBruto>>,
  hpCargo: number | null,
  chakraCargo: number | null,
  conflito: boolean,
) {
  const vitais = { hpMax: hpCargo, chakraMax: chakraCargo, conflito, atual: null as null | {
    hp: number; hpMax: number; chakra: number; chakraMax: number; escudo: number | null; escudoMax: number | null; combate: string;
  }, combates: [] as Array<{
    id: number; nome: string; hp: number; hpMax: number; chakra: number; chakraMax: number; escudo: number | null; escudoMax: number | null;
  }> };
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

export type CartaoPlayer = Awaited<ReturnType<typeof carregarCartaoPlayer>>["cartao"];
