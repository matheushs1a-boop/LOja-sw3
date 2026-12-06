import { NextResponse } from "next/server";
import { appUrl } from "@/lib/supabase/origin";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const destination = appUrl("/loja");
  if (request.headers.get("origin") !== destination.origin) {
    return new Response("Origem não autorizada.", { status: 403 });
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return new Response("Não foi possível sair da conta.", { status: 502 });

  return NextResponse.redirect(destination, 303);
}
