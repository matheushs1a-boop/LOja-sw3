import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CABECALHO_ASSINATURA, CABECALHO_EMAIL, CABECALHO_UID, segredoProxy } from "@/lib/supabase/usuario-proxy";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let usuario: { id: string; email: string | null } | null = null;
  let cookiesNovos: { name: string; value: string; options: CookieOptions }[] = [];
  const encaminhar = () => {
    const headers = new Headers(request.headers);
    // Nunca aceita estes cabeçalhos vindos do navegador.
    headers.delete(CABECALHO_UID);
    headers.delete(CABECALHO_EMAIL);
    headers.delete(CABECALHO_ASSINATURA);
    if (usuario) {
      headers.set(CABECALHO_UID, usuario.id);
      if (usuario.email) headers.set(CABECALHO_EMAIL, usuario.email);
      headers.set(CABECALHO_ASSINATURA, segredoProxy());
    }
    const { pathname } = request.nextUrl;
    headers.set("x-sw3-pagina", pathname === "/perfil" ? "perfil" : pathname === "/mural" ? "mural" : "outra");
    const response = NextResponse.next({ request: { headers } });
    for (const { name, value, options } of cookiesNovos) response.cookies.set(name, value, options);
    return response;
  };
  if (!url || !key) return encaminhar();
  // Visitante sem sessão: não há token para renovar, então não consulta o
  // Supabase Auth (economiza uma chamada de rede e CPU em cada página).
  const temSessao = request.cookies.getAll().some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"));
  if (!temSessao) return encaminhar();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values: { name: string; value: string; options: CookieOptions }[]) {
        for (const { name, value } of values) request.cookies.set(name, value);
        cookiesNovos = values;
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  if (user) usuario = { id: user.id, email: user.email ?? null };
  return encaminhar();
}

export const config = {
  matcher: ["/((?!api/|auth/|_next/|favicon.ico|.*\\.[^/]+$).*)"],
};
