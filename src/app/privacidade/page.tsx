import type { Metadata } from "next";
import Link from "next/link";
import { NarutoText } from "@/components/NarutoText";

export const metadata: Metadata = {
  title: "Privacidade e LGPD",
  description:
    "Política de privacidade e tratamento de dados do RPG Shinobi World 3.",
};

export default function PrivacidadePage() {
  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Privacidade e LGPD</NarutoText>
        </h1>
        <p>
          Transparência sobre os dados mínimos usados pelo login com Discord na
          Loja SW3.
        </p>
      </div>

      <div className="panel" style={{ display: "grid", gap: 14, maxWidth: 820 }}>
        <h2>
          <NarutoText>Quais dados guardamos</NarutoText>
        </h2>
        <p>
          Ao entrar com o Discord, armazenamos apenas seu identificador do
          Discord, nome de usuário, avatar público, nome de personagem no RP,
          ficha shinobi, histórico de Ryō fictício, compras, inventário e
          relatos de missão. Não coletamos CPF, endereço, telefone nem dados de
          pagamento (não existe dinheiro real neste projeto).
        </p>

        <h2>
          <NarutoText>Cookies usados</NarutoText>
        </h2>
        <p>
          Usamos exclusivamente cookies essenciais de funcionamento: sessão de
          autenticação do Supabase e o cookie <code>sw3-tema</code> (modo claro
          ou escuro, cor escolhida e preferência das letras de fundo). Não
          utilizamos cookies de publicidade ou rastreamento de terceiros.
        </p>

        <h2>
          <NarutoText>Cuidado com adolescentes</NarutoText>
        </h2>
        <p>
          Como o Discord aceita usuários a partir de 13 anos, tratamos todos os
          dados conforme o art. 14 da LGPD: coleta mínima, sem venda ou
          compartilhamento com terceiros e exposição pública restrita apenas a
          jogadores autenticados do RPG.
        </p>

        <h2>
          <NarutoText>Exportação e exclusão de conta</NarutoText>
        </h2>
        <p>
          Você pode solicitar a exportação em JSON dos seus dados ou a exclusão
          da conta (com anonimização do perfil e preservação apenas do histórico
          financeiro/auditoria de Ryō fictício sem vínculos pessoais) pelo canal
          de suporte da Staff no Discord do Shinobi World 3.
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
