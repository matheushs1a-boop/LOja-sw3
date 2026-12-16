import type { Metadata } from "next";
import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";
import { getModeradorContext } from "@/lib/supabase/staff";
import { lerSecoesRyo } from "@/lib/loja-ryo";
import type { ContaRyo, DetalheItemRyo } from "@/app/loja/ryo-actions";
import { LojaRyoItemCliente } from "./LojaRyoItemCliente";

// Página completa de um item da Loja de Ryō (itens do bot, ID 1000+).
// Como a aba, fica só para a staff: o cargo é conferido aqui e de novo no banco (ryo_item_detalhe).
export const metadata: Metadata = {
  title: { absolute: "Item da Loja de Ryō · Loja SW3" },
  robots: { index: false, follow: false },
};

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <section className="empty" style={{ marginTop: 24 }}>
      <b>
        <NarutoText>{titulo}</NarutoText>
      </b>
      {texto}
      <br />
      <br />
      <Link href="/loja" className="btn sec sm">
        <NarutoText>Voltar para a loja</NarutoText>
      </Link>
    </section>
  );
}

export default async function ItemRyoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await getModeradorContext();
  if (!supabase) {
    return <Aviso titulo="Loja de Ryō" texto="A Loja de Ryō está liberada só para a staff por enquanto." />;
  }
  if (!/^[0-9]{4,6}$/.test(id)) {
    return <Aviso titulo="Item não encontrado" texto="Este item não existe na Loja de Ryō." />;
  }
  const [det, conta, secoes] = await Promise.all([
    supabase.rpc("ryo_item_detalhe", { p_item_id: id }),
    supabase.rpc("meu_ryo"),
    supabase.rpc("ryo_secoes_lista"),
  ]);
  if (det.error) {
    console.error("ryo_item_detalhe:", det.error.message);
    return <Aviso titulo="A Loja de Ryō não respondeu" texto="Não conseguimos ler este item agora. Tente de novo em instantes." />;
  }
  if (!det.data) {
    return <Aviso titulo="Item não encontrado" texto="Este item não existe mais na Loja de Ryō (pode ter sido excluído)." />;
  }
  const d = det.data as DetalheItemRyo;
  const detalhe: DetalheItemRyo = {
    ...d,
    valor: Number(d.valor),
    quantidade: Number(d.quantidade),
    usos: Number(d.usos),
    notas: d.notas.map((n) => ({ ...n, id: Number(n.id) })),
    tecnicas: d.tecnicas.map((t) => ({ ...t, id: Number(t.id) })),
  };
  const c = conta.error ? null : (conta.data as ContaRyo | null);
  return (
    <LojaRyoItemCliente
      detalhe={detalhe}
      secoes={lerSecoesRyo(secoes.error ? null : secoes.data)}
      conta={c ? { ryo: Number(c.ryo), sryo: Number(c.sryo), nivel: Number(c.nivel) } : null}
    />
  );
}
