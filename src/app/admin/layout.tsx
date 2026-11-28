import { redirect } from "next/navigation";
import { supabaseConfigurado } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/supabase/staff";
import AdminLayoutContent from "./AdminLayoutContent";

// O cargo é conferido a CADA acesso. Nunca deixe esta rota ser gerada no build.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Só em desenvolvimento e sem Supabase: abre a prévia com dados de teste (mock).
  // Em produção, faltar a configuração é erro, nunca acesso liberado.
  if (!supabaseConfigurado() && process.env.NODE_ENV !== "production") {
    return <AdminLayoutContent>{children}</AdminLayoutContent>;
  }
  const { authenticated, supabase } = await getStaffContext();
  if (!authenticated) redirect("/auth/login");
  if (!supabase) redirect("/loja");
  return <AdminLayoutContent>{children}</AdminLayoutContent>;
}
