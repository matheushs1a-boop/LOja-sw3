"use server";

import { z } from "zod";
import { lerSecoesRyo, type SecaoRyo } from "@/lib/loja-ryo";
import { getModeradorContext } from "@/lib/supabase/staff";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { notificarDiscordStaff } from "@/lib/discord-webhook";
import { formatarRyo } from "@/lib/format";

// Loja de Ryo do bot Iro (itens com moeda = 'ryo' em leth_shop_stock).
// Fica separada da loja de S-Ryo: outra vitrine, outra RPC, outro histórico.
// Por enquanto só a staff (ADM, DONO e Mod) vê e compra: o cargo é conferido aqui no servidor
// e de novo no banco (0069).
const restrita = { ok: false, mensagem: "A Loja de Ryo está liberada só para a staff por enquanto." } as const;

export interface RequisitoRyo {
  tipo: "level" | "cargo" | string;
  valor: string;
  /** Nome do cargo (discord_roles), quando o site conhece. */
  nome: string | null;
}

export interface ItemRyo {
  id: string;
  nome: string;
  descricao: string | null;
  valor: number;
  quantidade: number;
  /** Estoque de 80 a 99 vale como infinito no bot (não baixa). */
  infinito: boolean;
  /** Prazo de venda vencido: a staff ainda vê (para reabrir), mas não vende. */
  expirado?: boolean;
  a_venda: boolean;
  /** Usos por unidade; 0 = infinito. */
  usos: number;
  disponivel_ate: string | null;
  imagem: string | null;
  categoria: string;
  requisitos: RequisitoRyo[];
}

export interface ContaRyo {
  ryo: number;
  sryo: number;
  nivel: number;
}

export interface LojaRyoDados {
  itens: ItemRyo[];
  /** Seções da vitrine (ryo_secoes, editadas pela staff). */
  secoes: SecaoRyo[] | null;
  /** null = visitante (ou perfil sem Discord). */
  conta: ContaRyo | null;
}

export async function lerLojaRyo(): Promise<Resultado<LojaRyoDados>> {
  const { supabase } = await getModeradorContext();
  if (!supabase) return restrita;
  const [vitrine, conta, secoes] = await Promise.all([
    supabase.rpc("loja_ryo"),
    supabase.rpc("meu_ryo"),
    supabase.rpc("ryo_secoes_lista"),
  ]);
  if (vitrine.error) {
    console.error("loja_ryo:", vitrine.error.message);
    return { ok: false, mensagem: "Não conseguimos ler a Loja de Ryo agora." };
  }
  const itens = ((vitrine.data ?? []) as ItemRyo[]).map((i) => ({
    ...i,
    valor: Number(i.valor),
    quantidade: Number(i.quantidade),
    usos: Number(i.usos),
  }));
  const c = conta.error ? null : (conta.data as ContaRyo | null);
  return {
    ok: true,
    data: {
      itens,
      secoes: lerSecoesRyo(secoes.error ? null : secoes.data),
      conta: c ? { ryo: Number(c.ryo), sryo: Number(c.sryo), nivel: Number(c.nivel) } : null,
    },
  };
}

const pedidoRyo = z.object({
  item_id: z.string().regex(/^[0-9]{4,9}$/).refine((id) => Number(id) >= 1000),
  quantidade: z.number().int().min(1).max(99),
  chave: z.string().uuid(),
}).strict();

export interface CompraRyoConcluida {
  compra_id: number;
  item_id: string;
  nome: string;
  quantidade: number;
  total: number;
  saldo_ryo: number;
  codigo: string;
  idempotente?: boolean;
}

export async function comprarItemRyo(entrada: unknown): Promise<Resultado<CompraRyoConcluida>> {
  const parsed = pedidoRyo.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados da compra inválidos." };

  const { supabase } = await getModeradorContext();
  if (!supabase) return restrita;

  // Preço, estoque, requisitos e saldo de Ryo são conferidos dentro de comprar_item_ryo().
  const { data, error } = await supabase.rpc("comprar_item_ryo", {
    p_item_id: parsed.data.item_id,
    p_quantidade: parsed.data.quantidade,
    p_chave: parsed.data.chave,
  });
  if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível concluir a compra.") };

  const r = data as CompraRyoConcluida;
  const compra = { ...r, total: Number(r.total), saldo_ryo: Number(r.saldo_ryo) };

  if (!compra.idempotente) {
    notificarDiscordStaff({
      tipo: "compra",
      titulo: "Compra na Loja de Ryo (site)",
      descricao: `Código **${compra.codigo}**: **${compra.nome}** (\`${compra.item_id}\`, ${compra.quantidade}x). O item já está no inventário do bot.`,
      campos: [{ name: "Total", value: `${formatarRyo(compra.total)} Ryo`, inline: true }],
    });
  }
  return { ok: true, data: compra };
}

/** Tudo da página do item da Loja de Ryō (ryo_item_detalhe, 0073). Só a página carrega. */
export interface DetalheItemRyo extends ItemRyo {
  ativo: boolean;
  /** Requisitos no formato do bot ("level:10,cargo:123"). */
  requisitos_codigo: string;
  /** Muda a cada compra ou edição: a gravação é recusada se não bater. */
  versao: string;
  atualizado_em: string | null;
  descricao_longa: string | null;
  notas: { id: number; rotulo: string; valor: string; cor: string; ordem: number }[];
  tecnicas: {
    id: number; aba: string; aba_rotulo: string | null; nome: string; tipo: string; descricao: string;
    comando: string | null; condicoes: string | null; requisitos: string[]; detalhes: string | null;
    midia_url: string | null; midia_tipo: "imagem" | "video" | null; tags: string[];
    stats: { rotulo: string; valor: string }[]; ordem: number;
  }[];
}
