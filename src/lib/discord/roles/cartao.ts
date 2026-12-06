import "server-only";
import { createServiceSupabase } from "@/lib/supabase/server";
import { supabaseBridgeDisponivel } from "../supabase-bridge";
import type { DiscordRoleCatalogItem } from "../types";
import { carregarConfigSistemaCargos, extrairCaracteristicasPersonagem } from "./catalog";
import { getUnlockedResources } from "./permissions";
import { calcularProgressao, resolverCaracteristicaExclusiva } from "./progressao";

type CargoNoCartao = { id: string; nome: string };

function apresentarCargos(cargos: DiscordRoleCatalogItem[]): CargoNoCartao[] {
  return cargos.map(({ discord_role_id, display_name }) => ({
    id: discord_role_id,
    nome: display_name.trim().replace(/^[\s\[\]《》「」]+|[\s\[\]《》「」]+$/g, "")
      .replace(/^\p{Ll}/u, (letra) => letra.toLocaleUpperCase("pt-BR")),
  }));
}

export async function carregarCartaoPlayer(userId: string) {
  const [{ snapshot, resources, adminPolicy }, config] = await Promise.all([
    getUnlockedResources(userId, { requireFreshSync: true }),
    carregarConfigSistemaCargos(),
  ]);
  const cargos = snapshot.guildMembershipStatus === "member" ? snapshot.roles : [];
  const traits = extrairCaracteristicasPersonagem(cargos, config.hp_chakra_conflict_policy);
  const { clas, vilas, racas, hpChakra } = traits;
  const exclusivos = [
    ["Clã", clas],
    ["Vila", vilas],
    ["Raça", racas],
  ] as const;
  const conflitos = exclusivos.flatMap(([campo, opcoes]) =>
    opcoes.length > 1 && !resolverCaracteristicaExclusiva(opcoes) ? [campo] : [],
  );
  const selecionar = (opcoes: DiscordRoleCatalogItem[]) => {
    const escolhido = resolverCaracteristicaExclusiva(opcoes);
    return apresentarCargos(escolhido ? [escolhido] : opcoes);
  };
  const progresso = calcularProgressao(cargos);
  const [vitais, girosKekkei] = await Promise.all([
    carregarVitais(userId, hpChakra.maxHp, hpChakra.maxChakra, hpChakra.hasConflict),
    carregarGiros(userId),
  ]);
  const cartao = {
    jogadorId: userId,
    fonteConfirmada: Boolean(snapshot.lastRoleSyncAt) && ["member", "not_member"].includes(snapshot.guildMembershipStatus),
    progresso,
    conflitos,
    identidade: {
      clas: selecionar(clas),
      vilas: selecionar(vilas),
      racas: selecionar(racas),
      afiliacoes: apresentarCargos(traits.afiliacoes),
    },
    especialidades: apresentarCargos(traits.especialidades),
    elementos: apresentarCargos(traits.elementos),
    caracteristicas: [
      { nome: "Kekkei Genkais", cargos: apresentarCargos(cargos.filter((c) => c.functional_category === "kekkei_genkai")) },
      { nome: "Dōjutsus", cargos: apresentarCargos(traits.dojutsu.filter((c) => !c.metadata.technique)) },
      { nome: "Jinchuuriki", cargos: apresentarCargos(traits.jinchuuriki) },
      { nome: "Sennin", cargos: apresentarCargos(traits.sennin) },
      { nome: "Reencarnações", cargos: apresentarCargos(traits.reencarnacoes) },
      { nome: "Transformações", cargos: apresentarCargos(cargos.filter((c) => c.functional_category === "transformacao")) },
      { nome: "Habilidades", cargos: apresentarCargos([...traits.tecnicasEspeciais, ...traits.dojutsu.filter((c) => c.metadata.technique)]) },
      { nome: "Conquistas", cargos: apresentarCargos(traits.conquistas) },
      { nome: "Benefícios", cargos: apresentarCargos(traits.beneficios) },
      { nome: "Outras características", cargos: apresentarCargos(traits.outrosRelevantes.filter((c) => !["kekkei_genkai", "transformacao"].includes(c.functional_category))) },
    ].filter(({ cargos: itens }) => itens.length),
    recursos: resources.filter((r) => r.unlocked && r.resource_type !== "admin"),
    vitais,
    girosKekkei,
  };
  return { cartao, snapshot, traits, resources, adminPolicy };
}

async function carregarVitais(userId: string, hpCargo: number | null, chakraCargo: number | null, conflito: boolean) {
  const vitais = { hpMax: hpCargo, chakraMax: chakraCargo, conflito, combates: [] as Array<{
    id: number; nome: string; hp: number; hpMax: number; chakra: number; chakraMax: number;
  }> };
  if (!supabaseBridgeDisponivel() || userId.startsWith("discord:")) return vitais;
  const service = createServiceSupabase();
  const [ficha, participantes] = await Promise.all([
    service.from("ninja_fichas").select("hp_max, chakra_max").eq("jogador_id", userId).maybeSingle(),
    service.from("combate_participantes")
      .select("combate_id, hp, hp_max, chakra, chakra_max, combates!inner(boss_nome, status)")
      .eq("jogador_id", userId).eq("combates.status", "em_andamento").order("combate_id", { ascending: false }),
  ]);
  if (!conflito) {
    vitais.hpMax ??= ficha.data?.hp_max ?? null;
    vitais.chakraMax ??= ficha.data?.chakra_max ?? null;
  }
  for (const p of participantes.data ?? []) {
    const combate = Array.isArray(p.combates) ? p.combates[0] : p.combates;
    if (!combate) continue;
    vitais.combates.push({
      id: p.combate_id, nome: combate.boss_nome, hp: p.hp, hpMax: p.hp_max,
      chakra: p.chakra, chakraMax: p.chakra_max,
    });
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
