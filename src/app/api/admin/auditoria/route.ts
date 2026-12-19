import { getStaffContext } from "@/lib/supabase/staff";
import { getSupabaseSession } from "@/lib/supabase/server";
import {
  analisarMudancaAuditoria,
  categoriaVisualAuditoria,
  descreverAcaoAuditoria,
  descreverAlvoAuditoria,
  formatarDataHoraAuditoria,
  parsearAcaoAuditoria,
  TIPOS_AUDITORIA,
} from "@/lib/auditoria";
import type { PerfilAuditoriaRelacionado, RegistroAuditoria, RegistroAuditoriaDetalhePayload } from "@/types";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const exportacoes = new Map<string, AbortController>();
const ID = /^[1-9]\d{0,18}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const DATA_BR = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function dataValida(data: string | null) {
  if (!data) return true;
  const instante = new Date(data);
  return /^\d{4}-\d{2}-\d{2}$/.test(data) && Number.isFinite(instante.getTime())
    && instante.toISOString().slice(0, 10) === data;
}

interface LinhaAuditoria {
  id: string;
  created_at: string;
  staff: string;
  acao: string;
  tipo: string;
  dados_antes?: unknown;
  dados_depois?: unknown;
}

function valorAuditado(valor: unknown) {
  return valor == null ? "—" : JSON.stringify(valor);
}

function celulaCsv(valor: string) {
  const texto = /^[\s\uFEFF]*[=+@-]/.test(valor) ? `'${valor}` : valor;
  return `"${texto.replace(/"/g, '""')}"`;
}

function coletarUuids(registro: {
  ator_id?: string | null;
  alvo_id?: string | null;
  dados_antes?: unknown;
  dados_depois?: unknown;
}): string[] {
  const encontrados = new Set<string>();
  const tentar = (valor: unknown) => {
    if (typeof valor !== "string") return;
    const limpo = valor.trim();
    if (UUID.test(limpo)) {
      encontrados.add(limpo);
      return;
    }
    // Ex.: inventario "<uuid>:<item_id>"
    const parte = limpo.split(":")[0];
    if (parte && UUID.test(parte)) encontrados.add(parte);
  };

  tentar(registro.ator_id);
  tentar(registro.alvo_id);

  const explorarObjeto = (obj: unknown) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;
    for (const v of Object.values(obj as Record<string, unknown>)) {
      if (encontrados.size >= 8) break;
      tentar(v);
    }
  };
  explorarObjeto(registro.dados_antes);
  explorarObjeto(registro.dados_depois);
  return Array.from(encontrados).slice(0, 8);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const modo = params.get("modo");
  const detalhe = params.get("registro");
  const antes = params.get("antes");
  const id = params.get("id");
  const de = params.get("de");
  const ate = params.get("ate");
  const tipo = params.get("tipo");
  const jogador = params.get("jogador");
  const busca = params.get("q") ?? "";
  const staff = params.get("staff");
  if ((modo !== null && modo !== "csv") || (detalhe !== null && !ID.test(detalhe))
    || ((antes !== null || id !== null) && (!antes || !id || !ISO.test(antes) || !Number.isFinite(Date.parse(antes)) || !ID.test(id)))
    || !dataValida(de) || !dataValida(ate) || (de && ate && de > ate)
    || (tipo !== null && !Object.hasOwn(TIPOS_AUDITORIA, tipo))
    || (jogador !== null && !UUID.test(jogador)) || busca.length > 120 || (staff?.length ?? 0) > 120
  ) return Response.json(null, { status: 400, headers });

  const { supabase, authenticated } = await getStaffContext();
  if (!supabase) return Response.json(null, { status: authenticated ? 403 : 401, headers });

  if (detalhe !== null) {
    const { data, error } = await supabase
      .from("audit_log")
      .select("id,created_at,ator_id,acao,alvo_tabela,alvo_id,dados_antes,dados_depois")
      .eq("id", detalhe)
      .abortSignal(request.signal)
      .maybeSingle();
    if (error || !data) return Response.json(null, { status: error ? 503 : 404, headers });

    const uuids = coletarUuids(data);
    let perfisRelacionados: Record<string, PerfilAuditoriaRelacionado> | undefined;
    if (uuids.length > 0) {
      const { data: perfis } = await supabase
        .from("profiles")
        .select("id,nome_ninja,discord_username")
        .in("id", uuids)
        .abortSignal(request.signal);
      if (perfis && perfis.length > 0) {
        perfisRelacionados = {};
        for (const p of perfis) {
          perfisRelacionados[p.id] = {
            nome: p.nome_ninja || p.discord_username || "Jogador",
            usuario: p.discord_username ?? null,
          };
        }
      }
    }

    const payload: RegistroAuditoriaDetalhePayload = {
      valorAnterior: valorAuditado(data.dados_antes),
      valorNovo: valorAuditado(data.dados_depois),
      acaoCodigo: data.acao,
      alvoTabela: data.alvo_tabela,
      alvoId: data.alvo_id,
      criadoEmIso: data.created_at,
      dadosAntes: data.dados_antes,
      dadosDepois: data.dados_depois,
      perfisRelacionados,
    };
    return Response.json(payload, { headers });
  }

  const consultar = (cursorData: string | null, cursorId: string | null, exportar: boolean, signal: AbortSignal) =>
    supabase.rpc("auditoria_pagina", {
      p_antes: cursorData, p_id: cursorId, p_busca: busca, p_staff: staff, p_jogador: jogador,
      p_de: de, p_ate: ate, p_tipo: tipo, p_exportar: exportar,
    }).abortSignal(signal);

  if (modo === "csv") {
    const { user } = await getSupabaseSession();
    if (!user) return Response.json(null, { status: 401, headers });
    if (exportacoes.has(user.id)) {
      return Response.json(null, { status: 429, headers: { ...headers, "Retry-After": "5" } });
    }
    const controller = new AbortController();
    exportacoes.set(user.id, controller);
    const signal = AbortSignal.any([controller.signal, request.signal, AbortSignal.timeout(60_000)]);
    const limpar = () => {
      if (exportacoes.get(user.id) === controller) exportacoes.delete(user.id);
      signal.removeEventListener("abort", limpar);
    };
    signal.addEventListener("abort", limpar, { once: true });
    try {
      let lote = await consultar(null, null, true, signal);
      if (lote.error) {
        limpar();
        return Response.json(null, { status: 503, headers });
      }
      const encoder = new TextEncoder();
      let enviados = 0;
      const stream = new ReadableStream<Uint8Array>({
        start(stream) {
          stream.enqueue(
            encoder.encode(
              "\uFEFF" +
                [
                  "Data (Brasília)",
                  "Horário",
                  "Categoria",
                  "Quem fez",
                  "Ação",
                  "Alvo",
                  "O que mudou / Resumo",
                  "Como era antes",
                  "Como ficou depois",
                ]
                  .map(celulaCsv)
                  .join(";") +
                "\r\n",
            ),
          );
        },
        async pull(stream) {
          try {
            if (signal.aborted || lote.error) throw new Error("Exportação interrompida.");
            const linhas = (lote.data ?? []) as LinhaAuditoria[];
            const csv = linhas
              .map((l) => {
                const dt = formatarDataHoraAuditoria(l.created_at);
                const partes = parsearAcaoAuditoria(l.acao);
                const cat = categoriaVisualAuditoria(partes.acaoCodigo, partes.alvoTabela, l.tipo);
                const tituloAcao = descreverAcaoAuditoria(
                  partes.acaoCodigo,
                  partes.alvoTabela,
                  l.dados_antes,
                  l.dados_depois,
                );
                const alvo = descreverAlvoAuditoria(
                  partes.alvoTabela,
                  partes.alvoId,
                  undefined,
                  l.dados_antes,
                  l.dados_depois,
                );
                const analise = analisarMudancaAuditoria({
                  acaoCodigo: partes.acaoCodigo,
                  alvoTabela: partes.alvoTabela,
                  alvoId: partes.alvoId,
                  autor: l.staff,
                  dadosAntes: l.dados_antes,
                  dadosDepois: l.dados_depois,
                });
                return (
                  [
                    dt?.data ?? DATA_BR.format(new Date(l.created_at)),
                    dt?.hora ?? "",
                    cat.rotulo,
                    l.staff,
                    tituloAcao,
                    alvo ?? "—",
                    analise.resumoCurto,
                    valorAuditado(l.dados_antes),
                    valorAuditado(l.dados_depois),
                  ]
                    .map(celulaCsv)
                    .join(";") + "\r\n"
                );
              })
              .join("");
            stream.enqueue(encoder.encode(csv));
            enviados += linhas.length;
            const ultima = linhas.at(-1);
            if (!ultima || linhas.length < 50 || enviados >= 300) {
              limpar();
              stream.close();
              return;
            }
            lote = await consultar(ultima.created_at, ultima.id, true, signal);
          } catch (error) {
            limpar();
            stream.error(error);
          }
        },
        cancel() {
          controller.abort();
          limpar();
        },
      });
      return new Response(stream, { headers: {
        ...headers,
        "Content-Type": "text/csv;charset=utf-8",
        "Content-Disposition": 'attachment; filename="auditoria-sw3.csv"',
      } });
    } catch {
      limpar();
      return Response.json(null, { status: 503, headers });
    }
  }

  const { data, error } = await consultar(antes, id, false, request.signal);
  if (error) return Response.json(null, { status: 503, headers });
  const linhas = ((data ?? []) as LinhaAuditoria[]).slice(0, 30);
  const registros: RegistroAuditoria[] = linhas.map((l) => ({
    id: l.id,
    horario: DATA_BR.format(new Date(l.created_at)),
    criadoEmIso: l.created_at,
    staff: l.staff,
    acao: l.acao,
    tipo: l.tipo,
  }));
  const ultima = linhas.at(-1);
  const proximo = (data?.length ?? 0) > 30 && ultima ? { antes: ultima.created_at, id: ultima.id } : null;
  return Response.json({ registros, proximo }, { headers });
}
