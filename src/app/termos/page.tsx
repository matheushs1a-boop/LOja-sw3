import type { Metadata } from "next";
import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";

export const metadata: Metadata = {
  title: "Termos de uso",
  description: "Regras de uso da Loja SW3 para o RPG Shinobi World 3.",
};

export default function TermosPage() {
  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Termos de uso</NarutoText>
        </h1>
        <p>Regras de uso da Loja do RPG Shinobi World 3 no Discord.</p>
      </div>

      <div className="panel" style={{ display: "grid", gap: 14, maxWidth: 820 }}>
        <h2>
          <NarutoText>Moeda fictícia</NarutoText>
        </h2>
        <p>
          Todo Ryō e todos os itens exibidos neste site são exclusivamente
          fictícios, destinados às cenas de RPG no servidor do Discord Shinobi
          World 3. Não há compra, venda ou conversão em dinheiro real.
        </p>

        <h2>
          <NarutoText>Conduta no mural e nas missões</NarutoText>
        </h2>
        <p>
          Anúncios no mural e relatos de missão devem seguir as regras do
          servidor. Tentativas de fraude, spam, personificação de membros da
          staff ou abuso de falhas podem resultar em remoção de posts, estorno
          de transações e sanções no RPG.
        </p>

        <h2>
          <NarutoText>Projeto independente de fãs</NarutoText>
        </h2>
        <p>
          A Loja SW3 é um projeto gratuito feito por fãs, sem fins lucrativos e
          sem vínculo oficial com os detentores de Naruto ou marcas associadas.
        </p>

        <div>
          <Link href="/loja" className="btn sec sm">
            ← Voltar para a loja
          </Link>
        </div>
      </div>
    </section>
  );
}
