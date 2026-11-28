import { redirect } from "next/navigation";
import { getStaffContext } from "@/lib/supabase/staff";
import AdminLayoutContent from "./AdminLayoutContent";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { authenticated, supabase } = await getStaffContext();
  if (!authenticated) redirect("/auth/login");
  if (!supabase) redirect("/loja");
  return <AdminLayoutContent>{children}</AdminLayoutContent>;
}
