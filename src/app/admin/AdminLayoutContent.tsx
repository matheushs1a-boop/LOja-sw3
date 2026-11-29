"use client";

import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { AdminSubnav } from "@/components/AdminSubnav";
import { CardStat } from "@/components/CardStat";
import { NarutoText } from "@/components/NarutoText";
import { formatarKpiCompacto } from "@/lib/format";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    isAdmin,
    vendasHoje,
    notasPendentesCount,
    relatosPendentesCount,
    jogadores,
  } = useApp();

  if (!isAdmin) {
    return (
      <section>
        <div className="ph">
          <h1>Área restrita à staff</h1>
          <p>
            Apenas cargos de admin ou dono podem acessar este painel. Em
            produção, esta rota é validada no servidor.
          </p>
        </div>
        <Link href="/loja" className="btn sm">
          Voltar para a loja
        </Link>
      </section>
    );
  }

  const totalRyoJogadores = jogadores.reduce((acc, j) => acc + j.ryo, 0);

  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Staff</NarutoText>
        </h1>
        <p>Jogadores, notas de entrega, itens e histórico de auditoria.</p>
      </div>

      <div className="kpis">
        <CardStat valor={vendasHoje} rotulo="Vendas hoje" />
        <CardStat
          valor={notasPendentesCount}
          rotulo="Notas pendentes"
          destaque="warn"
        />
        <CardStat
          valor={formatarKpiCompacto(totalRyoJogadores)}
          rotulo="Ryō com jogadores"
        />
        <CardStat valor={jogadores.length} rotulo="Jogadores" />
      </div>

      <div className="panel">
        <AdminSubnav
          notasPendentes={notasPendentesCount}
          relatosPendentes={relatosPendentesCount}
        />
        {children}
      </div>
    </section>
  );
}
