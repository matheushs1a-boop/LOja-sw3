"use server";

import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { getModeradorContext } from "@/lib/supabase/staff";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { BUCKET_EQUIPE_NPC, type EquipeDoJogador, type MembroEquipe } from "@/lib/equipe";

const uuid = z.string().uuid();
const idNum = z.number().int().positive();
const nomeEquipe = z.string().trim().min(1).max(40);

/** RPC ou tabela que ainda não existe (migration 0057 não rodada). */
function faltaMigration(erro: { code?: string } | null | undefined) {
  return Boolean(erro && ["PGRST202", "PGRST205", "42883", "42P01"].includes(erro.code ?? ""));
}

type LinhaEquipe = {
  equipe_id: number; equipe_nome: string; membro_id: number; tipo: string; jogador_id: string | null;
  nome: string | null; discord: string | null; avatar_url: string | null; descricao: string | null;
};

/** Equipe de um jogador com todos os membros (leitura pública, como no Discord). */
export async function carregarEquipeAction(jogadorId: unknown): Promise<Resultado<EquipeDoJogador>> {
  const id = uuid.safeParse(jogadorId);
  if (!id.success) return { ok: false, mensagem: "Jogador inválido." };
  if (!isSupabaseConfigured()) return { ok: true, data: { disponivel: false, equipe: null, membros: [] } };
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("equipe_do_jogador", { p_jogador: id.data });
  if (error) {
    if (faltaMigration(error)) return { ok: true, data: { disponivel: false, equipe: null, membros: [] } };
    return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível carregar a equipe.") };
  }
  const linhas = (data ?? []) as LinhaEquipe[];
  if (linhas.length === 0) return { ok: true, data: { disponivel: true, equipe: null, membros: [] } };
  const membros: MembroEquipe[] = linhas.map((l) => ({
    membroId: Number(l.membro_id),
    tipo: l.tipo === "npc" ? "npc" : "jogador",
    jogadorId: l.jogador_id ? String(l.jogador_id) : null,
    nome: String(l.nome ?? "Ninja"),
    discord: l.discord ?? null,
    avatarUrl: l.avatar_url ?? null,
    descricao: l.descricao ?? null,
  }));
  return {
    ok: true,
    data: { disponivel: true, equipe: { id: Number(linhas[0].equipe_id), nome: String(linhas[0].equipe_nome) }, membros },
  };
}

export interface JogadorBusca {
  id: string;
  nome: string;
  discord: string | null;
  apelido: string | null;
  avatarUrl: string | null;
  equipeNome: string | null;
}

/**
 * Busca jogadores cadastrados (qualquer logado, migration 0058): nome ninja, login,
 * apelido e nome do Discord. Termo vazio = sugestões. Sem a 0058, só a staff busca.
 */
export async function buscarJogadoresEquipeAction(busca: unknown): Promise<Resultado<JogadorBusca[]>> {
  const q = z.string().max(40).safeParse(typeof busca === "string" ? busca : "");
  if (!q.success) return { ok: true, data: [] };
  const termo = q.data.trim().replace(/^@/, "");
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("equipe_buscar_jogadores", { p_termo: termo });
  if (!error) {
    return {
      ok: true,
      data: ((data ?? []) as Array<{ id: string; nome: string | null; discord: string | null; apelido: string | null; avatar_url: string | null; equipe_nome: string | null }>)
        .map((p) => ({
          id: String(p.id),
          nome: String(p.nome ?? "Ninja"),
          discord: p.discord ?? null,
          apelido: p.apelido ?? null,
          avatarUrl: p.avatar_url ?? null,
          equipeNome: p.equipe_nome ?? null,
        })),
    };
  }
  if (!faltaMigration(error)) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível buscar jogadores.") };

  // Antes da 0058: busca antiga, só staff.
  const { supabase: mod } = await getModeradorContext();
  if (!mod) return { ok: false, mensagem: "A busca de jogadores ainda não está liberada." };
  const limpo = termo.replace(/[%_,()\\]/g, " ").trim();
  let consulta = mod.from("profiles").select("id, nome_ninja, discord_username, avatar_url").order("nome_ninja").limit(20);
  if (limpo) consulta = consulta.or(`nome_ninja.ilike.%${limpo}%,discord_username.ilike.%${limpo}%`);
  const { data: perfis, error: e2 } = await consulta;
  if (e2) return { ok: false, mensagem: mensagemDoErro(e2, "Não foi possível buscar jogadores.") };
  return {
    ok: true,
    data: (perfis ?? []).map((p) => ({
      id: String(p.id), nome: String(p.nome_ninja ?? "Ninja"), discord: p.discord_username ?? null,
      apelido: null, avatarUrl: p.avatar_url ?? null, equipeNome: null,
    })),
  };
}

export interface ConviteRecebido {
  id: number;
  equipeId: number;
  equipeNome: string;
  membros: number;
  convidouNome: string;
  convidouAvatar: string | null;
  minhaEquipe: string | null;
}

/** Convites pendentes para quem está logado (balão do site). Sem a 0058: nenhum. */
export async function meusConvitesEquipeAction(): Promise<Resultado<ConviteRecebido[]>> {
  if (!isSupabaseConfigured()) return { ok: true, data: [] };
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("equipe_meus_convites");
  if (error) return { ok: true, data: [] };
  return {
    ok: true,
    data: ((data ?? []) as Array<Record<string, unknown>>).map((c) => ({
      id: Number(c.id),
      equipeId: Number(c.equipe_id),
      equipeNome: String(c.equipe_nome ?? "Equipe"),
      membros: Number(c.membros ?? 0),
      convidouNome: String(c.convidou_nome ?? "Alguém"),
      convidouAvatar: (c.convidou_avatar as string | null) ?? null,
      minhaEquipe: (c.minha_equipe as string | null) ?? null,
    })),
  };
}

export async function responderConviteEquipeAction(entrada: unknown): Promise<Resultado<null>> {
  const p = z.object({ conviteId: idNum, aceitar: z.boolean() }).strict().safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: "Convite inválido." };
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("equipe_convite_responder", { p_convite: p.data.conviteId, p_aceitar: p.data.aceitar });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível responder o convite.") };
  return { ok: true, data: null };
}

/** Player convida alguém para a própria equipe (cria a equipe se não tiver). */
export async function convidarJogadorEquipeAction(entrada: unknown): Promise<Resultado<null>> {
  const p = z.object({ jogadorId: uuid, nomeEquipe: z.string().trim().max(40).optional() }).strict().safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: "Jogador inválido." };
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("equipe_convidar", { p_jogador: p.data.jogadorId, p_nome_equipe: p.data.nomeEquipe || null });
  if (error) {
    if (faltaMigration(error)) return { ok: false, mensagem: "Convites de equipe ainda não estão liberados." };
    return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível enviar o convite.") };
  }
  return { ok: true, data: null };
}

export async function cancelarConviteEquipeAction(entrada: unknown): Promise<Resultado<null>> {
  const p = z.object({ conviteId: idNum }).strict().safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: "Convite inválido." };
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("equipe_convite_cancelar", { p_convite: p.data.conviteId });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível cancelar o convite.") };
  return { ok: true, data: null };
}

export async function sairDaEquipeAction(): Promise<Resultado<null>> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("equipe_sair");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível sair da equipe.") };
  return { ok: true, data: null };
}

export interface ConvitePendente {
  id: number;
  jogadorId: string;
  nome: string;
  discord: string | null;
  avatarUrl: string | null;
}

/** Convites pendentes da equipe (membros e staff). Sem a 0058: nenhum. */
export async function convitesDaEquipeAction(equipeId: unknown): Promise<Resultado<ConvitePendente[]>> {
  const id = idNum.safeParse(equipeId);
  if (!id.success) return { ok: true, data: [] };
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("equipe_convites_da_equipe", { p_equipe: id.data });
  if (error) return { ok: true, data: [] };
  return {
    ok: true,
    data: ((data ?? []) as Array<Record<string, unknown>>).map((c) => ({
      id: Number(c.id),
      jogadorId: String(c.jogador_id),
      nome: String(c.nome ?? "Ninja"),
      discord: (c.discord as string | null) ?? null,
      avatarUrl: (c.avatar_url as string | null) ?? null,
    })),
  };
}

async function staff() {
  const { supabase } = await getModeradorContext();
  return supabase;
}

/** Cria a equipe com o dono da ficha dentro. Devolve o id (ou o da equipe que ele já tem). */
export async function criarEquipeAction(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const p = z.object({ donoId: uuid, nome: nomeEquipe }).strict().safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: "Dê um nome de 1 a 40 caracteres para a equipe." };
  const supabase = await staff();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };
  const { data, error } = await supabase.rpc("equipe_criar", { p_dono: p.data.donoId, p_nome: p.data.nome });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível criar a equipe.") };
  return { ok: true, data: { id: Number(data) } };
}

export async function renomearEquipeAction(entrada: unknown): Promise<Resultado<null>> {
  const p = z.object({ equipeId: idNum, nome: nomeEquipe }).strict().safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: "Dê um nome de 1 a 40 caracteres para a equipe." };
  // Staff ou membro da equipe (0058); o banco confere.
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("equipe_renomear", { p_equipe: p.data.equipeId, p_nome: p.data.nome });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível renomear a equipe.") };
  return { ok: true, data: null };
}

/** `conflito` = o jogador já está em outra equipe (nome dela); chame de novo com mover=true. */
export async function adicionarJogadorEquipeAction(
  entrada: unknown,
): Promise<Resultado<{ conflito: string | null }>> {
  const p = z.object({ equipeId: idNum, jogadorId: uuid, mover: z.boolean().default(false) }).strict().safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: "Jogador inválido." };
  const supabase = await staff();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };
  const { error } = await supabase.rpc("equipe_adicionar_jogador", {
    p_equipe: p.data.equipeId, p_jogador: p.data.jogadorId, p_mover: p.data.mover,
  });
  if (error) {
    if (error.message?.includes("ja_em_equipe")) return { ok: true, data: { conflito: error.details || "outra equipe" } };
    return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível adicionar o jogador.") };
  }
  return { ok: true, data: { conflito: null } };
}

const formatosImagem: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
};

/** Cria ou edita um personagem (NPC). Imagem por upload (FormData "imagem") ou link ("avatarUrl"). */
export async function salvarNpcEquipeAction(form: FormData): Promise<Resultado<{ id: number }>> {
  const p = z.object({
    equipeId: z.coerce.number().int().positive(),
    membroId: z.coerce.number().int().positive().nullable(),
    nome: z.string().trim().min(1).max(40),
    descricao: z.string().trim().max(200),
    avatarUrl: z.string().trim().max(1900),
  }).safeParse({
    equipeId: form.get("equipeId"),
    membroId: form.get("membroId") ? form.get("membroId") : null,
    nome: form.get("nome") ?? "",
    descricao: form.get("descricao") ?? "",
    avatarUrl: form.get("avatarUrl") ?? "",
  });
  if (!p.success) return { ok: false, mensagem: "Confira o nome (até 40) e a descrição (até 200)." };
  const supabase = await staff();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };

  let avatar = p.data.avatarUrl || null;
  if (avatar && !/^https:\/\/[^\s"'<>]{8,1900}$/.test(avatar)) {
    return { ok: false, mensagem: "O link da imagem precisa começar com https://" };
  }
  const arquivo = form.get("imagem");
  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > 2 * 1024 * 1024) return { ok: false, mensagem: "A imagem pode ter até 2 MB." };
    const ext = formatosImagem[arquivo.type];
    if (!ext) return { ok: false, mensagem: "Use uma imagem PNG, JPG, WebP ou GIF." };
    const caminho = `${p.data.equipeId}/${crypto.randomUUID()}.${ext}`;
    const bucket = supabase.storage.from(BUCKET_EQUIPE_NPC);
    const { error } = await bucket.upload(caminho, arquivo, { contentType: arquivo.type, cacheControl: "31536000" });
    if (error) return { ok: false, mensagem: "Não foi possível enviar a imagem. Tente de novo ou use um link." };
    avatar = bucket.getPublicUrl(caminho).data.publicUrl;
  }

  const { data, error } = await supabase.rpc("equipe_salvar_npc", {
    p_equipe: p.data.equipeId,
    p_membro: p.data.membroId,
    p_nome: p.data.nome,
    p_avatar: avatar,
    p_descricao: p.data.descricao || null,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar o personagem.") };
  return { ok: true, data: { id: Number(data) } };
}

export async function removerMembroEquipeAction(entrada: unknown): Promise<Resultado<null>> {
  const p = z.object({ membroId: idNum }).strict().safeParse(entrada);
  if (!p.success) return { ok: false, mensagem: "Membro inválido." };
  const supabase = await staff();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };
  const { error } = await supabase.rpc("equipe_remover_membro", { p_membro: p.data.membroId });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível remover o membro.") };
  return { ok: true, data: null };
}
