"use server";

import { revalidatePath } from "next/cache";
import { invalidarCatalogoPublico } from "@/lib/supabase/catalogo";
import { z } from "zod";
import {
  carregarDadosStaffAdmin,
} from "@/lib/supabase/bootstrap";
import { getStaffContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { rpcUnica } from "@/lib/supabase/operacao-unica";
import type { JogadorPerfil } from "@/types";

// Nomes e limites espelham supabase/migrations (0001 schema, 0003 funções).
// Notas e Ryō só mudam pelas RPCs: a RLS bloqueia escrita direta nessas tabelas.

const nota = z.object({
  jogadorId: z.string().uuid(),
  texto: z.string().trim().min(3).max(300),
  tipo: z.string().trim().max(30).nullable().optional(),
}).strict();

const status = z.object({
  notaId: z.number().int().positive().safe(),
  status: z.enum(["pendente", "feito", "gerado"]),
}).strict();

const ajuste = z.object({
  chave: z.string().uuid().optional(),
  jogadorId: z.string().uuid(),
  valor: z.number().int().safe().refine((value) => value !== 0),
  motivo: z.string().trim().min(3).max(200),
  moeda: z.enum(["sryo", "s_token"]).optional(),
}).strict();

const negado = { ok: false, mensagem: "Área restrita à staff." } as const;
const invalido = { ok: false, mensagem: "Confira os dados enviados." } as const;

function concluir<T>(data: T): Resultado<T> {
  revalidatePath("/admin", "layout");
  revalidatePath("/perfil");
  return { ok: true, data };
}

export async function criarNotaJogador(entrada: unknown): Promise<Resultado<{ id: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = nota.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await supabase.rpc("nota_criar", {
    p_jogador: parsed.data.jogadorId,
    p_texto: parsed.data.texto,
    p_tipo: parsed.data.tipo || null,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível criar a nota.") };
  return concluir({ id: Number(data) });
}

/** Muda o status para qualquer um dos três (também usado pelo "Desfazer"). */
export async function mudarStatusNota(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = status.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { error } = await supabase.rpc("nota_mudar_status", {
    p_nota: parsed.data.notaId,
    p_status: parsed.data.status,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível mudar a nota.") };
  return concluir(null);
}

/**
 * Dá (valor > 0) ou tira (valor < 0) Ryō. Retorna o novo saldo.
 * "Desfazer" = chamar de novo com o valor oposto e o motivo "Desfeito: ...".
 */
export async function ajustarRyo(entrada: unknown): Promise<Resultado<{ saldo: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = ajuste.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await rpcUnica(supabase, parsed.data.chave, "ajustar_ryo", {
    p_jogador: parsed.data.jogadorId,
    p_valor: parsed.data.valor,
    p_motivo: parsed.data.motivo,
    ...(parsed.data.moeda ? { p_moeda: parsed.data.moeda } : {}),
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar o saldo.") };
  return { ok: true, data: { saldo: Number(data) } };
}

const ajusteXp = z.object({
  chave: z.string().uuid().optional(),
  jogadorId: z.string().uuid(),
  modo: z.enum(["adicionar", "remover", "definir_xp", "definir_nivel"]),
  // O teto real (por modo e por Unlimited) é conferido no banco.
  valor: z.number().int().min(0).max(4_000_000_000),
  motivo: z.string().trim().min(3).max(200),
}).strict();

export interface ResultadoAjusteXp {
  xp: number;
  nivel: number;
  xpAntes: number;
  nivelAntes: number;
  /** Mudou a faixa de HP/Chakra do bot: o jogador precisa usar !rs. */
  mudouFaixa: boolean;
}

/** Adiciona, remove ou define XP/nível no bot Iro (RPC staff_ajustar_xp, migration 0033). */
export async function ajustarXp(entrada: unknown): Promise<Resultado<ResultadoAjusteXp>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = ajusteXp.safeParse(entrada);
  if (!parsed.success) return invalido;

  const { data, error } = await rpcUnica(supabase, parsed.data.chave, "staff_ajustar_xp", {
    p_jogador: parsed.data.jogadorId,
    p_modo: parsed.data.modo,
    p_valor: parsed.data.valor,
    p_motivo: parsed.data.motivo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar o XP.") };
  const r = data as { xp: number; nivel: number; xp_antes: number; nivel_antes: number; mudou_faixa: boolean };
  return { ok: true, data: {
    xp: Number(r.xp),
    nivel: Number(r.nivel),
    xpAntes: Number(r.xp_antes),
    nivelAntes: Number(r.nivel_antes),
    mudouFaixa: Boolean(r.mudou_faixa),
  } };
}

// ---------------- Painel lateral do jogador ----------------
import type {
  DetalheJogadorStaff,
  MissaoEstado,
  MissaoRank,
  MissaoTipo,
  TimerMissaoJogador,
} from "@/types";

function dataBr(iso?: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export async function carregarDetalheJogador(jogadorId: unknown): Promise<Resultado<DetalheJogadorStaff>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = z.string().uuid().safeParse(jogadorId);
  if (!parsed.success) return invalido;
  const [invRes, txRes, fichaRes, baseRes, obsRes, timersRpcRes] = await Promise.all([
    supabase
      .from("inventario")
      .select("item_id, quantidade, nome")
      .eq("jogador_id", parsed.data)
      .order("item_id"),
    supabase
      .from("ryo_transacoes")
      .select("id, valor, motivo, created_at, moeda")
      .eq("jogador_id", parsed.data)
      .order("created_at", { ascending: false })
      .limit(30),
    // Máximos vêm do bot Iro (player_status), lidos por uma RPC que confere staff.
    supabase.rpc("staff_status_bot", { p_jogador: parsed.data }),
    supabase
      .from("ninja_fichas")
      .select("hp_max, chakra_max, escudo_max")
      .eq("jogador_id", parsed.data)
      .maybeSingle(),
    supabase
      .from("staff_anotacoes_jogador")
      .select("texto")
      .eq("jogador_id", parsed.data)
      .maybeSingle(),
    supabase.rpc("staff_timers_missoes_jogador", { p_jogador: parsed.data }),
  ]);
  // Ficha base e anotação também precisam falhar alto: se cair no padrão (100/100/0, ""),
  // o staff poderia salvar esses valores falsos por cima dos dados reais.
  const erro = invRes.error ?? txRes.error ?? fichaRes.error ?? baseRes.error ?? obsRes.error;
  if (erro) return { ok: false, mensagem: mensagemDoErro(erro, "Não foi possível carregar o jogador.") };

  let timersMissoes: TimerMissaoJogador[] = [];
  if (!timersRpcRes.error && Array.isArray(timersRpcRes.data)) {
    timersMissoes = (
      timersRpcRes.data as {
        missao_id: number;
        titulo: string;
        tipo: MissaoTipo;
        rank: MissaoRank;
        estado: MissaoEstado;
        disponivel_em: string | null;
        iniciada_em: string | null;
        registro_id: number | null;
      }[]
    ).map((r) => ({
      missaoId: Number(r.missao_id),
      titulo: String(r.titulo),
      tipo: r.tipo,
      rank: r.rank,
      estado: r.estado,
      disponivelEm: r.disponivel_em ? String(r.disponivel_em) : null,
      iniciadaEm: r.iniciada_em ? String(r.iniciada_em) : null,
      registroId: r.registro_id === null ? null : Number(r.registro_id),
    }));
  } else {
    // Fallback de leitura direta (RLS já permite staff ler missoes e missoes_jogador) antes da migration 0028.
    const [mRes, rRes] = await Promise.all([
      supabase
        .from("missoes")
        .select("id, titulo, tipo, rank, ordem")
        .eq("ativa", true)
        .order("tipo", { ascending: true })
        .order("ordem", { ascending: true })
        .order("id", { ascending: true }),
      supabase
        .from("missoes_jogador")
        .select("id, missao_id, status, iniciada_em, disponivel_em")
        .eq("jogador_id", parsed.data)
        .order("iniciada_em", { ascending: false })
        .order("id", { ascending: false }),
    ]);
    if (!mRes.error && !rRes.error) {
      const agoraMs = Date.now();
      const ultimos = new Map<number, { id: number; status: string; iniciada_em: string | null; disponivel_em: string | null }>();
      const maxDisp = new Map<number, string>();
      for (const reg of rRes.data ?? []) {
        const mid = Number(reg.missao_id);
        if (!ultimos.has(mid)) {
          ultimos.set(mid, {
            id: Number(reg.id),
            status: String(reg.status),
            iniciada_em: reg.iniciada_em ? String(reg.iniciada_em) : null,
            disponivel_em: reg.disponivel_em ? String(reg.disponivel_em) : null,
          });
        }
        if (reg.disponivel_em && (reg.status === "aguardando" || reg.status === "concluida" || reg.status === "abandonada")) {
          const cur = maxDisp.get(mid);
          const cand = String(reg.disponivel_em);
          if (!cur || Date.parse(cand) > Date.parse(cur)) maxDisp.set(mid, cand);
        }
      }
      timersMissoes = (mRes.data ?? []).map((m) => {
        const mid = Number(m.id);
        const u = ultimos.get(mid);
        const disp = maxDisp.get(mid) ?? u?.disponivel_em ?? null;
        const dispFuturo = disp && Date.parse(disp) > agoraMs ? disp : null;
        const estado: MissaoEstado =
          u?.status === "em_andamento"
            ? "em_andamento"
            : u?.status === "aguardando" && dispFuturo
              ? "aguardando"
              : dispFuturo
                ? "recarga"
                : "disponivel";
        return {
          missaoId: mid,
          titulo: String(m.titulo),
          tipo: m.tipo as MissaoTipo,
          rank: m.rank as MissaoRank,
          estado,
          disponivelEm: dispFuturo,
          iniciadaEm: u?.iniciada_em ?? null,
          registroId: u?.id ?? null,
        };
      });
    }
  }

  return {
    ok: true,
    data: {
      inventario: (invRes.data ?? []).map((r) => ({
        itemId: Number(r.item_id),
        nome: String(r.nome ?? "Item"),
        quantidade: Number(r.quantidade),
      })),
      extrato: (txRes.data ?? []).map((t) => ({
        id: String(t.id),
        data: dataBr(t.created_at),
        descricao: String(t.motivo),
        valor: Number(t.valor),
        moeda: t.moeda === "s_token" ? ("token" as const) : ("sryo" as const),
      })),
      maximos: (() => {
        const m = ((fichaRes.data ?? []) as { hp_max: number | null; chakra_max: number | null; escudo_max: number | null }[])[0];
        return m ? { hpMax: m.hp_max, chakraMax: m.chakra_max, escudoMax: m.escudo_max } : null;
      })(),
      fichaBase: baseRes.data
        ? {
            hpMax: Number((baseRes.data as { hp_max?: number }).hp_max ?? 100),
            chakraMax: Number((baseRes.data as { chakra_max?: number }).chakra_max ?? 100),
            escudoMax: Number((baseRes.data as { escudo_max?: number }).escudo_max ?? 0),
          }
        : { hpMax: 100, chakraMax: 100, escudoMax: 0 },
      anotacaoInterna: String((obsRes.data as { texto?: string } | null)?.texto ?? ""),
      timersMissoes,
    },
  };
}

const fichaCombateSchema = z
  .object({
    jogadorId: z.string().uuid(),
    hpMax: z.number().int().min(1).max(9_999_999),
    chakraMax: z.number().int().min(0).max(9_999_999),
    escudoMax: z.number().int().min(0).max(9_999_999),
  })
  .strict();

export async function salvarFichaCombateJogador(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = fichaCombateSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { error } = await supabase.rpc("staff_salvar_ficha_combate", {
    p_jogador: parsed.data.jogadorId,
    p_hp_max: parsed.data.hpMax,
    p_chakra_max: parsed.data.chakraMax,
    p_escudo_max: parsed.data.escudoMax,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a ficha base.") };
  return concluir(null);
}

const anotacaoSchema = z
  .object({
    jogadorId: z.string().uuid(),
    texto: z.string().max(2000),
  })
  .strict();

export async function salvarAnotacaoJogador(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = anotacaoSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { error } = await supabase.rpc("staff_salvar_anotacao_jogador", {
    p_jogador: parsed.data.jogadorId,
    p_texto: parsed.data.texto,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível salvar a anotação.") };
  return concluir(null);
}

export async function entregarTodasNotasAction(): Promise<Resultado<{ quantidade: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { data, error } = await supabase.rpc("staff_entregar_todas_notas");
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível marcar todas como entregues.") };
  return concluir({ quantidade: Number(data ?? 0) });
}

const itemRapidoSchema = z
  .object({
    itemId: z.number().int().positive().safe(),
    preco: z.number().int().min(1).max(10_000_000).optional(),
    estoque: z.number().int().min(0).max(999_999).nullable().optional(),
    ativo: z.boolean().optional(),
  })
  .strict();

export async function atualizarItemRapidoAction(entrada: unknown): Promise<Resultado<null>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = itemRapidoSchema.safeParse(entrada);
  if (!parsed.success) return invalido;
  const d = parsed.data;
  const { error } = await supabase.rpc("staff_atualizar_item_rapido", {
    p_item: d.itemId,
    p_preco: d.preco ?? null,
    p_estoque: d.estoque === undefined ? null : d.estoque,
    p_ativo: d.ativo ?? null,
    p_limpar_estoque: d.estoque === null,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível atualizar o item.") };
  await invalidarCatalogoPublico();
  revalidatePath("/loja");
  return concluir(null);
}

const item = z
  .object({
    chave: z.string().uuid().optional(),
    jogadorId: z.string().uuid(),
    itemId: z.number().int().positive().safe(),
    quantidade: z.number().int().min(-999).max(999).refine((v) => v !== 0),
    motivo: z.string().trim().min(3).max(200),
  })
  .strict();

/** Dá (quantidade > 0) ou retira itens do inventário pela RPC inventario_ajustar (audita). */
export async function ajustarItemJogador(entrada: unknown): Promise<Resultado<{ quantidade: number }>> {
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const parsed = item.safeParse(entrada);
  if (!parsed.success) return invalido;
  const { data, error } = await rpcUnica(supabase, parsed.data.chave, "inventario_ajustar", {
    p_jogador: parsed.data.jogadorId,
    p_item: parsed.data.itemId,
    p_delta: parsed.data.quantidade,
    p_motivo: parsed.data.motivo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível ajustar o inventário.") };
  return concluir({ quantidade: Number(data) });
}

export async function alterarNotaStaff(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({
    id: z.number().int().positive().safe(),
    texto: z.string().trim().min(3).max(300).nullable(),
  }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Confira a nota e seu conteúdo." };
  const { supabase } = await getStaffContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };
  const { error } = await supabase.rpc("staff_alterar_nota", {
    p_id: parsed.data.id, p_texto: parsed.data.texto,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível alterar a nota.") };
  revalidatePath("/admin", "layout");
  return { ok: true, data: null };
}

export async function ocultarTransacaoStaff(id: unknown): Promise<Resultado<null>> {
  const parsed = z.string().regex(/^[1-9][0-9]{0,18}$/).safeParse(id);
  if (!parsed.success) return { ok: false, mensagem: "Transação inválida." };
  const { supabase } = await getStaffContext();
  if (!supabase) return { ok: false, mensagem: "Área restrita à staff." };
  const { error } = await supabase.rpc("staff_ocultar_transacao", { p_id: parsed.data });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível remover a linha do extrato.") };
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

export async function definirCargoStaff(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({
    jogadorId: z.string().uuid(),
    cargo: z.enum(["jogador", "staff", "admin", "dono"]),
  }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados inválidos para alterar cargo." };
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("definir_cargo", {
    p_jogador: parsed.data.jogadorId,
    p_cargo: parsed.data.cargo,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível alterar o cargo.") };
  revalidatePath("/admin", "layout");
  return { ok: true, data: null };
}

export async function definirTimerMissaoJogador(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({
    jogadorId: z.string().uuid(),
    missaoId: z.number().int().positive().safe(),
    disponivelEmIso: z.string().datetime({ offset: true }).nullable(),
  }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados inválidos para o timer da missão." };
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_definir_timer_missao", {
    p_jogador: parsed.data.jogadorId,
    p_missao: parsed.data.missaoId,
    p_disponivel_em: parsed.data.disponivelEmIso,
  });
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(
        error,
        "Não foi possível ajustar o timer. Aplique a migration 0028 no Supabase.",
      ),
    };
  }
  revalidatePath("/missoes");
  revalidatePath("/loja");
  revalidatePath("/admin/jogadores");
  return { ok: true, data: null };
}

export async function cancelarMissaoJogador(entrada: unknown): Promise<Resultado<null>> {
  const parsed = z.object({
    jogadorId: z.string().uuid(),
    comRecarga: z.boolean(),
  }).strict().safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados inválidos." };
  const { supabase } = await getStaffContext();
  if (!supabase) return negado;
  const { error } = await supabase.rpc("staff_cancelar_missao_jogador", {
    p_jogador: parsed.data.jogadorId,
    p_com_recarga: parsed.data.comRecarga,
  });
  if (error) {
    return {
      ok: false,
      mensagem: mensagemDoErro(
        error,
        "Não foi possível cancelar a missão. Aplique a migration 0028 no Supabase.",
      ),
    };
  }
  revalidatePath("/missoes");
  revalidatePath("/loja");
  revalidatePath("/admin/jogadores");
  return { ok: true, data: null };
}

/** Carrega lista de jogadores, e notas sob demanda (só dentro de /admin). */
export async function carregarDadosStaffAction(): Promise<
  Resultado<{ jogadores: JogadorPerfil[] }>
> {
  const res = await carregarDadosStaffAdmin();
  if (!res.ok) {
    const { supabase } = await getStaffContext();
    return supabase ? { ok: false, mensagem: "Não foi possível carregar os dados agora. Tente de novo." } : negado;
  }
  return { ok: true, data: { jogadores: res.jogadores } };
}
