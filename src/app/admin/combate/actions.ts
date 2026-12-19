"use server";

import { revalidatePath } from "next/cache";
import { extrasParaBanco } from "@/lib/recompensas";
import { recompensaSchema } from "@/lib/recompensas-schema";
import { z } from "zod";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { DELTA_MAX } from "@/lib/combate";
import type {
  CombateDetalhe,
  CombateResumoLista,
  CombateStatus,
  EventoCombate,
  ParticipanteCombate,
  PassivaCombate,
  RecursoCombate,
} from "@/types";

// Toda ação confere o cargo no servidor (getStaffContext) e as RPCs conferem de novo
// no banco (is_staff). Ver 0011_combate.sql e 0013_combate_pacote.sql.

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;
const idCombate = z.number().int().positive().safe();

function horaBr(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(iso));
}

function um<T>(rel: T | T[] | null | undefined): T | null {
  if (!rel) return null;
  return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

export async function listarCombates(): Promise<Resultado<CombateResumoLista[]>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { data, error } = await supabase
    .from("combates")
    .select("id, missao_id, status, boss_nome, missoes ( titulo ), combate_participantes ( count )")
    .neq("status", "encerrado")
    .order("aberto_em", { ascending: false });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível listar os combates.") };
  return {
    ok: true,
    data: (data ?? []).map((c) => {
      const contagem = um(c.combate_participantes as unknown as { count: number }[] | null);
      return {
        id: Number(c.id),
        missaoId: Number(c.missao_id),
        missaoTitulo: String(um(c.missoes as unknown as { titulo: string } | null)?.titulo ?? "Missão"),
        status: c.status as CombateStatus,
        bossNome: String(c.boss_nome),
        participantes: Number(contagem?.count ?? 0),
      };
    }),
  };
}

export async function carregarCombate(id: unknown): Promise<Resultado<CombateDetalhe>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = idCombate.safeParse(id);
  if (!parsed.success) return invalido;

  const [cRes, pRes, eRes, pvRes] = await Promise.all([
    supabase
      .from("combates")
      .select(
        "id, missao_id, status, boss_nome, boss_titulo, boss_imagem_url, boss_hp, boss_hp_max, recompensa_ryo, rodada, vez_atual, pos_visual, ordem, pular_caidos, missoes ( titulo )",
      )
      .eq("id", parsed.data)
      .maybeSingle(),
    supabase
      .from("combate_participantes")
      .select(
        "jogador_id, hp, hp_max, chakra, chakra_max, escudo, escudo_max, efeitos, inscrito_em, recompensa_paga, profiles ( nome_ninja, discord_username, avatar_url )",
      )
      .eq("combate_id", parsed.data)
      .order("inscrito_em", { ascending: true }),
    supabase
      .from("combate_eventos")
      .select("id, lote, autor_id, alvo_jogador, acao, recurso, delta, antes, depois, desfeito_em, publico, texto, tipo_icone, created_at")
      .eq("combate_id", parsed.data)
      .order("id", { ascending: false })
      .limit(120),
    supabase
      .from("combate_passivas")
      .select("id, nome, descricao, oculta, ordem")
      .eq("combate_id", parsed.data)
      .order("ordem", { ascending: true })
      .order("id", { ascending: true }),
  ]);

  if (cRes.error || !cRes.data) {
    return { ok: false, mensagem: cRes.error ? mensagemDoErro(cRes.error, "Combate não encontrado.") : "Combate não encontrado." };
  }
  // Lista vazia por falha de leitura levaria a encerrar sem pagar ninguém.
  const falha = pRes.error ?? eRes.error ?? pvRes.error;
  if (falha) return { ok: false, mensagem: mensagemDoErro(falha, "Não foi possível carregar o combate. Tente de novo.") };
  const c = cRes.data;
  const participantes = pRes.data ?? [];
  const eventos = eRes.data ?? [];
  const passivasRaw = pvRes.data ?? [];

  const ids = new Set<string>();
  for (const p of participantes) ids.add(String(p.jogador_id));
  for (const e of eventos) {
    if (e.autor_id) ids.add(String(e.autor_id));
    if (e.alvo_jogador) ids.add(String(e.alvo_jogador));
  }
  const listaIds = Array.from(ids);
  const [nomesRes, fichasRes] = await Promise.all([
    listaIds.length
      ? supabase.from("profiles").select("id, nome_ninja").in("id", listaIds)
      : Promise.resolve({ data: [] as { id: string; nome_ninja: string }[] }),
    participantes.length
      ? supabase.from("ninja_fichas").select("jogador_id, rank, vila").in("jogador_id", participantes.map((p) => p.jogador_id))
      : Promise.resolve({ data: [] as { jogador_id: string; rank: string; vila: string }[] }),
  ]);
  const nomes = new Map<string, string>();
  for (const n of nomesRes.data ?? []) nomes.set(String(n.id), String(n.nome_ninja));
  const fichas = new Map<string, { rank: string; vila: string }>();
  for (const f of fichasRes.data ?? []) fichas.set(String(f.jogador_id), { rank: String(f.rank), vila: String(f.vila) });

  const lista: ParticipanteCombate[] = participantes.map((p) => {
    const pf = um(p.profiles as unknown as { nome_ninja: string; discord_username: string | null; avatar_url: string | null } | null);
    const ficha = fichas.get(String(p.jogador_id));
    return {
      jogadorId: String(p.jogador_id),
      nome: String(pf?.nome_ninja ?? "Ninja"),
      usuario: pf?.discord_username ? `@${pf.discord_username}` : "@ninja",
      avatarUrl: pf?.avatar_url ?? null,
      rank: ficha?.rank ?? "Genin",
      vila: ficha?.vila ?? "—",
      inscritoEm: horaBr(p.inscrito_em),
      recompensaPaga: p.recompensa_paga === null ? null : Number(p.recompensa_paga),
      hp: Number(p.hp),
      hpMax: Number(p.hp_max),
      chakra: Number(p.chakra),
      chakraMax: Number(p.chakra_max),
      escudo: Number(p.escudo),
      escudoMax: Number(p.escudo_max),
      efeitos: Array.isArray(p.efeitos) ? (p.efeitos as string[]) : [],
    };
  });

  const bossNome = String(c.boss_nome);
  const listaEventos: EventoCombate[] = eventos.map((e) => ({
    id: Number(e.id),
    lote: String(e.lote),
    autor: e.autor_id ? (nomes.get(String(e.autor_id)) ?? "Staff") : "Sistema",
    alvo: e.alvo_jogador ? (nomes.get(String(e.alvo_jogador)) ?? "Ninja") : bossNome,
    acao: String(e.acao),
    recurso: (e.recurso as RecursoCombate | null) ?? null,
    delta: e.delta === null ? null : Number(e.delta),
    antes: (e.antes as Record<string, number> | null) ?? null,
    depois: (e.depois as Record<string, number> | null) ?? null,
    desfeito: Boolean(e.desfeito_em),
    criadoEm: horaBr(e.created_at),
    publico: e.publico !== false,
    texto: e.texto ?? null,
    tipoIcone: (e.tipo_icone as EventoCombate["tipoIcone"]) ?? null,
  }));

  const passivas: PassivaCombate[] = passivasRaw.map((pv) => ({
    id: Number(pv.id),
    nome: String(pv.nome),
    descricao: String(pv.descricao ?? ""),
    oculta: Boolean(pv.oculta),
    ordem: Number(pv.ordem ?? 0),
  }));

  const ordemBanco = Array.isArray(c.ordem) && c.ordem.length > 0 ? (c.ordem as string[]) : [...lista.map((p) => p.jogadorId), "boss"];

  return {
    ok: true,
    data: {
      id: Number(c.id),
      missaoId: Number(c.missao_id),
      missaoTitulo: String(um(c.missoes as unknown as { titulo: string } | null)?.titulo ?? "Missão"),
      status: c.status as CombateStatus,
      bossNome,
      bossTitulo: String((c as { boss_titulo?: string }).boss_titulo ?? ""),
      bossImagemUrl: c.boss_imagem_url ?? null,
      bossHp: Number(c.boss_hp),
      bossHpMax: Number(c.boss_hp_max),
      recompensaRyo: Number(c.recompensa_ryo),
      rodada: Number((c as { rodada?: number }).rodada ?? 1),
      vezAtual: Number((c as { vez_atual?: number }).vez_atual ?? 0),
      posVisual: Number((c as { pos_visual?: number }).pos_visual ?? 0),
      ordem: ordemBanco,
      pularCaidos: (c as { pular_caidos?: boolean }).pular_caidos !== false,
      passivas,
      participantes: lista.length,
      lista,
      eventos: listaEventos,
    },
  };
}

const abrir = z
  .object({
    missaoId: z.number().int().positive().safe(),
    bossNome: z.string().trim().min(2).max(60),
    bossImagemUrl: z.string().trim().max(500).regex(/^https:\/\//).nullable(),
    bossHpMax: z.number().int().min(1).max(9_999_999),
    recompensaRyo: z.number().int().min(0).max(1_000_000),
  })
  .strict();

export async function abrirCombate(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = abrir.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;
  const { data, error } = await supabase.rpc("combate_abrir", {
    p_missao: d.missaoId,
    p_boss_nome: d.bossNome,
    p_boss_imagem: d.bossImagemUrl,
    p_boss_hp_max: d.bossHpMax,
    p_recompensa: d.recompensaRyo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível abrir o combate.") };
  return { ok: true, data: { id: Number(data) } };
}

export async function fecharInscricoes(id: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = idCombate.safeParse(id);
  if (!parsed.success) return invalido;
  const { error } = await supabase.rpc("combate_fechar_inscricoes", { p_combate: parsed.data });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível fechar as inscrições.") };
  return { ok: true, data: null };
}

const aplicar = z
  .object({
    combateId: idCombate,
    alvos: z.array(z.string().uuid()).max(200),
    boss: z.boolean(),
    recurso: z.enum(["hp", "chakra", "escudo"]),
    delta: z.number().int().min(-DELTA_MAX).max(DELTA_MAX).refine((v) => v !== 0),
  })
  .strict();

export async function aplicarNoCombate(entrada: unknown): Promise<Resultado<{ lote: string }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = aplicar.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;
  const { data, error } = await supabase.rpc("combate_aplicar", {
    p_combate: d.combateId,
    p_alvos: d.alvos,
    p_boss: d.boss,
    p_recurso: d.recurso,
    p_delta: d.delta,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível aplicar.") };
  return { ok: true, data: { lote: String(data) } };
}

const editarBossSchema = z
  .object({
    combateId: idCombate,
    nome: z.string().trim().min(2).max(60),
    titulo: z.string().trim().max(80),
    imagemUrl: z.string().trim().max(500).regex(/^https:\/\//).nullable(),
    hp: z.number().int().min(0).max(9_999_999),
    hpMax: z.number().int().min(1).max(9_999_999),
  })
  .strict();

export async function editarBossCombate(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = editarBossSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;
  const { error } = await supabase.rpc("combate_editar_boss", {
    p_combate: d.combateId,
    p_nome: d.nome,
    p_titulo: d.titulo,
    p_imagem_url: d.imagemUrl,
    p_hp: d.hp,
    p_hp_max: d.hpMax,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível editar o Boss.") };
  return { ok: true, data: null };
}

export async function uploadImagemBoss(formData: FormData): Promise<Resultado<{ url: string }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, mensagem: "Envie um arquivo de imagem." };
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
    return { ok: false, mensagem: "Formato inválido. Use PNG, JPG, WebP ou GIF." };
  }
  if (file.size > 4 * 1024 * 1024) {
    return { ok: false, mensagem: "A imagem deve ter no máximo 4 MB." };
  }
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : file.type === "image/gif" ? "gif" : "jpg";
  const path = `boss/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("boss-midia").upload(path, file, {
    contentType: file.type,
    cacheControl: "31536000", // nome único (UUID): o arquivo nunca muda
    upsert: false,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível enviar a imagem.") };
  const { data } = supabase.storage.from("boss-midia").getPublicUrl(path);
  return { ok: true, data: { url: data.publicUrl } };
}

const salvarPassivaSchema = z
  .object({
    combateId: idCombate,
    passivaId: z.number().int().positive().safe().nullable(),
    nome: z.string().trim().min(1).max(80),
    descricao: z.string().trim().max(600),
    oculta: z.boolean(),
  })
  .strict();

export async function salvarPassivaCombate(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = salvarPassivaSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;
  const { data, error } = await supabase.rpc("combate_salvar_passiva", {
    p_combate: d.combateId,
    p_passiva_id: d.passivaId,
    p_nome: d.nome,
    p_descricao: d.descricao,
    p_oculta: d.oculta,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a passiva.") };
  return { ok: true, data: { id: Number(data) } };
}

export async function alternarPassivaCombate(combateId: unknown, passivaId: unknown): Promise<Resultado<{ oculta: boolean }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const c = idCombate.safeParse(combateId);
  const p = idCombate.safeParse(passivaId);
  if (!c.success || !p.success) return invalido;
  const { data, error } = await supabase.rpc("combate_alternar_passiva", {
    p_combate: c.data,
    p_passiva_id: p.data,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível alternar a passiva.") };
  return { ok: true, data: { oculta: Boolean(data) } };
}

export async function excluirPassivaCombate(combateId: unknown, passivaId: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const c = idCombate.safeParse(combateId);
  const p = idCombate.safeParse(passivaId);
  if (!c.success || !p.success) return invalido;
  const { error } = await supabase.rpc("combate_excluir_passiva", {
    p_combate: c.data,
    p_passiva_id: p.data,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível excluir a passiva.") };
  return { ok: true, data: null };
}

const turnosSchema = z
  .object({
    combateId: idCombate,
    ordem: z.array(z.string().min(1).max(64)).min(1).max(80),
    vez: z.number().int().min(0).max(79),
    rodada: z.number().int().min(1).max(9999),
    posVisual: z.number().int(),
    pularCaidos: z.boolean(),
    logTexto: z.string().max(240).nullable(),
    logTipo: z.enum(["turno", "boss", "ordem"]),
    publico: z.boolean(),
  })
  .strict();

export async function atualizarTurnosCombate(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = turnosSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;
  const { error } = await supabase.rpc("combate_atualizar_turnos", {
    p_combate: d.combateId,
    p_ordem: d.ordem,
    p_vez: d.vez,
    p_rodada: d.rodada,
    p_pos_visual: d.posVisual,
    p_pular_caidos: d.pularCaidos,
    p_log_texto: d.logTexto,
    p_log_tipo: d.logTipo,
    p_publico: d.publico,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível atualizar os turnos.") };
  return { ok: true, data: null };
}

const addPartSchema = z
  .object({
    combateId: idCombate,
    jogadores: z.array(z.string().uuid()).min(1).max(50),
  })
  .strict();

export async function adicionarParticipantesCombate(entrada: unknown): Promise<Resultado<{ adicionados: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = addPartSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { data, error } = await supabase.rpc("combate_adicionar_participantes", {
    p_combate: parsed.data.combateId,
    p_jogadores: parsed.data.jogadores,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível adicionar participantes.") };
  return { ok: true, data: { adicionados: Number(data ?? 0) } };
}

const editarPartSchema = z
  .object({
    combateId: idCombate,
    jogadorId: z.string().uuid(),
    hp: z.number().int().min(0).max(9_999_999),
    chakra: z.number().int().min(0).max(9_999_999),
    escudo: z.number().int().min(0).max(9_999_999),
    efeitos: z.array(z.string().trim().min(1).max(40)).max(12),
  })
  .strict();

export async function editarParticipanteCombate(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = editarPartSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;
  const { error } = await supabase.rpc("combate_editar_participante", {
    p_combate: d.combateId,
    p_jogador: d.jogadorId,
    p_hp: d.hp,
    p_chakra: d.chakra,
    p_escudo: d.escudo,
    p_efeitos: d.efeitos,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível editar o participante.") };
  return { ok: true, data: null };
}

export async function removerParticipanteCombate(combateId: unknown, jogadorId: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const c = idCombate.safeParse(combateId);
  const j = z.string().uuid().safeParse(jogadorId);
  if (!c.success || !j.success) return invalido;
  const { error } = await supabase.rpc("combate_remover_participante", {
    p_combate: c.data,
    p_jogador: j.data,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível remover o participante.") };
  return { ok: true, data: null };
}

export async function desfazerNoCombate(id: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = idCombate.safeParse(id);
  if (!parsed.success) return invalido;
  const { error } = await supabase.rpc("combate_desfazer", { p_combate: parsed.data });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível desfazer.") };
  return { ok: true, data: null };
}

const encerrar = z
  .object({
    combateId: idCombate,
    pagar: z.array(z.string().uuid()).max(200),
    recompensaOverride: z.number().int().min(0).max(1_000_000).nullable().optional(),
    /** Recompensas extras para cada pago (lootbox, S Token, XP, item, prêmio de RP). Migration 0047. */
    extras: z.array(recompensaSchema).max(8).optional(),
  })
  .strict();

export async function encerrarCombate(entrada: unknown): Promise<Resultado<{ pagos: number; totalPago: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = encerrar.safeParse(entrada);
  if (!parsed.success) return invalido;
  // Grava as extras antes de encerrar (sempre, mesmo vazia, para não pagar extras de uma tentativa anterior).
  const extras = parsed.data.extras ?? [];
  const ex = await supabase.rpc("staff_combate_extras", { p_combate: parsed.data.combateId, p_lista: extrasParaBanco(extras) });
  if (ex.error) {
    const semMigration = ["PGRST202", "42883"].includes(ex.error.code ?? "");
    if (!semMigration || extras.length) {
      return {
        ok: false,
        mensagem: semMigration
          ? "Recompensas extras no combate precisam da migration 0047. Tire as extras ou rode a migration."
          : mensagemDoErro(ex.error, "Não foi possível gravar as recompensas extras."),
      };
    }
  }
  const { data, error } = await supabase.rpc("combate_encerrar", {
    p_combate: parsed.data.combateId,
    p_pagar: parsed.data.pagar,
    p_recompensa_override: parsed.data.recompensaOverride ?? null,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível encerrar o combate.") };
  revalidatePath("/admin", "layout");
  const r = (data ?? {}) as { pagos?: number; total_pago?: number };
  return { ok: true, data: { pagos: Number(r.pagos ?? 0), totalPago: Number(r.total_pago ?? 0) } };
}
