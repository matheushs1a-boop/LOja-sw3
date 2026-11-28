import { NextResponse } from "next/server";
import { appUrl } from "@/lib/supabase/origin";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code");
  if (!code) return new Response("Código de login ausente.", { status: 400 });

  const supabase = createServerSupabase();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return new Response("Não foi possível concluir o login.", { status: 401 });

  // O trigger on_auth_user_created cria o perfil e seus valores iniciais.
  return NextResponse.redirect(appUrl("/loja"));
}
