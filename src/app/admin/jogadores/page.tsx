"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { TabelaStaff, type ColunaStaff } from "@/components/staff/Tabela";
import { CampoBusca, CampoSelect, Contador, Filtros, Resultado, Vazio, contemBusca } from "@/components/staff/ui";
import { formatarRyo } from "@/lib/format";
import type { JogadorPerfil } from "@/types";
import { PainelJogador } from "./PainelJogador";
import { AjusteRyoBotLote } from "./AjusteRyoBotLote";
import { MoedaRyo, MoedaRyoBot } from "@/components/MoedaRyo";

const pendentes = (j: JogadorPerfil) => j.notas.filter((n) => n.status === "pendente").length;

export default function AdminJogadoresPage() {
  const { jogadores } = useApp();
  const params = useSearchParams();
  const router = useRouter();

  const [busca, setBusca] = useState("");
  const buscaDiferida = useDeferredValue(busca);
  const [vila, setVila] = useState("todas");
  const [rank, setRank] = useState("todos");
  const [soPendentes, setSoPendentes] = useState(params.get("pendentes") === "1");
  const [abertoId, setAbertoId] = useState<string | null>(params.get("j"));

  useEffect(() => {
    setAbertoId(params.get("j"));
  }, [params]);

  const vilas = useMemo(() => Array.from(new Set(jogadores.map((j) => j.vila))).sort(), [jogadores]);
  const ranks = useMemo(() => Array.from(new Set(jogadores.map((j) => j.rank))).sort(), [jogadores]);

  const filtrados = useMemo(
    () =>
      jogadores.filter(
        (j) =>
          contemBusca(buscaDiferida, j.nome, j.usuario) &&
          (vila === "todas" || j.vila === vila) &&
          (rank === "todos" || j.rank === rank) &&
          (!soPendentes || pendentes(j) > 0),
      ),
    [buscaDiferida, jogadores, rank, soPendentes, vila],
  );

  const colunas: ColunaStaff<JogadorPerfil>[] = [
    {
      chave: "ninja",
      titulo: "Ninja",
      ordenar: (a, b) => a.nome.localeCompare(b.nome, "pt-BR"),
      renderizar: (j) => (
        <span className="stf-ninja">
          <b>{j.nome}</b>
          <small>{j.usuario}</small>
        </span>
      ),
    },
    { chave: "rank", titulo: "Rank", largura: "8rem", ocultarNoCelular: true, renderizar: (j) => j.rank, ordenar: (a, b) => a.rank.localeCompare(b.rank) },
    { chave: "vila", titulo: "Vila", largura: "14rem", ocultarNoCelular: true, renderizar: (j) => j.vila },
    {
      chave: "saldo",
      titulo: "S Ryō",
      alinhamento: "right",
      largura: "9rem",
      ordenar: (a, b) => a.ryo - b.ryo,
      renderizar: (j) => (
        <>
          <MoedaRyo /> {formatarRyo(j.ryo)}
        </>
      ),
    },
    {
      chave: "ryo-bot",
      titulo: "Ryō",
      alinhamento: "right",
      largura: "9rem",
      ocultarNoCelular: true,
      ordenar: (a, b) => (a.ryoBot ?? 0) - (b.ryoBot ?? 0),
      renderizar: (j) =>
        typeof j.ryoBot === "number" ? (
          <>
            <MoedaRyoBot /> {formatarRyo(j.ryoBot)}
          </>
        ) : (
          "—"
        ),
    },
    {
      chave: "pend",
      titulo: "Pendências",
      alinhamento: "right",
      largura: "7rem",
      ordenar: (a, b) => pendentes(a) - pendentes(b),
      renderizar: (j) => <Contador valor={pendentes(j)} rotulo="notas pendentes" />,
    },
  ];

  const aberto = jogadores.find((j) => j.id === abertoId) ?? null;
  const fechar = () => {
    setAbertoId(null);
    if (params.get("j")) router.replace("/admin/jogadores", { scroll: false });
  };

  return (
    <>
      <Filtros rotulo="Filtrar jogadores">
        <CampoBusca id="busca-jog" rotulo="Buscar jogador" placeholder="Buscar por nome ou @usuário" valor={busca} aoMudar={setBusca} />
        <CampoSelect
          id="f-vila"
          rotulo="Vila"
          valor={vila}
          aoMudar={setVila}
          opcoes={[{ valor: "todas", rotulo: "Todas" }, ...vilas.map((v) => ({ valor: v, rotulo: v }))]}
        />
        <CampoSelect
          id="f-rank"
          rotulo="Rank"
          valor={rank}
          aoMudar={setRank}
          opcoes={[{ valor: "todos", rotulo: "Todos" }, ...ranks.map((r) => ({ valor: r, rotulo: r }))]}
        />
        <label className="stf-check" htmlFor="f-pend">
          <input id="f-pend" type="checkbox" checked={soPendentes} onChange={(e) => setSoPendentes(e.target.checked)} />
          Só com pendências
        </label>
      </Filtros>
      <AjusteRyoBotLote />
      <Resultado mostrando={filtrados.length} total={jogadores.length} nome="jogadores" />

      <TabelaStaff
        legenda="Jogadores, saldo e notas pendentes. Selecione um jogador para abrir o painel."
        colunas={colunas}
        linhas={filtrados}
        chave={(j) => j.id}
        aoAbrir={(j) => setAbertoId(j.id)}
        rotuloAbrir={(j) => `Abrir painel de ${j.nome}`}
        ordemInicial={params.get("ordem") === "saldo" ? { chave: "saldo", direcao: "desc" } : { chave: "ninja", direcao: "asc" }}
        vazio={
          jogadores.length === 0 ? (
            <Vazio titulo="Nenhum jogador ainda">Os perfis aparecem aqui quando os ninjas entram com o Discord.</Vazio>
          ) : (
            <Vazio
              titulo="Nenhum jogador com esses filtros"
              acao={{
                rotulo: "Limpar filtros",
                onClick: () => {
                  setBusca("");
                  setVila("todas");
                  setRank("todos");
                  setSoPendentes(false);
                },
              }}
            />
          )
        }
      />

      <PainelJogador
        jogador={aberto}
        onFechar={fechar}
        abaInicial={abertoId === params.get("j") && params.get("aba") === "inventario" ? "inventory" : "overview"}
      />
    </>
  );
}
