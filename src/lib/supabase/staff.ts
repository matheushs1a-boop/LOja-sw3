import "server-only";
import { cache } from "react";
import { createServerSupabase, supabaseConfigurado } from "./server";

/**
 * Modo Staff = cargo DONO ou ADM (no Discord, gravado em profiles.cargo pela sincronização).
 *
 * Sempre devolve o cliente com a sessão do próprio jogador: as RPCs e a RLS conferem
 * o cargo de novo pelo auth.uid(). Nunca usar service_role aqui: com ele o auth.uid()
 * é nulo, as RPCs de staff recusam e as escritas diretas pulariam a RLS.
 *
 * Otimizado com `React.cache` (1 chamada de Auth + 1 leitura por PK em `profiles`
 * por requisição, sem carregar o catálogo de 246 cargos do Discord).
 */
export const getStaffContext = cache(async () => {
  if (!supabaseConfigurado()) {
    return { supabase: null, authenticated: false } as const;
  }

  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { supabase: null, authenticated: false } as const;
    }

    const { data: perfil } = await supabase
      .from("profiles")
      .select("cargo")
      .eq("id", user.id)
      .maybeSingle();

    const cargoStaff = perfil?.cargo === "admin" || perfil?.cargo === "dono";
    if (!cargoStaff) {
      return { supabase: null, authenticated: true } as const;
    }

    return { supabase, authenticated: true } as const;
  } catch {
    return { supabase: null, authenticated: false } as const;
  }
});
