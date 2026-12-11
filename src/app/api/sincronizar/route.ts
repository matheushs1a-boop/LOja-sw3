import { NextResponse } from "next/server";
import { hashEtagRapido } from "@/lib/supabase/cache-publico";
import { carregarCatalogo, carregarDetalhesItem } from "@/lib/supabase/catalogo";
import { getSupabaseSession, supabaseConfigurado } from "@/lib/supabase/server";
import { carregarDadosIniciais, carregarFinanceiro, carregarPostsMural } from "@/lib/supabase/bootstrap";
import { idsEstoque } from "@/lib/sincronizacao";
import { registrarSincronizacao } from "@/lib/telemetria-sincronizacao";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const SEM_CACHE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const estoqueAnonimo = new Map<string, { corpo: string; etag: string; expira: number }>();

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const escopo = params.get("escopo");
  if (escopo !== null && !["catalogo", "estoque", "staff", "detalhe-item", "detalhe-evento", "mural", "financeiro"].includes(escopo)) {
    return NextResponse.json({ erro: "escopo_invalido" }, { status: 400, headers: SEM_CACHE });
  }
  if (request.headers.get("Sec-Fetch-Site") === "cross-site") {
    return NextResponse.json({ erro: "origem_invalida" }, { status: 403, headers: SEM_CACHE });
  }
  const amostra = process.env.SW3_TELEMETRIA_SINCRONIZACAO === "1" && Math.random() < 0.01;
  if (!amostra) return sincronizar(request, params, escopo);

  const inicio = performance.now();
  const resposta = await sincronizar(request, params, escopo);
  await registrarSincronizacao(escopo ?? "inicial", resposta, inicio);
  return resposta;
}

async function sincronizar(request: Request, params: URLSearchParams, escopo: string | null) {
  if (escopo !== "estoque" && escopo !== "catalogo" && escopo !== "detalhe-item" && escopo !== "detalhe-evento" && escopo !== "mural" && escopo !== "financeiro") {
    const pagina = params.get("pagina");
    // "staff" fica aceito por compatibilidade com abas antigas, mas lê o mesmo que o completo:
    // a lista de jogadores vem só de /admin (carregarDadosStaffAction).
    return responder(await carregarDadosIniciais(false,
      pagina === "perfil" || pagina === "mural" || pagina === "outra" ? pagina : undefined), request);
  }
  if (!supabaseConfigurado()) return responder(null, request);

  const idsRaw = params.get("ids");
  const ids = idsRaw === null || idsRaw.length > 1024 ? null : idsEstoque(idsRaw.split(",").map(Number));
  const id = Number(params.get("id"));
  const estilo = params.get("estilo");
  if ((idsRaw !== null && (!ids || escopo !== "estoque"))
    || (escopo === "detalhe-evento" && (!Number.isSafeInteger(id) || id < 1))
    || (escopo === "detalhe-item" && (!Number.isSafeInteger(id) || id < 1 || (estilo && !/^[a-z0-9_-]{1,100}$/.test(estilo))))) {
    return NextResponse.json({ erro: "parametros_invalidos" }, { status: 400, headers: SEM_CACHE });
  }

  const anonimo = escopo === "estoque" && params.get("fresco") !== "1" && !request.headers.has("cookie") && !request.headers.has("authorization");
  const chave = ids?.join(",") ?? "*";
  const pronto = anonimo ? estoqueAnonimo.get(chave) : undefined;
  if (pronto && pronto.expira > Date.now()) return enviar(pronto, request, true);

  const { supabase, user, error } = await getSupabaseSession();
  if (error && error.name !== "AuthSessionMissingError") return responder(null, request);
  if (escopo === "financeiro") {
    if (!user) return NextResponse.json(null, { status: 401, headers: SEM_CACHE });
    return responder(await carregarFinanceiro(supabase, user.id, params.get("pagina") === "perfil", request.signal), request);
  }
  if (escopo === "mural") {
    const mural = await carregarPostsMural(supabase, user?.id);
    return responder({ posts: mural.posts, leituraFalhou: Boolean(mural.error), usuarioId: user?.id ?? null }, request);
  }
  if (escopo === "detalhe-evento") {
    const res = await supabase.from("eventos").select("requisito,local_rp,detalhes")
      .eq("id", id).abortSignal(request.signal).maybeSingle();
    if (res.error?.code === "42703") {
      const legado = await supabase.from("eventos").select("id").eq("id", id)
        .abortSignal(request.signal).maybeSingle();
      return responder(legado.data ? { requisito: null, localRp: null, detalhes: null } : null, request);
    }
    return responder(res.data ? {
      requisito: res.data.requisito, localRp: res.data.local_rp, detalhes: res.data.detalhes,
    } : null, request);
  }
  if (escopo === "detalhe-item") {
    const dados = await carregarDetalhesItem(supabase, id, estilo);
    return responder(dados, request);
  }
  if (escopo === "estoque") {
    let parcial = Boolean(ids);
    let res = ids
      ? await supabase.rpc("vitrine_iro_itens", { p_ids: ids }).abortSignal(request.signal)
      : await supabase.rpc("vitrine_iro").abortSignal(request.signal);
    if (parcial && (res.error?.code === "PGRST202" || res.error?.code === "42883")) {
      parcial = false;
      res = await supabase.rpc("vitrine_iro").abortSignal(request.signal);
    }
    return responder(res.error ? null : {
      linhas: res.data, parcial, usuarioId: user?.id ?? null, leituraFalhou: false,
    }, request, anonimo && !user ? chave : undefined);
  }
  // Jogador e visitante: o mesmo pacote do cache compartilhado. A staff (que vê itens
  // ocultos) lê ao vivo com a própria sessão.
  // Cargo lido com a sessão que a rota já tem (getModeradorContext chamaria getUser de novo:
  // fora do render, o React.cache não reaproveita). Mesma regra: admin, dono ou staff (MOD).
  let staff = false;
  if (user) {
    const { data: perfil } = await supabase.from("profiles").select("cargo").eq("id", user.id).maybeSingle();
    staff = perfil?.cargo === "admin" || perfil?.cargo === "dono" || perfil?.cargo === "staff";
  }
  const catalogo = await carregarCatalogo(supabase, !staff);
  return responder({ ...catalogo, usuarioId: user?.id ?? null }, request);
}

async function responder<T>(dados: T | null, request: Request, chave?: string) {
  if (!dados || (dados as { leituraFalhou?: boolean }).leituraFalhou) {
    return NextResponse.json({ erro: "indisponivel" }, { status: 503, headers: SEM_CACHE });
  }
  const corpo = JSON.stringify(dados);
  const etag = hashEtagRapido(corpo);
  if (chave !== undefined) {
    if (estoqueAnonimo.size >= 64) estoqueAnonimo.delete(estoqueAnonimo.keys().next().value!);
    estoqueAnonimo.set(chave, { corpo, etag, expira: Date.now() + 2_000 });
  }
  return enviar({ corpo, etag }, request);
}

function enviar({ corpo, etag }: { corpo: string; etag: string }, request: Request, reutilizado = false) {
  const headers = { ...SEM_CACHE, ETag: etag, "Server-Timing": reutilizado ? "snapshot;desc=hit" : "snapshot;desc=miss" };
  if (request.headers.get("if-none-match")?.split(",").some((valor) => {
    const candidato = valor.trim();
    return candidato === "*" || candidato.replace(/^W\//, "") === etag;
  })) {
    return new NextResponse(null, { status: 304, headers });
  }
  return new NextResponse(corpo, { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
}
