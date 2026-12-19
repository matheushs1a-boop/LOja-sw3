"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase, createServiceSupabase, getSupabaseSession } from "@/lib/supabase/server";
import { parseNumeroBot, supabaseBridgeDisponivel } from "@/lib/discord/supabase-bridge";
import { progressoNivel, semTetoDoBot } from "@/lib/nivel";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { rpcUnica } from "@/lib/supabase/operacao-unica";
import { getModeradorContext, getStaffContext } from "@/lib/supabase/staff";
import { carregarCartaoPlayer, lerVitaisBot, type CartaoPlayer } from "@/lib/discord/roles/cartao";
import { carregarCatalogoCargos } from "@/lib/discord/roles/catalog";
import { limparNomeCargo } from "@/lib/discord/roles/nomes";
import { cargosPersonagem, getUserRoles } from "@/lib/discord/roles/permissions";
import { calcularProgressao } from "@/lib/discord/roles/progressao";
import {
  limparStaffFichaOverrides,
  normalizarStaffFichaOverrides,
  staffFichaOverridesSchema,
  mesclarClas,
  temQualquerOverride,
  type StaffFichaOverrides,
} from "@/lib/ficha-overrides";
import type { JogadorPerfil } from "@/types";

const RANKS_VALIDOS = [
  "Estudante",
  "Genin",
  "Chūnin",
  "Jōnin",
  "Jōnin especial",
  "ANBU",
  "Sannin",
  "Kage",
] as const;

const ESPECIALIDADES_VALIDAS = [
  "Taijutsu",
  "Kenjutsu",
  "Ninjutsu",
  "Genjutsu",
] as const;

const ELEMENTOS_VALIDOS = ["fogo", "agua", "terra", "vento", "raio"] as const;

/** Traduz o erro do zod para uma frase curta em português. */
function explicarProblema(p: z.ZodIssue): string {
  if (p.code === "too_big") return p.type === "array" ? `no máximo ${p.maximum} itens` : `no máximo ${p.maximum}`;
  if (p.code === "too_small") return p.type === "array" ? `pelo menos ${p.minimum} itens` : `no mínimo ${p.minimum}`;
  if (p.code === "invalid_enum_value") return "opção inválida";
  return "valor inválido";
}

const fichaCompletaSchema = z.object({
  jogadorId: z.string().uuid(),
  nomeNinja: z.string().trim().min(2).max(40).nullable().optional(),
  vila: z.string().trim().min(2).max(30).optional(),
  kanjiVila: z.string().trim().max(4).nullable().optional(),
  cla: z.string().trim().max(30).nullable().optional(),
  rank: z.enum(RANKS_VALIDOS).optional(),
  especialidade: z.enum(ESPECIALIDADES_VALIDAS).nullable().optional(),
  elementos: z.array(z.enum(ELEMENTOS_VALIDOS)).max(5).optional(),
  equipe: z.string().trim().max(40).nullable().optional(),
  observacao: z.string().trim().max(120).nullable().optional(),
  missoesS: z.number().int().min(0).max(9999),
  missoesA: z.number().int().min(0).max(9999),
  missoesB: z.number().int().min(0).max(9999),
  missoesC: z.number().int().min(0).max(9999),
  missoesD: z.number().int().min(0).max(9999),
  hpMaxBase: z.number().int().min(1).max(9_999_999).nullable().optional(),
  chakraMaxBase: z.number().int().min(0).max(9_999_999).nullable().optional(),
  escudoMaxBase: z.number().int().min(0).max(9_999_999).nullable().optional(),
  overrides: staffFichaOverridesSchema,
});

export interface SugestoesCatalogoEditor {
  patentes: string[];
  clas: string[];
  vilas: string[];
  racas: string[];
  afiliacoes: string[];
  especialidades: string[];
  elementos: string[];
  sennin: string[];
  tecnicasEspeciais: string[];
  jinchuuriki: string[];
  kekkeiGenkai: string[];
  dojutsu: string[];
  reencarnacoes: string[];
  transformacoes: string[];
  conquistas: string[];
  beneficios: string[];
  vitaisPresets: Array<{ nome: string; hp: number; chakra: number }>;
}

async function carregarSugestoesCatalogo(): Promise<SugestoesCatalogoEditor> {
  const { roles } = await carregarCatalogoCargos();
  const ativos = roles.filter((r) => r.is_active && !r.is_separator && !r.metadata?.hide_from_character_profile);
  const nomesDe = (...cats: string[]) =>
    [...new Set(ativos.filter((r) => cats.includes(r.functional_category)).map((r) => limparNomeCargo(r.display_name)).filter(Boolean))];

  const vitaisPresets = ativos
    .filter((r) => r.functional_category === "hp_chakra" && typeof r.metadata.max_hp === "number")
    .map((r) => ({
      nome: limparNomeCargo(r.display_name),
      hp: Number(r.metadata.max_hp),
      chakra: Number(r.metadata.max_chakra ?? 0),
    }));

  return {
    patentes: nomesDe("patente", "kage"),
    clas: mesclarClas(nomesDe("cla")),
    vilas: nomesDe("vila"),
    racas: nomesDe("raca"),
    afiliacoes: nomesDe("afiliacao"),
    especialidades: nomesDe("especialidade"),
    elementos: nomesDe("elemento"),
    sennin: nomesDe("sennin"),
    tecnicasEspeciais: nomesDe("tecnica_especial"),
    jinchuuriki: nomesDe("jinchuuriki"),
    kekkeiGenkai: nomesDe("kekkei_genkai"),
    dojutsu: nomesDe("dojutsu"),
    reencarnacoes: nomesDe("reencarnacao"),
    transformacoes: nomesDe("transformacao"),
    conquistas: nomesDe("conquista"),
    beneficios: nomesDe("beneficio"),
    vitaisPresets,
  };
}

/** `_` e `%` são curingas no ilike: "joao_x" também achava "joaoax". */
const escaparLike = (v: string) => v.replace(/[\\%_]/g, "\\$&");

async function lerXpJogador(userId: string): Promise<{ xp: number; semTeto: boolean } | null> {
  if (!supabaseBridgeDisponivel()) return null;
  try {
    const service = createServiceSupabase();
    const { data: pf } = await service.from("profiles").select("discord_id").eq("id", userId).maybeSingle();
    if (!pf?.discord_id) return null;
    const discordId = String(pf.discord_id);
    const [{ data: ps, error }, { data: pv, error: erroVars }] = await Promise.all([
      service.from("player_status").select("xp").eq("user_id", discordId).maybeSingle(),
      service.from("player_vars").select("quebroulimite3:vars->>quebroulimite3").eq("user_id", discordId).maybeSingle(),
    ]);
    if (error || erroVars) return null;
    return { xp: parseNumeroBot(ps?.xp), semTeto: semTetoDoBot(pv) };
  } catch {
    return null;
  }
}

export async function carregarEditorFichaAction(jogadorId: unknown) {
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." } as const;
  const id = z.string().uuid().safeParse(jogadorId);
  if (!id.success) return { ok: false, mensagem: "Jogador inválido." } as const;

  const { supabase: staffSupa } = await getStaffContext();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!staffSupa && user?.id === id.data) {
    return { ok: false, mensagem: "Apenas ADM e DONO podem editar a própria ficha." } as const;
  }

  const fichaCompleta = await supabase
    .from("ninja_fichas")
    .select("vila, kanji_vila, cla, rank, especialidade, elementos, equipe, observacao, missoes_s, missoes_a, missoes_b, missoes_c, missoes_d, hp_max, chakra_max, escudo_max, staff_overrides, updated_at")
    .eq("jogador_id", id.data)
    .maybeSingle();

  let fichaRow: Record<string, unknown> | null = fichaCompleta.data as Record<string, unknown> | null;
  let migrationPendente = false;
  if (fichaCompleta.error) {
    // Só a coluna staff_overrides ausente (42703) indica que a migration 0043 falta.
    if (fichaCompleta.error.code !== "42703") {
      return { ok: false, mensagem: mensagemDoErro(fichaCompleta.error, "Não foi possível carregar a ficha do Supabase.") } as const;
    }
    const fallback = await supabase
      .from("ninja_fichas")
      .select("vila, kanji_vila, cla, rank, especialidade, elementos, equipe, observacao, missoes_s, missoes_a, missoes_b, missoes_c, missoes_d, hp_max, chakra_max, escudo_max, updated_at")
      .eq("jogador_id", id.data)
      .maybeSingle();
    if (fallback.error || !fallback.data) {
      return { ok: false, mensagem: "Não foi possível carregar a ficha do Supabase." } as const;
    }
    fichaRow = fallback.data as Record<string, unknown>;
    migrationPendente = true;
  }
  if (!fichaRow) return { ok: false, mensagem: "Não foi possível carregar a ficha do Supabase." } as const;

  const [{ cartao }, sugestoes, xp] = await Promise.all([
    carregarCartaoPlayer(id.data),
    carregarSugestoesCatalogo(),
    lerXpJogador(id.data),
  ]);

  const ficha = {
    vila: String(fichaRow.vila ?? "Folha"),
    kanji_vila: typeof fichaRow.kanji_vila === "string" ? fichaRow.kanji_vila : null,
    cla: typeof fichaRow.cla === "string" ? fichaRow.cla : null,
    rank: String(fichaRow.rank ?? "Genin"),
    especialidade: typeof fichaRow.especialidade === "string" ? fichaRow.especialidade : null,
    elementos: Array.isArray(fichaRow.elementos) ? (fichaRow.elementos as string[]) : [],
    equipe: typeof fichaRow.equipe === "string" ? fichaRow.equipe : null,
    observacao: typeof fichaRow.observacao === "string" ? fichaRow.observacao : null,
    missoes_s: Number(fichaRow.missoes_s ?? 0),
    missoes_a: Number(fichaRow.missoes_a ?? 0),
    missoes_b: Number(fichaRow.missoes_b ?? 0),
    missoes_c: Number(fichaRow.missoes_c ?? 0),
    missoes_d: Number(fichaRow.missoes_d ?? 0),
    hp_max: fichaRow.hp_max != null ? Number(fichaRow.hp_max) : null,
    chakra_max: fichaRow.chakra_max != null ? Number(fichaRow.chakra_max) : null,
    escudo_max: fichaRow.escudo_max != null ? Number(fichaRow.escudo_max) : null,
    updated_at: String(fichaRow.updated_at ?? new Date().toISOString()),
  };

  const overrides: StaffFichaOverrides = normalizarStaffFichaOverrides(fichaRow.staff_overrides);

  return {
    ok: true,
    data: {
      ficha,
      cartao,
      overrides,
      sugestoes,
      xp: xp?.xp ?? null,
      semTetoNivel: xp?.semTeto ?? false,
      migrationPendente,
      podeEditarCargosDiscord: Boolean(staffSupa),
    },
  } as const;
}

export interface MembroEquipeResumo {
  id: string;
  nome: string;
  avatarUrl: string | null;
}

export async function carregarMembrosEquipeAction(
  equipe: string,
): Promise<Resultado<MembroEquipeResumo[]>> {
  const eq = equipe.trim();
  if (!eq || !isSupabaseConfigured()) return { ok: true, data: [] };
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from("fichas_publicas")
      .select("jogador_id, nome_ninja, avatar_url")
      .ilike("equipe", escaparLike(eq))
      .order("nome_ninja", { ascending: true });
    if (error || !data) return { ok: true, data: [] };
    return {
      ok: true,
      data: data.map((r) => ({
        id: String(r.jogador_id),
        nome: String(r.nome_ninja ?? "Ninja"),
        avatarUrl: r.avatar_url ?? null,
      })),
    };
  } catch {
    return { ok: true, data: [] };
  }
}

export async function carregarFichaPublicaAction(
  idOuUsuario: string,
): Promise<Resultado<{
  jogador: JogadorPerfil;
  membrosEquipe: MembroEquipeResumo[];
  progressao: ReturnType<typeof calcularProgressao> | null;
  cartao: CartaoPlayer | null;
}>> {
  if (!isSupabaseConfigured()) {
    return { ok: false, mensagem: "Banco de dados não configurado." };
  }
  const chave = idOuUsuario.trim();
  if (!chave) return { ok: false, mensagem: "Ninja não encontrado." };

  const supabase = await createServerSupabase();
  const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chave);
  const query = supabase
    .from("fichas_publicas")
    .select(
      "jogador_id, nome_ninja, discord_username, avatar_url, vila, kanji_vila, cla, rank, especialidade, elementos, equipe, observacao, missoes_s, missoes_a, missoes_b, missoes_c, missoes_d, retrato_path, missoes_total",
    );

  const { data: row, error } = ehUuid
    ? await query.eq("jogador_id", chave).maybeSingle()
    : await query.ilike("discord_username", escaparLike(chave.replace(/^@/, ""))).maybeSingle();

  if (error || !row) {
    return { ok: false, mensagem: "Ficha pública não encontrada ou requer login." };
  }

  const ms = {
    S: Number(row.missoes_s ?? 0),
    A: Number(row.missoes_a ?? 0),
    B: Number(row.missoes_b ?? 0),
    C: Number(row.missoes_c ?? 0),
    D: Number(row.missoes_d ?? 0),
  };

  const jogador: JogadorPerfil = {
    id: String(row.jogador_id),
    nome: String(row.nome_ninja ?? "Ninja"),
    usuario: row.discord_username
      ? `@${String(row.discord_username).replace(/^@/, "")}`
      : "@ninja",
    avatarUrl: row.avatar_url ?? null,
    vila: String(row.vila ?? "—"),
    vilaKanji: row.kanji_vila ?? null,
    cla: row.cla ?? null,
    rank: String(row.rank ?? "Genin"),
    cargo: "jogador",
    ryo: 0,
    stoken: 0,
    notas: [],
    equipe: row.equipe ?? null,
    especialidades: row.especialidade ? [String(row.especialidade)] : [],
    elementos: Array.isArray(row.elementos) ? (row.elementos as string[]) : [],
    observacao: row.observacao ?? null,
    missoes: ms,
    missoesTotal: Number(row.missoes_total ?? ms.S + ms.A + ms.B + ms.C + ms.D),
    retratoUrl:
      row.retrato_path && process.env.NEXT_PUBLIC_SUPABASE_URL
        ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/retratos/${row.retrato_path}`
        : null,
  };

  // Nível é público no Discord; lê só o xp do bot (nada de saldo) com a chave de serviço.
  const [xpLido, eqRes, modCtx, cartaoRes] = await Promise.all([
    lerXpJogador(jogador.id),
    jogador.equipe ? carregarMembrosEquipeAction(jogador.equipe) : Promise.resolve({ ok: true as const, data: [] as MembroEquipeResumo[] }),
    getModeradorContext(),
    carregarCartaoPlayer(jogador.id).catch(() => null),
  ]);
  if (xpLido !== null) {
    const p = progressoNivel(xpLido.xp, xpLido.semTeto);
    jogador.xp = p.xp;
    jogador.nivel = p.nivel;
    jogador.semTetoNivel = xpLido.semTeto;
  }

  const membrosEquipe = eqRes.ok ? eqRes.data : [];

  if (cartaoRes) {
    const cartaoPublico: CartaoPlayer = {
      ...cartaoRes.cartao,
      avisosStaff: modCtx.supabase ? cartaoRes.avisosStaff : [],
    };
    return {
      ok: true,
      data: {
        jogador,
        membrosEquipe,
        progressao: cartaoPublico.fonteConfirmada ? cartaoPublico.progresso : null,
        cartao: cartaoPublico,
      },
    };
  }

  const snapshot = await getUserRoles(jogador.id);
  const cargos = cargosPersonagem(snapshot);
  const progressao = snapshot.lastRoleSyncAt || cargos.length
    ? calcularProgressao(cargos)
    : null;
  return { ok: true, data: { jogador, membrosEquipe, progressao, cartao: null } };
}

/**
 * Salva TODOS os campos da ficha shinobi + overrides completos do Modo Staff
 * (identidade, patente, clãs, raças, afiliações, Limit Break, HP/Chakra/Escudo,
 * status, 7 atributos, especialidades, elementos, características especiais,
 * Kekkei Genkai, benefícios, conquistas, títulos, missões, equipe e observação).
 */
export async function salvarFichaCompletaAction(
  entrada: unknown,
): Promise<Resultado<{ cartao: CartaoPlayer }>> {
  const parsed = fichaCompletaSchema.safeParse(entrada);
  if (!parsed.success) {
    const problema = parsed.error.issues[0];
    const campo = problema?.path.filter((p) => typeof p === "string").join(" → ");
    return {
      ok: false,
      mensagem: campo
        ? `Revise o campo "${campo}" antes de salvar (${explicarProblema(problema)}).`
        : "Revise os campos preenchidos antes de salvar.",
    };
  }
  const d = parsed.data;
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };

  const { supabase: staffSupa } = await getStaffContext();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!staffSupa && user?.id === d.jogadorId) {
    return { ok: false, mensagem: "Apenas ADM e DONO podem editar a própria ficha." };
  }

  const overridesLimpos = limparStaffFichaOverrides(d.overrides);
  const limparCampos: string[] = [];
  if (d.kanjiVila === null || d.kanjiVila === "") limparCampos.push("kanji_vila");
  if (d.cla === null || d.cla === "") limparCampos.push("cla");
  if (d.especialidade === null) limparCampos.push("especialidade");
  if (d.equipe === null || d.equipe === "") limparCampos.push("equipe");
  if (d.observacao === null || d.observacao === "") limparCampos.push("observacao");

  const rpcRes = await supabase.rpc("staff_salvar_ficha_completa", {
    p_jogador: d.jogadorId,
    p_overrides: overridesLimpos,
    p_hp_max: d.hpMaxBase ?? overridesLimpos.hpMax ?? null,
    p_chakra_max: d.chakraMaxBase ?? overridesLimpos.chakraMax ?? null,
    p_escudo_max: d.escudoMaxBase ?? overridesLimpos.escudoMax ?? null,
    p_nome_ninja: d.nomeNinja ?? null,
    p_vila: d.vila ?? null,
    p_kanji_vila: d.kanjiVila ?? null,
    p_cla: d.cla ?? null,
    p_rank: d.rank ?? null,
    p_especialidade: d.especialidade ?? null,
    p_elementos: d.elementos ?? null,
    p_equipe: d.equipe ?? null,
    p_observacao: d.observacao ?? null,
    p_missoes_s: d.missoesS,
    p_missoes_a: d.missoesA,
    p_missoes_b: d.missoesB,
    p_missoes_c: d.missoesC,
    p_missoes_d: d.missoesD,
    p_limpar_campos: limparCampos,
  });

  if (rpcRes.error) {
    const codigo = rpcRes.error.code;
    const rpcAusente = codigo === "42883" || codigo === "PGRST202";
    if (!rpcAusente) {
      return {
        ok: false,
        mensagem: mensagemDoErro(rpcRes.error, "Não foi possível salvar a ficha completa."),
      };
    }

    // Fallback: salva os campos padrão de ninja_fichas caso a migration 0043 ainda não tenha sido aplicada.
    const claLimpo = d.cla && d.cla.length >= 2 ? d.cla : null;
    const equipeLimpa = d.equipe && d.equipe.length >= 2 ? d.equipe : null;
    const updatePayload: Record<string, unknown> = {
      equipe: equipeLimpa,
      observacao: d.observacao || null,
      missoes_s: d.missoesS,
      missoes_a: d.missoesA,
      missoes_b: d.missoesB,
      missoes_c: d.missoesC,
      missoes_d: d.missoesD,
    };
    if (d.vila) updatePayload.vila = d.vila;
    if (d.kanjiVila !== undefined) updatePayload.kanji_vila = d.kanjiVila || null;
    if (d.cla !== undefined) updatePayload.cla = claLimpo;
    if (d.rank) updatePayload.rank = d.rank;
    if (d.especialidade !== undefined) updatePayload.especialidade = d.especialidade ?? null;
    if (d.elementos) updatePayload.elementos = d.elementos;

    const { error: updErro } = await supabase
      .from("ninja_fichas")
      .update(updatePayload)
      .eq("jogador_id", d.jogadorId);

    if (updErro) {
      return { ok: false, mensagem: mensagemDoErro(updErro, "Não foi possível salvar a ficha.") };
    }

    if (temQualquerOverride(overridesLimpos)) {
      return {
        ok: false,
        mensagem:
          "Campos básicos salvos, mas aplique a migration 20261206000043_staff_edicao_completa_ficha.sql no SQL Editor do Supabase para salvar edições avançadas (HP, Chakra, Atributos, Clãs, Elementos, Kekkei, Benefícios e Status).",
      };
    }
  }

  const { cartao } = await carregarCartaoPlayer(d.jogadorId);
  revalidatePath("/perfil");
  revalidatePath(`/ninja/${d.jogadorId}`);
  revalidatePath("/admin/jogadores");
  return { ok: true, data: { cartao } };
}

const ajusteXpFichaSchema = z.object({
  chave: z.string().uuid().optional(),
  jogadorId: z.string().uuid(),
  modo: z.enum(["adicionar", "remover", "definir_xp", "definir_nivel"]),
  // O teto real (por modo e por Unlimited) é conferido no banco.
  valor: z.number().int().min(0).max(4_000_000_000),
  motivo: z.string().trim().min(3).max(200),
}).strict();

export async function ajustarXpFichaAction(entrada: unknown): Promise<Resultado<{
  xp: number;
  nivel: number;
  xpAntes: number;
  nivelAntes: number;
  mudouFaixa: boolean;
}>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };
  const parsed = ajusteXpFichaSchema.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira os dados de XP/nível." };

  const { data, error } = await rpcUnica(supabase, parsed.data.chave, "staff_ajustar_xp", {
    p_jogador: parsed.data.jogadorId,
    p_modo: parsed.data.modo,
    p_valor: parsed.data.valor,
    p_motivo: parsed.data.motivo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar XP/nível.") };
  const r = data as { xp: number; nivel: number; xp_antes: number; nivel_antes: number; mudou_faixa: boolean };
  revalidatePath("/perfil");
  revalidatePath(`/ninja/${parsed.data.jogadorId}`);
  revalidatePath("/admin/jogadores");
  return {
    ok: true,
    data: {
      xp: Number(r.xp),
      nivel: Number(r.nivel),
      xpAntes: Number(r.xp_antes),
      nivelAntes: Number(r.nivel_antes),
      mudouFaixa: Boolean(r.mudou_faixa),
    },
  };
}

/**
 * HP/Chakra atuais e máximos do bot (player_status) para o RG atualizar sozinho.
 * Leve: 2 SELECTs. Mesma regra da ficha pública: só para quem está logado.
 */
export async function lerVitaisAoVivoAction(
  jogadorId: unknown,
): Promise<Resultado<{ hp: number | null; hpMax: number | null; chakra: number | null; chakraMax: number | null }>> {
  const id = z.string().uuid().safeParse(jogadorId);
  if (!id.success) return { ok: false, mensagem: "Jogador inválido." };
  const { supabase, user } = await getSupabaseSession();
  if (!user) return { ok: false, mensagem: "Entre para ver a ficha." };
  // Mesma regra da ficha (0057): dono, staff ou companheiro de equipe.
  // S8: qualquer erro na checagem nega (a 0057 já está no banco; sem fallback que libere).
  if (user.id !== id.data) {
    const { data: pode, error } = await supabase.rpc("pode_ver_ficha", { p_jogador: id.data });
    if (error || pode !== true) return { ok: false, mensagem: "Ficha restrita." };
  }
  const bot = await lerVitaisBot(id.data).catch(() => null);
  if (!bot) return { ok: false, mensagem: "Sem dados do bot." };
  return { ok: true, data: { hp: bot.hp, hpMax: bot.hpMax, chakra: bot.chakra, chakraMax: bot.chakraMax } };
}
