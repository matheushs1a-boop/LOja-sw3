"use server";

import { revalidatePath } from "next/cache";
import { invalidarCachePublico } from "@/lib/supabase/cache-publico";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { lerSessaoDiscord } from "@/lib/discord/sessao";
import { mensagemDoErro, type Resultado } from "@/lib/supabase/erros";
import { LIMITES } from "@/lib/limites";
import { notificarDiscordStaff } from "@/lib/discord-webhook";
import { formatarRyo } from "@/lib/format";

// O cliente manda item, quantidade, cupom, moeda e chave de idempotência.
// Preço, desconto e saldo são calculados dentro de comprar_item().
const pedido = z.object({
  item_id: z.number().int().positive().safe(),
  quantidade: z.number().int().min(LIMITES.QUANTIDADE_COMPRA.min).max(LIMITES.QUANTIDADE_COMPRA.max).default(1),
  cupom: z.string().trim().max(LIMITES.CUPOM_CODIGO.max).nullable(),
  chave: z.string().uuid().optional(),
  moeda: z.enum(["sryo", "stoken", "misto"]).optional(),
  /** Só com moeda "misto": quanto do total sai em S Token (o resto em S Ryō). */
  pago_stoken: z.number().int().min(0).max(1_000_000_000).optional(),
}).strict().refine((p) => p.moeda !== "misto" || p.pago_stoken !== undefined);

export interface CompraConcluida {
  compra_id: number;
  preco_unit: number;
  total: number;
  pago_sryo: number;
  pago_stoken: number;
  /** S Ryō depois da compra (player_status.sryo do bot). */
  saldo: number;
  /** S Token depois da compra (player_status.s_token do bot). */
  saldo_stoken: number;
  /** Código da linha em leth_shop_log (o mesmo que a staff vê no bot). */
  codigo: string | null;
  idempotente?: boolean;
}

export async function comprarItem(entrada: unknown): Promise<Resultado<CompraConcluida>> {
  const parsed = pedido.safeParse(entrada);
  if (!parsed.success) return { ok: false, mensagem: "Dados da compra inválidos." };

  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();

  let resultado: CompraConcluida;
  let itemSlug: string | null = null;
  let itemNome: string | null = null;

  if (user) {
    const rpcArgs: Record<string, unknown> = {
      p_item_id: parsed.data.item_id,
      p_quantidade: parsed.data.quantidade,
      p_cupom: parsed.data.cupom || null,
    };
    if (parsed.data.moeda) {
      // -1 cobra o total calculado pelo banco em S Token. Zero cobra em S Ryō.
      // Misto: N em S Token e o resto em S Ryō; o banco confere a divisão e os dois saldos.
      rpcArgs.p_pago_stoken =
        parsed.data.moeda === "stoken" ? -1 : parsed.data.moeda === "misto" ? parsed.data.pago_stoken : 0;
    }
    if (parsed.data.chave) {
      rpcArgs.p_chave = parsed.data.chave;
    }

    const { data, error } = await supabase.rpc("comprar_item", rpcArgs);
    if (parsed.data.moeda === "stoken" && error?.message === "pagamento_invalido") {
      console.error("A função comprar_item rejeitou o pagamento integral em S Token. Verifique a migration 20261206000022.");
      return { ok: false, mensagem: "O pagamento em S Token está indisponível. Informe a staff." };
    }
    if (error) return { ok: false, mensagem: mensagemDoErro(error, "Não foi possível concluir a compra.") };

    resultado = data as CompraConcluida;
    const { data: item } = await supabase
      .from("itens")
      .select("slug, nome")
      .eq("id", parsed.data.item_id)
      .maybeSingle();
    itemSlug = item?.slug ?? null;
    itemNome = item?.nome ?? null;
  } else {
    // Compra só pela RPC atômica comprar_item (trava jogador e item). Sem sessão do banco,
    // o jogador entra de novo pelo Discord: nunca gravar saldo/inventário fora da RPC.
    const sessaoDiscord = await lerSessaoDiscord();
    return {
      ok: false,
      mensagem: sessaoDiscord
        ? "Sua sessão expirou. Saia e entre de novo com o Discord para comprar."
        : "Entre com o Discord para comprar.",
    };
  }

  if (!resultado.idempotente) {
    notificarDiscordStaff({
      tipo: "compra",
      titulo: "Nova compra para entrega no RP",
      descricao: `Pedido #${resultado.compra_id} · código **${resultado.codigo ?? "—"}**: **${itemNome ?? `Item #${parsed.data.item_id}`}** (${parsed.data.quantidade}x)`,
      campos: [
        { name: "Total", value: `${formatarRyo(resultado.total)}`, inline: true },
        {
          name: "Pago",
          value: `${formatarRyo(resultado.pago_sryo)} S Ryō + ${formatarRyo(resultado.pago_stoken)} S Token`,
          inline: true,
        },
        { name: "Cupom", value: parsed.data.cupom || "Nenhum", inline: true },
      ],
    });
  }

  await invalidarCachePublico(["catalogo"]);
  revalidatePath("/loja");
  if (itemSlug) revalidatePath(`/loja/${itemSlug}`);
  revalidatePath("/perfil");
  return { ok: true, data: resultado };
}

/** Prévia do cupom (o jogador não pode listar a tabela de cupons). */
export async function validarCupom(codigo: unknown): Promise<Resultado<{ codigo: string; desconto_pct: number; fim: string | null }>> {
  const parsed = z
    .string()
    .trim()
    .min(LIMITES.CUPOM_CODIGO.min)
    .max(LIMITES.CUPOM_CODIGO.max)
    .safeParse(codigo);
  if (!parsed.success) return { ok: false, campo: "cupom", mensagem: "Digite o código do cupom." };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("validar_cupom", { p_codigo: parsed.data });
  if (error) return { ok: false, campo: "cupom", mensagem: mensagemDoErro(error, "Este cupom não existe ou já expirou.") };
  // validar_cupom responde {valido:false, mensagem} sem erro, para a tentativa contar no limite.
  const r = data as { valido?: boolean; mensagem?: string; codigo: string; desconto_pct: number; fim: string | null };
  if (!r?.valido) return { ok: false, campo: "cupom", mensagem: r?.mensagem ?? "Este cupom não existe ou já expirou." };
  return { ok: true, data: { codigo: r.codigo, desconto_pct: r.desconto_pct, fim: r.fim } };
}
