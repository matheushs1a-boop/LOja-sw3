import { getStaffContext } from "@/lib/supabase/staff";
import type { ClaSpin, OrigemSpin } from "@/lib/spin-clas";
import { PainelSpinStaff, type EstadoJogadorSpin, type RegistroSpin } from "./PainelSpinStaff";

export const dynamic = "force-dynamic";

export default async function AdminSpinPage() {
  const { supabase } = await getStaffContext();
  if (!supabase) return null; // o layout já redireciona

  const [clas, estados, historico] = await Promise.all([
    supabase.from("spin_clas").select("id, nome, cor, icone, peso, ativo").order("id"),
    supabase.from("spin_clas_jogador").select("jogador_id, gratis_usado, extras, cla_nome"),
    supabase.from("spin_clas_historico").select("id, jogador_id, cla_nome, origem, criado_em").order("criado_em", { ascending: false }).limit(300),
  ]);
  const erro = clas.error ?? estados.error ?? historico.error;
  const naoAtivado = erro && ["42P01", "PGRST205", "PGRST202"].includes(erro.code ?? "");

  return (
    <PainelSpinStaff
      erro={erro ? (naoAtivado ? "nao_ativado" : "falha") : null}
      clas={(clas.data ?? []) as ClaSpin[]}
      estados={(estados.data ?? []).map((e) => ({
        jogadorId: e.jogador_id as string,
        gratisUsado: Boolean(e.gratis_usado),
        extras: Number(e.extras) || 0,
        cla: (e.cla_nome as string | null) ?? null,
      })) satisfies EstadoJogadorSpin[]}
      historico={(historico.data ?? []).map((h) => ({
        id: Number(h.id),
        jogadorId: h.jogador_id as string,
        cla: h.cla_nome as string,
        origem: h.origem as OrigemSpin,
        em: h.criado_em as string,
      })) satisfies RegistroSpin[]}
    />
  );
}
