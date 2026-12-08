import { NextResponse } from "next/server";
import { carregarDadosIniciais } from "@/lib/supabase/bootstrap";
import { hashEtagRapido } from "@/lib/supabase/cache-publico";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const SEM_CACHE = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/**
 * Mesmos dados que o layout carrega, lidos na hora com a sessão de quem pede (RLS).
 * Usado pela sincronização automática. A resposta é pessoal: nunca pode ir para cache.
 * ETag rápido (FNV-1a 64 bits): evita SHA-256 em memória no Worker e responde 304 sem corpo.
 */
export async function GET(request: Request) {
  const dados = await carregarDadosIniciais();
  const ok = dados && !dados.leituraFalhou;
  if (!ok) {
    return NextResponse.json({ erro: "indisponivel" }, { status: 503, headers: SEM_CACHE });
  }
  const corpo = JSON.stringify(dados);
  const etag = hashEtagRapido(corpo);
  const etagsRecebidos = request.headers.get("if-none-match")?.split(",");
  if (etagsRecebidos?.some((valor) => {
    const candidato = valor.trim();
    return candidato === "*" || candidato.replace(/^W\//, "") === etag;
  })) {
    return new NextResponse(null, { status: 304, headers: { ...SEM_CACHE, ETag: etag } });
  }
  return new NextResponse(corpo, {
    status: 200,
    headers: { ...SEM_CACHE, ETag: etag, "Content-Type": "application/json; charset=utf-8" },
  });
}
