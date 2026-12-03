import { NextResponse } from "next/server";
import { carregarDadosIniciais } from "@/lib/supabase/bootstrap";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

/**
 * Mesmos dados que o layout carrega, lidos na hora com a sessão de quem pede (RLS).
 * Usado pela sincronização automática. A resposta é pessoal: nunca pode ir para cache.
 */
export async function GET() {
  const dados = await carregarDadosIniciais();
  const ok = dados && !dados.leituraFalhou;
  return NextResponse.json(ok ? dados : { erro: "indisponivel" }, {
    status: ok ? 200 : 503,
    headers: { "Cache-Control": "private, no-store" },
  });
}
