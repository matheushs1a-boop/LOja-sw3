"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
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

const passoMeio = z
  .number()
  .min(0)
  .max(5)
  .refine((v) => Math.round(v * 2) === v * 2, "Use passos de 0,5.");

const fichaSchema = z.object({
  jogadorId: z.string().uuid(),
  vila: z.string().trim().min(2).max(30),
  kanjiVila: z.string().trim().max(4).nullable().optional(),
  cla: z.string().trim().max(30).nullable().optional(),
  rank: z.enum(RANKS_VALIDOS),
  especialidade: z.enum(ESPECIALIDADES_VALIDAS).nullable().optional(),
  elementos: z.array(z.enum(ELEMENTOS_VALIDOS)).max(5),
  equipe: z.string().trim().max(40).nullable().optional(),
  observacao: z.string().trim().max(120).nullable().optional(),
  taijutsu: passoMeio,
  kenjutsu: passoMeio,
  ninjutsu: passoMeio,
  genjutsu: passoMeio,
  missoesS: z.number().int().min(0).max(9999),
  missoesA: z.number().int().min(0).max(9999),
  missoesB: z.number().int().min(0).max(9999),
  missoesC: z.number().int().min(0).max(9999),
  missoesD: z.number().int().min(0).max(9999),
});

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
      .ilike("equipe", eq)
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
): Promise<Resultado<{ jogador: JogadorPerfil; membrosEquipe: MembroEquipeResumo[] }>> {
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
      "jogador_id, nome_ninja, discord_username, avatar_url, vila, kanji_vila, cla, rank, especialidade, elementos, equipe, observacao, taijutsu, kenjutsu, ninjutsu, genjutsu, missoes_s, missoes_a, missoes_b, missoes_c, missoes_d, retrato_path, missoes_total",
    );

  const { data: row, error } = ehUuid
    ? await query.eq("jogador_id", chave).maybeSingle()
    : await query.ilike("discord_username", chave.replace(/^@/, "")).maybeSingle();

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
    vila: String(row.vila ?? "Folha"),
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
    atributos: {
      taijutsu: Number(row.taijutsu ?? 1),
      kenjutsu: Number(row.kenjutsu ?? 1),
      ninjutsu: Number(row.ninjutsu ?? 1),
      genjutsu: Number(row.genjutsu ?? 1),
    },
    missoes: ms,
    missoesTotal: Number(row.missoes_total ?? ms.S + ms.A + ms.B + ms.C + ms.D),
    retratoUrl:
      row.retrato_path && process.env.NEXT_PUBLIC_SUPABASE_URL
        ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/retratos/${row.retrato_path}`
        : null,
  };

  let membrosEquipe: MembroEquipeResumo[] = [];
  if (jogador.equipe) {
    const eqRes = await carregarMembrosEquipeAction(jogador.equipe);
    if (eqRes.ok) membrosEquipe = eqRes.data;
  }

  return { ok: true, data: { jogador, membrosEquipe } };
}

export async function salvarFichaNinjaAction(
  entrada: unknown,
): Promise<Resultado<{ ok: true }>> {
  const parsed = fichaSchema.safeParse(entrada);
  if (!parsed.success) {
    return {
      ok: false,
      mensagem: "Revise os campos da ficha antes de salvar.",
    };
  }
  const d = parsed.data;
  const supabase = await createServerSupabase();
  const claLimpo = d.cla && d.cla.length >= 2 ? d.cla : null;
  const equipeLimpa = d.equipe && d.equipe.length >= 2 ? d.equipe : null;
  const { error } = await supabase
    .from("ninja_fichas")
    .update({
      vila: d.vila,
      kanji_vila: d.kanjiVila || null,
      cla: claLimpo,
      rank: d.rank,
      especialidade: d.especialidade ?? null,
      elementos: d.elementos,
      equipe: equipeLimpa,
      observacao: d.observacao || null,
      taijutsu: d.taijutsu,
      kenjutsu: d.kenjutsu,
      ninjutsu: d.ninjutsu,
      genjutsu: d.genjutsu,
      missoes_s: d.missoesS,
      missoes_a: d.missoesA,
      missoes_b: d.missoesB,
      missoes_c: d.missoesC,
      missoes_d: d.missoesD,
    })
    .eq("jogador_id", d.jogadorId);

  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(error, "Não foi possível salvar a ficha."),
    };
  }

  revalidatePath("/perfil");
  revalidatePath(`/ninja/${d.jogadorId}`);
  return { ok: true, data: { ok: true } };
}
