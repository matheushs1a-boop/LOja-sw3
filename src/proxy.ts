import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const encaminhar = () => {
    const headers = new Headers(request.headers);
    const { pathname } = request.nextUrl;
    headers.set("x-sw3-pagina", pathname === "/perfil" ? "perfil" : pathname === "/mural" ? "mural" : "outra");
    headers.set("x-sw3-carregar-staff", pathname === "/admin" || pathname.startsWith("/admin/") ? "1" : "0");
    return NextResponse.next({ request: { headers } });
  };
  let response = encaminhar();
  if (!url || !key) return response;
  // Visitante sem sessão: não há token para renovar, então não consulta o
  // Supabase Auth (economiza uma chamada de rede e CPU em cada página).
  const temSessao = request.cookies.getAll().some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"));
  if (!temSessao) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values: { name: string; value: string; options: CookieOptions }[]) {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = encaminhar();
        for (const { name, value, options } of values) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ["/((?!api/|auth/|_next/|favicon.ico|.*\\.[^/]+$).*)"],
};
