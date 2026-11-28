import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { getStaffContext } from "@/lib/supabase/staff";
import AdminLayoutContent from "./AdminLayoutContent";

// O cargo é conferido a CADA acesso. Nunca deixe esta rota ser gerada no build.
export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    // Só em desenvolvimento: prévia com dados de teste (mock).
    // Em produção, faltar a configuração é erro, nunca acesso liberado.
    if (process.env.NODE_ENV === "production") redirect("/loja");
    return <AdminLayoutContent>{children}</AdminLayoutContent>;
  }

  // Valida sessão e cargo exclusivamente no servidor.
  const { authenticated, supabase } = await getStaffContext();
  if (!authenticated) redirect("/auth/login");
  if (!supabase) redirect("/loja");
  return <AdminLayoutContent>{children}</AdminLayoutContent>;
}
