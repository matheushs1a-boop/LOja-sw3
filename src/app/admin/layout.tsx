import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/bootstrap";
import { getStaffContext } from "@/lib/supabase/staff";
import AdminLayoutContent from "./AdminLayoutContent";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Em produção (Supabase configurado), valida sessão e cargo exclusivamente no servidor.
  if (isSupabaseConfigured()) {
    const { authenticated, supabase } = await getStaffContext();
    if (!authenticated) redirect("/auth/login");
    if (!supabase) redirect("/loja");
  }

  return <AdminLayoutContent>{children}</AdminLayoutContent>;
}
