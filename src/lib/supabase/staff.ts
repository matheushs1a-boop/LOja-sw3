import "server-only";
import { verificarPermissaoAdminServidor } from "@/lib/discord/roles/permissions";
import { supabaseBridgeDisponivel } from "@/lib/discord/supabase-bridge";
import { createServerSupabase, createServiceSupabase } from "./server";

export async function getStaffContext() {
  const { autorizado, contexto, policy } = await verificarPermissaoAdminServidor();

  if (!contexto) {
    return { supabase: null, authenticated: false, policy } as const;
  }

  if (!autorizado) {
    return { supabase: null, authenticated: true, policy } as const;
  }

  // Usa cliente SSR autenticado quando existe sessão Supabase; senão usa service_role validado pela política.
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user && (contexto.dbCargo === "admin" || contexto.dbCargo === "dono")) {
      return { supabase, authenticated: true, policy } as const;
    }
  } catch {
    // Fallback para service_role abaixo
  }

  if (supabaseBridgeDisponivel()) {
    return { supabase: createServiceSupabase(), authenticated: true, policy } as const;
  }

  return { supabase: null, authenticated: true, policy } as const;
}
