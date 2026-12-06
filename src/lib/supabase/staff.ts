import "server-only";
import { cache } from "react";
import { createServerSupabase, supabaseConfigurado } from "./server";

/**
 * Modo Staff = cargo DONO, ADM ou MOD (no Discord, gravado em profiles.cargo pela sincronização).
 * O MOD vira o cargo "staff": edita o site pelo Modo Staff, sem o painel /admin (migrations 0032 e 0038).
 *
 * Sempre devolve o cliente com a sessão do próprio jogador: as RPCs e a RLS conferem
 * o cargo de novo pelo auth.uid(). Nunca usar service_role aqui: com ele o auth.uid()
 * é nulo, as RPCs de staff recusam e as escritas diretas pulariam a RLS.
 *
 * Otimizado com `React.cache` (1 chamada de Auth + 1 leitura por PK em `profiles`
 * por requisição, sem carregar o catálogo de 246 cargos do Discord).
 */
type CargoBanco = "jogador" | "staff" | "admin" | "dono";

/** Lê sessão + cargo uma vez por requisição; os dois contextos abaixo reaproveitam. */
const lerCargoDaSessao = cache(async () => {
  if (!supabaseConfigurado()) {
    return { supabase: null, authenticated: false, cargo: null } as const;
  }

  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { supabase: null, authenticated: false, cargo: null } as const;
    }

    const { data: perfil } = await supabase
      .from("profiles")
      .select("cargo")
      .eq("id", user.id)
      .maybeSingle();

    return { supabase, authenticated: true, cargo: (perfil?.cargo ?? "jogador") as CargoBanco } as const;
  } catch {
    return { supabase: null, authenticated: false, cargo: null } as const;
  }
});

/**
 * Painel /admin, a área "STAFF" do menu (Garganta, missões, auditoria, cupons, combate…):
 * só DONO e ADM. O MOD (cargo staff) edita o site pelo Modo Staff, mas não entra aqui.
 */
export const getStaffContext = cache(async () => {
  const { supabase, authenticated, cargo } = await lerCargoDaSessao();
  const cargoStaff = cargo === "admin" || cargo === "dono";
  return { supabase: cargoStaff ? supabase : null, authenticated } as const;
});

/**
 * Ferramentas de edição do site: DONO, ADM ou o cargo staff (MOD do Discord).
 * Itens, eventos, mural, fichas, Arquivo Shinobi e recompensas. O banco confere
 * de novo com public.is_moderador() (migration 0032).
 */
export const getModeradorContext = cache(async () => {
  const { supabase, authenticated, cargo } = await lerCargoDaSessao();
  const pode = cargo === "admin" || cargo === "dono" || cargo === "staff";
  return { supabase: pode ? supabase : null, authenticated } as const;
});
