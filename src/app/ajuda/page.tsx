import type { Metadata } from "next";
import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";

export const metadata: Metadata = {
  title: "Ajuda e FAQ",
  description:
    "Como funciona o S Ryō, missões com recarga, entrega no RP e acessibilidade.",
};

export default function AjudaPage() {
  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Ajuda e perguntas frequentes</NarutoText>
        </h1>
        <p>
          Primeiros passos para jogar no Shinobi World 3 e usar a loja sem
          dúvidas.
        </p>
      </div>

      <div style={{ display: "grid", gap: 16, maxWidth: 820 }}>
        <article className="panel">
          <h2>
            <NarutoText>1. O que é S Ryō e como ganhar?</NarutoText>
          </h2>
          <p style={{ marginTop: 6, color: "var(--text-2)" }}>
            S Ryō é a moeda fictícia do RPG (o S Token é a moeda especial).
            Você ganha S Ryō concluindo{" "}
            <Link href="/missoes" style={{ textDecoration: "underline" }}>
              missões
            </Link>
            , participando de eventos no servidor e recebendo recompensas
            registradas pela staff.
          </p>
        </article>

        <article className="panel">
          <h2>
            <NarutoText>2. Como funcionam as missões?</NarutoText>
          </h2>
          <p style={{ marginTop: 6, color: "var(--text-2)" }}>
            Você pode fazer uma missão por vez. Depois de cumprir a missão no
            RP, a staff te passa um código de 5 dígitos: digite-o na página de
            missões e a recompensa (S Ryō, S Token, XP ou itens) cai na hora.
            Ao concluir ou desistir, a recarga começa: diária volta em 1 dia,
            intermediária em 3 dias e avançada em 7 dias.
          </p>
        </article>

        <article className="panel">
          <h2>
            <NarutoText>3. Como funciona a entrega no RP?</NarutoText>
          </h2>
          <p style={{ marginTop: 6, color: "var(--text-2)" }}>
            Ao comprar um item na loja, ele entra no seu inventário na hora e
            uma nota pendente é criada para a staff entregar o item na cena de
            RP. Cupons valem na sua próxima compra enquanto estiverem ativos.
          </p>
        </article>

        <article className="panel">
          <h2>
            <NarutoText>Acessibilidade</NarutoText>
          </h2>
          <p style={{ marginTop: 6, color: "var(--text-2)" }}>
            A Loja SW3 segue contraste WCAG AA automático em todas as cores do
            tema, navegação completa por teclado, suporte a movimento reduzido e
            desligamento das letras de fundo em{" "}
            <Link href="/ajustes" style={{ textDecoration: "underline" }}>
              Ajustes › Conforto
            </Link>
            .
          </p>
        </article>
      </div>
    </section>
  );
}
