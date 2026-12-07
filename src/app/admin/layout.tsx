import "@/components/staff-combate.css";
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
  // Sem banco configurado não existe painel: nunca libera acesso.
  if (!isSupabaseConfigured()) redirect("/loja");

  // Valida sessão e cargo exclusivamente no servidor.
  const { authenticated, supabase } = await getStaffContext();
  if (!authenticated) redirect("/auth/discord?next=/admin");
  if (!supabase) redirect("/loja");
  return <AdminLayoutContent>{children}</AdminLayoutContent>;
}
