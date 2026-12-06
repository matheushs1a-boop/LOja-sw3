import { NextResponse } from "next/server";
import { carregarDadosIniciais } from "@/lib/supabase/bootstrap";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const SEM_CACHE = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/**
 * Mesmos dados que o layout carrega, lidos na hora com a sessão de quem pede (RLS).
 * Usado pela sincronização automática. A resposta é pessoal: nunca pode ir para cache.
 * ETag: se nada mudou desde a última leitura da aba, responde 304 sem corpo.
 */
export async function GET(request: Request) {
  const dados = await carregarDadosIniciais();
  const ok = dados && !dados.leituraFalhou;
  if (!ok) {
    return NextResponse.json({ erro: "indisponivel" }, { status: 503, headers: SEM_CACHE });
  }
  const corpo = JSON.stringify(dados);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(corpo));
  const etag = `"${Array.from(new Uint8Array(hash).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("")}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: { ...SEM_CACHE, ETag: etag } });
  }
  return new NextResponse(corpo, {
    status: 200,
    headers: { ...SEM_CACHE, ETag: etag, "Content-Type": "application/json; charset=utf-8" },
  });
}
