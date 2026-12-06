import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { NextResponse } from "next/server";
import { createServiceSupabase, supabaseConfigurado } from "@/lib/supabase/server";
import { deveUsarCookieSeguro } from "./config";
import type { MoedaCompra } from "@/types";
import type { UsuarioDiscord } from "./types";

export interface ContaSupabaseVinculada {
  userId: string;
  email: string;
}

export interface CompraPorDiscordEntrada {
  item_id: number;
  quantidade: number;
  cupom: string | null;
  chave?: string;
  moeda?: MoedaCompra;
}

export interface CompraPorDiscordResultado {
  ok: true;
  data: {
    compra_id: number;
    preco_unit: number;
    total: number;
    pago_sryo: number;
    pago_stoken: number;
    saldo: number;
    saldo_stoken: number;
    codigo: string | null;
    idempotente?: boolean;
  };
  itemSlug?: string | null;
  itemNome?: string | null;
}

export interface CompraPorDiscordErro {
  ok: false;
  mensagem: string;
}

function emailSinteticoDiscord(discordId: string): string {
  return `discord-${discordId}@users.loja-sw3.app`;
}

function nomeNinjaSeguro(usuario: UsuarioDiscord): string {
  const limpo = usuario.displayName.replace(/\s+/g, " ").trim().slice(0, 40);
  return limpo.length >= 2 ? limpo : "Ninja sem nome";
}

/** Espelha public.iro_valor(text) da migration 0012. */
export function parseNumeroBot(valor: unknown): number {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  const texto = String(valor ?? "").trim();
  if (!/^-?[0-9]+([.,][0-9]+)?$/.test(texto)) return 0;
  const n = Number(texto.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/** Espelha public.iro_texto(numeric) da migration 0012. */
export function formatarNumeroBot(valor: number): string {
  if (!Number.isFinite(valor)) return "0";
  if (Math.trunc(valor) === valor) return String(Math.trunc(valor));
  return String(valor).replace(/\.?0+$/, "");
}

function gerarCodigoCompraHex(): string {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function supabaseBridgeDisponivel(): boolean {
  return Boolean(
    supabaseConfigurado() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

/**
 * Garante as linhas do jogador nas tabelas do bot Iro (`player_status` para S Ryō / S Token
 * e `player_vars` para inventário `leth_shop_<id>`), sem sobrescrever saldos existentes.
 */
async function garantirLinhasBotIro(
  service: ReturnType<typeof createServiceSupabase>,
  discordId: string,
): Promise<void> {
  try {
    await Promise.all([
      service
        .from("player_status")
        .upsert({ user_id: discordId }, { onConflict: "user_id", ignoreDuplicates: true }),
      service
        .from("player_vars")
        .upsert({ user_id: discordId }, { onConflict: "user_id", ignoreDuplicates: true }),
    ]);
  } catch {
    // Tabelas do bot podem não existir em ambientes sem a migration 0012.
  }
}

/**
 * Garante a existência da conta do jogador Discord em `auth.users`, `public.profiles`,
 * `public.player_status` e `public.player_vars`, preservando contas existentes e cargos.
 */
export async function garantirContaSupabasePorDiscord(
  usuario: UsuarioDiscord,
): Promise<ContaSupabaseVinculada | null> {
  if (!supabaseBridgeDisponivel()) return null;

  try {
    const service = createServiceSupabase();

    const { data: perfilExistente } = await service
      .from("profiles")
      .select("id")
      .eq("discord_id", usuario.id)
      .maybeSingle();

    let userId: string | null = perfilExistente?.id ? String(perfilExistente.id) : null;
    let email: string | null = null;

    if (userId) {
      const { data: authUserRes } = await service.auth.admin.getUserById(userId);
      email = authUserRes?.user?.email ?? null;

      if (!email) {
        email = emailSinteticoDiscord(usuario.id);
        await service.auth.admin.updateUserById(userId, {
          email,
          email_confirm: true,
        });
      }

      await service
        .from("profiles")
        .update({
          discord_username: usuario.username,
          avatar_url: usuario.avatarUrl,
        })
        .eq("id", userId);
    } else {
      email = emailSinteticoDiscord(usuario.id);
      const { data: criado, error: erroCriar } = await service.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: {
          provider_id: usuario.id,
          sub: usuario.id,
          name: usuario.username,
          full_name: usuario.displayName,
          avatar_url: usuario.avatarUrl,
          custom_claims: {
            global_name: usuario.globalName ?? usuario.displayName,
          },
        },
      });

      if (!erroCriar && criado?.user?.id) {
        userId = criado.user.id;
      } else {
        // Se o e-mail sintético já existia em auth.users sem linha em profiles, recupera via generateLink.
        const { data: linkLookup } = await service.auth.admin.generateLink({
          type: "magiclink",
          email,
        });
        if (linkLookup?.user?.id) {
          userId = linkLookup.user.id;
        }
      }
    }

    if (!userId || !email) return null;

    await service.from("profiles").upsert(
      {
        id: userId,
        discord_id: usuario.id,
        discord_username: usuario.username,
        nome_ninja: nomeNinjaSeguro(usuario),
        avatar_url: usuario.avatarUrl,
      },
      { onConflict: "id", ignoreDuplicates: true },
    );

    await garantirLinhasBotIro(service, usuario.id);
    return { userId, email };
  } catch {
    return null;
  }
}

/**
 * Vincula a conta oficial autenticada via Discord OAuth2 à sessão Supabase Auth (cookies SSR).
 * Funciona mesmo se o provedor de e-mail estiver desativado (nesse caso o backend ainda
 * opera via `lerSessaoDiscord()` + `garantirContaSupabasePorDiscord()`).
 */
export async function vincularSessaoSupabase(
  usuario: UsuarioDiscord,
  response: NextResponse,
  origem: string,
): Promise<{ vinculado: boolean }> {
  if (!supabaseBridgeDisponivel()) {
    return { vinculado: false };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return { vinculado: false };
  }

  try {
    const conta = await garantirContaSupabasePorDiscord(usuario);
    if (!conta) return { vinculado: false };

    const service = createServiceSupabase();
    const { data: linkData, error: linkError } = await service.auth.admin.generateLink({
      type: "magiclink",
      email: conta.email,
    });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkError || !hashedToken) {
      return { vinculado: false };
    }

    const seguro = deveUsarCookieSeguro(origem);
    const ssrClient = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll: () => [],
        setAll(values: { name: string; value: string; options: CookieOptions }[]) {
          for (const { name, value, options } of values) {
            response.cookies.set(name, value, {
              ...options,
              secure: seguro,
            });
          }
        },
      },
    });

    const { error: verifyError } = await ssrClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: "magiclink",
    });

    return { vinculado: !verifyError };
  } catch {
    return { vinculado: false };
  }
}

/**
 * Executa a compra diretamente no Supabase (espelhando `public.comprar_item` da migration 0012)
 * quando o jogador está autenticado pela sessão oficial Discord OAuth2 (`sw3_discord_session`).
 * Registra em: `leth_shop_stock`, `player_vars` (inventário), `player_status` (S Ryō e S Token),
 * `leth_shop_log`, `compras`, `ryo_transacoes`, `cupons`/`cupom_usos`, `player_notes` e `audit_log`.
 */
export async function executarCompraPorDiscord(
  usuario: UsuarioDiscord,
  entrada: CompraPorDiscordEntrada,
): Promise<CompraPorDiscordResultado | CompraPorDiscordErro> {
  if (!supabaseBridgeDisponivel()) {
    return {
      ok: false,
      mensagem:
        "Banco de compras indisponível: configure SUPABASE_SERVICE_ROLE_KEY na Cloudflare Workers.",
    };
  }

  const conta = await garantirContaSupabasePorDiscord(usuario);
  if (!conta) {
    return {
      ok: false,
      mensagem: "Não foi possível vincular seu perfil ao banco agora. Tente novamente.",
    };
  }

  const service = createServiceSupabase();
  const uid = conta.userId;
  const did = usuario.id;

  // 1. Idempotência: mesma chave retorna a compra já feita sem cobrar novamente.
  if (entrada.chave) {
    const { data: existente } = await service
      .from("compras")
      .select("id, quantidade, total, pago_sryo, pago_stoken, leth_codigo")
      .eq("jogador_id", uid)
      .eq("chave", entrada.chave)
      .maybeSingle();

    if (existente) {
      const { data: ps } = await service
        .from("player_status")
        .select("sryo, s_token")
        .eq("user_id", did)
        .maybeSingle();

      return {
        ok: true,
        data: {
          compra_id: Number(existente.id),
          preco_unit: Math.max(
            1,
            Math.floor(Number(existente.total) / Math.max(1, Number(existente.quantidade))),
          ),
          total: Number(existente.total),
          pago_sryo: Number(existente.pago_sryo ?? 0),
          pago_stoken: Number(existente.pago_stoken ?? 0),
          saldo: parseNumeroBot(ps?.sryo),
          saldo_stoken: parseNumeroBot(ps?.s_token),
          codigo: existente.leth_codigo ? String(existente.leth_codigo) : null,
          idempotente: true,
        },
      };
    }
  }

  // 2. Valida item, evento e estoque ao vivo do bot Iro.
  const { data: item } = await service
    .from("itens")
    .select("id, slug, nome, ativo, leth_item_id, desconto_pct, evento_id, limite_por_jogador")
    .eq("id", entrada.item_id)
    .maybeSingle();

  if (!item || !item.ativo || !item.leth_item_id) {
    return { ok: false, mensagem: "Este item não está mais à venda." };
  }

  let descontoItem = Number(item.desconto_pct ?? 0);
  if (item.evento_id) {
    const { data: ev } = await service
      .from("eventos")
      .select("ativo, inicio, fim, desconto_pct")
      .eq("id", item.evento_id)
      .maybeSingle();

    const agora = Date.now();
    if (
      !ev ||
      !ev.ativo ||
      agora < new Date(ev.inicio).getTime() ||
      agora >= new Date(ev.fim).getTime()
    ) {
      return { ok: false, mensagem: "Este item só pode ser comprado durante o evento." };
    }
    descontoItem = Math.max(descontoItem, Number(ev.desconto_pct ?? 0));
  }

  const { data: stock } = await service
    .from("leth_shop_stock")
    .select("item_id, nome, valor, quantidade, vendidos, ativo")
    .eq("item_id", item.leth_item_id)
    .maybeSingle();

  const valorStock = Number(stock?.valor ?? 0);
  const qtdStock = Number(stock?.quantidade ?? 0);
  if (!stock || !stock.ativo || valorStock <= 0) {
    return { ok: false, mensagem: "Este item não está à venda no momento." };
  }
  if (qtdStock <= 0) {
    return { ok: false, mensagem: "Este item esgotou." };
  }
  if (entrada.quantidade > qtdStock) {
    return { ok: false, mensagem: `Só restam ${qtdStock} unidade(s).` };
  }

  if (item.limite_por_jogador !== null && item.limite_por_jogador !== undefined) {
    const { data: comprasPrevias } = await service
      .from("compras")
      .select("quantidade")
      .eq("jogador_id", uid)
      .eq("item_id", entrada.item_id)
      .eq("estornada", false);

    const jaComprou = (comprasPrevias ?? []).reduce(
      (acc, row) => acc + Number(row.quantidade ?? 0),
      0,
    );
    if (jaComprou + entrada.quantidade > Number(item.limite_por_jogador)) {
      return {
        ok: false,
        mensagem: `Cada ninja pode comprar no máximo ${item.limite_por_jogador} deste item.`,
      };
    }
  }

  // 3. Cupom opcional.
  let cupomId: number | null = null;
  let cupomCodigo: string | null = null;
  let descontoCupom = 0;
  let cupomUsosAtual = 0;
  const codigoCupomLimpo = entrada.cupom?.trim().toUpperCase() || null;

  if (codigoCupomLimpo) {
    const { data: cupom } = await service
      .from("cupons")
      .select("id, codigo, desconto_pct, inicio, fim, usos_max, usos, usos_por_jogador, ativo")
      .eq("codigo", codigoCupomLimpo)
      .maybeSingle();

    const agora = Date.now();
    if (
      !cupom ||
      !cupom.ativo ||
      (cupom.inicio && agora < new Date(cupom.inicio).getTime()) ||
      (cupom.fim && agora >= new Date(cupom.fim).getTime()) ||
      (cupom.usos_max !== null && Number(cupom.usos) >= Number(cupom.usos_max))
    ) {
      return { ok: false, mensagem: "Este cupom não existe ou já expirou." };
    }

    const { count: usosJogador } = await service
      .from("cupom_usos")
      .select("id", { count: "exact", head: true })
      .eq("cupom_id", cupom.id)
      .eq("jogador_id", uid);

    if ((usosJogador ?? 0) >= Number(cupom.usos_por_jogador ?? 1)) {
      return { ok: false, mensagem: "Você já usou este cupom o máximo de vezes." };
    }

    cupomId = Number(cupom.id);
    cupomCodigo = String(cupom.codigo);
    descontoCupom = Number(cupom.desconto_pct ?? 0);
    cupomUsosAtual = Number(cupom.usos ?? 0);
  }

  // 4. Calcula total e valida saldo em player_status (S Ryō + S Token).
  const precoUnit = Math.max(
    1,
    Math.round((valorStock * (100 - descontoItem)) / 100 * ((100 - descontoCupom) / 100)),
  );
  const total = precoUnit * entrada.quantidade;

  const [{ data: ps }, { data: pv }] = await Promise.all([
    service.from("player_status").select("sryo, s_token").eq("user_id", did).maybeSingle(),
    service.from("player_vars").select("vars").eq("user_id", did).maybeSingle(),
  ]);

  const saldoSryo = parseNumeroBot(ps?.sryo);
  const saldoStoken = parseNumeroBot(ps?.s_token);
  const pagoSryo = entrada.moeda === "sryo" ? total
    : entrada.moeda === "stoken" ? 0
    : Math.min(Math.max(Math.trunc(saldoSryo), 0), total);
  const pagoStoken = total - pagoSryo;

  if (entrada.moeda) {
    const usaToken = entrada.moeda === "stoken";
    const saldoDaMoeda = usaToken ? saldoStoken : saldoSryo;
    if (saldoDaMoeda < total) {
      const faltam = total - Math.max(Math.trunc(saldoDaMoeda), 0);
      return {
        ok: false,
        mensagem: `Faltam ${formatarNumeroBot(faltam)} ${usaToken ? "S Token" : "S Ryō"}.`,
      };
    }
  } else if (pagoSryo > saldoSryo || pagoStoken > saldoStoken) {
    const faltam = Math.max(0, total - Math.max(saldoSryo, 0) - Math.max(saldoStoken, 0));
    return {
      ok: false,
      mensagem: `Faltam ${formatarNumeroBot(faltam)}. Você tem ${formatarNumeroBot(saldoSryo)} S Ryō e ${formatarNumeroBot(saldoStoken)} S Token.`,
    };
  }

  const novoSryo = saldoSryo - pagoSryo;
  const novoStoken = saldoStoken - pagoStoken;
  const codigo = gerarCodigoCompraHex();

  // 5. Atualiza estoque do bot (com guarda otimista contra condição de corrida).
  const { data: stockAtualizado, error: erroStock } = await service
    .from("leth_shop_stock")
    .update({
      quantidade: qtdStock - entrada.quantidade,
      vendidos: Number(stock.vendidos ?? 0) + entrada.quantidade,
    })
    .eq("item_id", stock.item_id)
    .gte("quantidade", entrada.quantidade)
    .select("item_id")
    .maybeSingle();

  if (erroStock || !stockAtualizado) {
    return { ok: false, mensagem: "O estoque mudou durante a compra. Tente novamente." };
  }

  // 6. Debita S Ryō / S Token e soma o item no inventário do jogador (`player_vars.vars`).
  const statusUpdate: Record<string, string> = {};
  if (pagoSryo > 0) statusUpdate.sryo = formatarNumeroBot(novoSryo);
  if (pagoStoken > 0) statusUpdate.s_token = formatarNumeroBot(novoStoken);
  if (Object.keys(statusUpdate).length > 0) {
    const { error: erroSaldo } = await service
      .from("player_status")
      .update(statusUpdate)
      .eq("user_id", did);
    if (erroSaldo) {
      return { ok: false, mensagem: "Não foi possível atualizar seu saldo agora." };
    }
  }

  const varsAtuais: Record<string, unknown> =
    pv?.vars && typeof pv.vars === "object" && !Array.isArray(pv.vars)
      ? { ...(pv.vars as Record<string, unknown>) }
      : {};
  const chaveInv = `leth_shop_${stock.item_id}`;
  varsAtuais[chaveInv] = formatarNumeroBot(
    Math.max(0, parseNumeroBot(varsAtuais[chaveInv]) + entrada.quantidade),
  );
  varsAtuais.leth_shop_compras = formatarNumeroBot(
    parseNumeroBot(varsAtuais.leth_shop_compras) + 1,
  );
  varsAtuais.leth_shop_gasto_sryo = formatarNumeroBot(
    parseNumeroBot(varsAtuais.leth_shop_gasto_sryo) + pagoSryo,
  );
  varsAtuais.leth_shop_gasto_stoken = formatarNumeroBot(
    parseNumeroBot(varsAtuais.leth_shop_gasto_stoken) + pagoStoken,
  );

  await service
    .from("player_vars")
    .upsert({ user_id: did, vars: varsAtuais }, { onConflict: "user_id" });

  // 7. Registra histórico do bot, compra, extrato, cupom, nota da staff e auditoria.
  await service.from("leth_shop_log").insert({
    codigo,
    tipo: "compra",
    user_id: did,
    item_id: stock.item_id,
    item_nome: stock.nome,
    quantidade: entrada.quantidade,
    valor_total: total,
    pago_sryo: pagoSryo,
    pago_stoken: pagoStoken,
    estoque_antes: qtdStock,
    estoque_depois: qtdStock - entrada.quantidade,
    obs: "Compra pelo site",
  });

  const { data: compraCriada, error: erroCompra } = await service
    .from("compras")
    .insert({
      jogador_id: uid,
      item_id: entrada.item_id,
      quantidade: entrada.quantidade,
      preco_unit: Math.max(1, Math.round(valorStock)),
      desconto_item_pct: descontoItem,
      cupom_id: cupomId,
      desconto_cupom_pct: descontoCupom,
      total,
      chave: entrada.chave ?? null,
      pago_sryo: pagoSryo,
      pago_stoken: pagoStoken,
      leth_codigo: codigo,
    })
    .select("id")
    .single();

  if (erroCompra || !compraCriada) {
    return { ok: false, mensagem: "Não foi possível registrar o pedido no banco." };
  }

  const compraId = Number(compraCriada.id);
  const motivoCompra = `Compra: ${item.nome} (${entrada.quantidade}x)`.slice(0, 200);

  const tarefasPosCompra: PromiseLike<unknown>[] = [];

  if (pagoSryo > 0) {
    tarefasPosCompra.push(
      service.from("ryo_transacoes").insert({
        jogador_id: uid,
        valor: -pagoSryo,
        saldo_apos: Math.max(0, Math.trunc(novoSryo)),
        tipo: "compra",
        motivo: motivoCompra,
        compra_id: compraId,
        moeda: "sryo",
      }),
    );
  }
  if (pagoStoken > 0) {
    tarefasPosCompra.push(
      service.from("ryo_transacoes").insert({
        jogador_id: uid,
        valor: -pagoStoken,
        saldo_apos: Math.max(0, Math.trunc(novoStoken)),
        tipo: "compra",
        motivo: motivoCompra,
        compra_id: compraId,
        moeda: "s_token",
      }),
    );
  }
  if (cupomId !== null) {
    tarefasPosCompra.push(
      service.from("cupons").update({ usos: cupomUsosAtual + 1 }).eq("id", cupomId),
      service.from("cupom_usos").insert({
        cupom_id: cupomId,
        jogador_id: uid,
        compra_id: compraId,
      }),
    );
  }

  tarefasPosCompra.push(
    service.from("player_notes").insert({
      jogador_id: uid,
      texto: `Entregar ${item.nome} (${entrada.quantidade}x) no RP · código ${codigo}`.slice(0, 300),
      tipo: "entrega",
      compra_id: compraId,
    }),
    service.from("audit_log").insert({
      ator_id: uid,
      acao: "compra",
      alvo_tabela: "compras",
      alvo_id: String(compraId),
      dados_depois: {
        item: item.nome,
        leth_item_id: stock.item_id,
        quantidade: entrada.quantidade,
        total,
        pago_sryo: pagoSryo,
        pago_stoken: pagoStoken,
        cupom: cupomCodigo,
        codigo,
      },
    }),
  );

  await Promise.allSettled(tarefasPosCompra);

  return {
    ok: true,
    data: {
      compra_id: compraId,
      preco_unit: precoUnit,
      total,
      pago_sryo: pagoSryo,
      pago_stoken: pagoStoken,
      saldo: novoSryo,
      saldo_stoken: novoStoken,
      codigo,
    },
    itemSlug: item.slug ? String(item.slug) : null,
    itemNome: item.nome ? String(item.nome) : null,
  };
}
