"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { AdminSubnav } from "@/components/AdminSubnav";
import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import { NarutoText } from "@/components/NarutoText";
import { AdminDadosProvider, useAdminDados } from "./AdminDados";
import { estaGargantaAtiva } from "@/lib/garganta";

function Conteudo({ children }: { children: React.ReactNode }) {
  const { combates, fila } = useAdminDados();
  const { gargantaConfig, entrarNaGarganta, notasPendentesCount, rosterStaffCarregado } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const ehAuditoria = pathname.startsWith("/admin/auditoria");
  const ehGarganta = pathname.startsWith("/admin/garganta");
  const secao = pathname.split("/")[2] ?? "combate";
  const usaJogadores = ["combate", "jogadores", "notas", "auditoria"].includes(secao)
    || /^\/admin\/moderacao\/(spin|recompensas)(\/|$)/.test(pathname);
  const SUBTITULOS: Record<string, string> = {
    notas: "Pendências dos jogadores: entregas no RP, fichas e recompensas.",
    missoes: "Crie missões e avalie as entregas dos jogadores.",
    jogadores: "Fichas, saldos, inventário e notas de cada ninja.",
    itens: "Itens da loja, preços, estoque e destaques.",
    cargos: "Cargos do Discord e o que cada um desbloqueia no site.",
  };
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
            {SUBTITULOS[secao]
              ? SUBTITULOS[secao]
              : ehAuditoria
              ? "Tudo o que a staff fez, com autor, horário e valores."
              : ehGarganta
                ? "Configure o Mercado Negro clandestino do SW3 e spawne rachaduras da Garganta escondidas nas abas."
                : "Conduza o combate/RAID ao vivo com Boss, passivas, roda de turnos e fichas."}
          </p>
        </div>

        <div className="stf-cab-acoes">
          {ehGarganta ? (
            <button
              type="button"
              className="btn sec sm"
              onClick={() => entrarNaGarganta({ previewStaff: true })}
            >
              <NarutoText>Pré-visualizar Garganta</NarutoText>
            </button>
          ) : (
            <Link href={combateHref} target="_blank" rel="noopener noreferrer" className="btn sec sm">
              <NarutoText>Visão dos jogadores</NarutoText>
            </Link>
          )}
        </div>
      </header>

      <div className="stf-quadro">
        <AdminSubnav
          combatesAtivos={combates.length}
          gargantaAtiva={gargantaAberta}
          notasPendentes={notasPendentesCount}
          missoesPendentes={fila.length}
        />
        <div className="stf-corpo">
          {usaJogadores && !rosterStaffCarregado ? (
            <div className="stf-acoes">
              <IndicadorCarregamento />
              <button type="button" className="stf-btn sec sm" onClick={() => router.refresh()}>
                Atualizar dados da staff
              </button>
            </div>
          ) : children}
        </div>
      </div>
    </section>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { isAdminPainel } = useApp();

  if (!isAdminPainel) {
    return (
      <section className="stf">
        <div className="ph">
          <h1>
            <NarutoText>Área restrita à staff</NarutoText>
          </h1>
          <p>
            Apenas os cargos DONO e ADM do Discord acessam o painel da staff. O cargo Mod edita direto nas páginas pelo Modo Staff. O servidor confere o cargo a cada acesso.
          </p>
        </div>
        <Link href="/loja" className="btn sm">
          <NarutoText>Voltar para a loja</NarutoText>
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
