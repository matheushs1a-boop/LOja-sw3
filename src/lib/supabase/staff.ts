import "server-only";
import { verificarPermissaoAdminServidor } from "@/lib/discord/roles/permissions";
import { createServerSupabase } from "./server";

/**
 * Modo Staff = cargo DONO ou ADM (no Discord, gravado em profiles.cargo pela sincronização).
 *
 * Sempre devolve o cliente com a sessão do próprio jogador: as RPCs e a RLS conferem
 * o cargo de novo pelo auth.uid(). Nunca usar service_role aqui: com ele o auth.uid()
 * é nulo, as RPCs de staff recusam e as escritas diretas pulariam a RLS.
 */
export async function getStaffContext() {
  const { contexto, policy } = await verificarPermissaoAdminServidor();

  if (!contexto) {
    return { supabase: null, authenticated: false, policy } as const;
  }

  const cargoStaff = contexto.dbCargo === "admin" || contexto.dbCargo === "dono";
  if (!cargoStaff) {
    return { supabase: null, authenticated: true, policy } as const;
  }

  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user && user.id === contexto.userId) {
      return { supabase, authenticated: true, policy } as const;
    }
  } catch {
    // Sem sessão do Supabase: precisa entrar de novo pelo Discord.
  }

  // Tem o cargo, mas a sessão do banco expirou: o painel pede novo login.
  return { supabase: null, authenticated: false, policy } as const;
}
