"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { AdminSubnav } from "@/components/AdminSubnav";
import { NarutoText } from "@/components/NarutoText";
import { AdminDadosProvider, useAdminDados } from "./AdminDados";
import { estaGargantaAtiva } from "@/lib/garganta";

function Conteudo({ children }: { children: React.ReactNode }) {
  const { combates } = useAdminDados();
  const { gargantaConfig, entrarNaGarganta } = useApp();
  const pathname = usePathname();
  const ehAuditoria = pathname.startsWith("/admin/auditoria");
  const ehGarganta = pathname.startsWith("/admin/garganta");
  const gargantaAberta = estaGargantaAtiva(gargantaConfig);
  const combateHref = combates[0] ? `/combate?c=${combates[0].id}` : "/combate";

  return (
    <section className="stf" aria-labelledby="stf-titulo">
      <header className="stf-cab">
        <div>
          <h1 id="stf-titulo" className="stf-h1">
            <NarutoText>Staff</NarutoText>
          </h1>
          <p className="stf-sub">
            {ehAuditoria
              ? "Tudo o que a staff fez, com autor, horário e valores."
              : ehGarganta
                ? "Configure o Mercado Negro clandestino e spawne rachaduras da Garganta escondidas nas abas."
                : "Conduza o combate/RAID ao vivo com Boss, passivas, roda de turnos e fichas."}
          </p>
        </div>

        <div className="stf-cab-acoes">
          {ehGarganta ? (
            <button
              type="button"
              className="stf-btn sec sm"
              onClick={() => entrarNaGarganta({ previewStaff: true })}
            >
              Pré-visualizar Garganta
            </button>
          ) : (
            <Link href={combateHref} target="_blank" rel="noopener noreferrer" className="stf-btn sec sm">
              Visão dos jogadores
            </Link>
          )}
        </div>
      </header>

      <div className="stf-quadro">
        <AdminSubnav combatesAtivos={combates.length} gargantaAtiva={gargantaAberta} />
        <div className="stf-corpo">{children}</div>
      </div>
    </section>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useApp();

  if (!isAdmin) {
    return (
      <section className="stf">
        <header className="stf-cab">
          <h1 className="stf-h1">Área restrita à staff</h1>
          <p className="stf-sub">
            Apenas cargos de admin ou dono acessam este painel. O servidor confere o cargo a cada acesso.
          </p>
        </header>
        <Link href="/loja" className="stf-btn">
          Voltar para a loja
        </Link>
      </section>
    );
  }

  return (
    <AdminDadosProvider>
      <Conteudo>{children}</Conteudo>
    </AdminDadosProvider>
  );
}
