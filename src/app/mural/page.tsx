import { carregarMuralDaPagina } from "@/lib/supabase/bootstrap";
import { MuralCliente } from "./MuralCliente";

export default async function MuralPage() {
  const { posts, falhou } = await carregarMuralDaPagina();
  return <MuralCliente posts={posts} falhou={falhou} />;
}
