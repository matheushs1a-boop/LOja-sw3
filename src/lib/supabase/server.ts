import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { assinaturaValida, CABECALHO_ASSINATURA, CABECALHO_EMAIL, CABECALHO_UID } from "./usuario-proxy";

export function supabaseConfigurado() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export async function createServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Configure o acesso público do Supabase.");
  const store = await cookies();

  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(values: { name: string; value: string; options: CookieOptions }[]) {
        try {
          for (const { name, value, options } of values) {
            store.set(name, value, options);
          }
        } catch {
          // O proxy renova os cookies antes dos Server Components.
        }
      },
    },
  });
}

export function createPublicSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Configure o acesso público do Supabase.");

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Configure o acesso de servidor do Supabase.");

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** `sub` do access token guardado no cookie (decodificado localmente; não confere assinatura). */
async function subDoCookie(supabase: Awaited<ReturnType<typeof createServerSupabase>>): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const corpo = token?.split(".")[1];
    if (!corpo) return null;
    const json = JSON.parse(atob(corpo.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof json.sub === "string" ? json.sub : null;
  } catch {
    return null;
  }
}

/** Id conferido pelo proxy nesta mesma requisição (ver usuario-proxy.ts), ou null. */
async function usuarioConferidoPeloProxy(): Promise<User | null> {
  try {
    const h = await headers();
    const id = h.get(CABECALHO_UID);
    if (!id || !/^[0-9a-f-]{36}$/i.test(id) || !assinaturaValida(h.get(CABECALHO_ASSINATURA))) return null;
    return {
      id,
      email: h.get(CABECALHO_EMAIL) ?? undefined,
      aud: "authenticated",
      app_metadata: {},
      user_metadata: {},
      created_at: "",
    } as User;
  } catch {
    return null;
  }
}

/**
 * Compartilha cliente e verificação Auth entre os Server Components da requisição.
 * Se o proxy já conferiu o login nesta requisição, reaproveita (sem outra chamada a
 * /auth/v1/user). O `user` então só tem id e e-mail: quem precisar de metadados
 * deve ler da tabela profiles, nunca de user_metadata (que o próprio usuário edita).
 */
export const getSupabaseSession = cache(async () => {
  const supabase = await createServerSupabase();
  const conferido = await usuarioConferidoPeloProxy();
  // Defesa extra: o id do proxy precisa ser o mesmo do token no cookie desta requisição
  // (lido localmente, sem rede). Mesmo com o segredo vazado, não dá para virar outra pessoa.
  if (conferido && (await subDoCookie(supabase)) === conferido.id) {
    return { supabase, user: conferido, error: null };
  }
  const { data: { user }, error } = await supabase.auth.getUser();
  return { supabase, user, error };
});
