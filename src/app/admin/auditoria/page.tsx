"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { carregarAuditoriaPaginaAction } from "@/app/admin/actions";
import { TabelaStaff, type ColunaStaff } from "@/components/staff/Tabela";
import {
  CampoBusca,
  CampoSelect,
  Filtros,
  Resultado,
  Selo,
  Vazio,
  contemBusca,
} from "@/components/staff/ui";
import type { RegistroAuditoria } from "@/types";

type TipoAuditoria = "todos" | "saldo" | "nota" | "missao" | "combate" | "garganta" | "item" | "compras";

/** Usa o código do banco (l.tipo) quando existe; na prévia, deduz pelo texto. */
function inferirTipo(acao: string, tipo?: string): Exclude<TipoAuditoria, "todos"> {
  if (tipo) {
    if (tipo.startsWith("garganta")) return "garganta";
    if (tipo.startsWith("combate")) return "combate";
    if (tipo.startsWith("missao")) return "missao";
    if (tipo.startsWith("nota")) return "nota";
    if (tipo === "compra" || tipo.startsWith("compra") || tipo.includes("estorno")) return "compras";
    if (tipo.includes("ryo")) return "saldo";
  }
  const a = acao.toLowerCase();
  if (a.includes("garganta") || a.includes("mercado negro") || a.includes("fenda")) return "garganta";
  if (a.includes("combate") || a.includes("boss")) return "combate";
  if (a.includes("miss") || a.includes("relato")) return "missao";
  if (a.includes("nota") || a.includes("entreg")) return "nota";
  if (a.includes("compr")) return "compras";
  if (a.includes("ryō") || a.includes("ryo") || a.includes("saldo") || a.includes("deu ") || a.includes("retirou")) return "saldo";
  return "item";
}

const TIPO_LABEL: Record<Exclude<TipoAuditoria, "todos">, string> = {
  saldo: "Saldo",
  nota: "Nota",
  missao: "Missão",
  combate: "Combate",
  garganta: "Garganta",
  item: "Item",
  compras: "Compra",
};

/** AAAA-MM-DD no fuso de Brasília, para comparar com <input type="date">. */
function diaBrasilia(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

export default function AdminAuditoriaPage() {
  const { auditoria: auditoriaInicial, jogadores, mostrarToast } = useApp();
  const params = useSearchParams();

  const [auditoria, setAuditoria] = useState<RegistroAuditoria[]>(auditoriaInicial);
  const [pagina, setPagina] = useState(1);
  const [temMais, setTemMais] = useState(false);
  const [carregando, setCarregando] = useState(auditoriaInicial.length === 0);

  const carregarPagina = useCallback(
    async (p: number, anexar: boolean) => {
      setCarregando(true);
      try {
        const res = await carregarAuditoriaPaginaAction(p, 30);
        if (!res.ok) {
          mostrarToast(res.mensagem, { erro: true });
          return;
        }
        setAuditoria((prev) => {
          if (!anexar) return res.data.itens;
          const vistos = new Set(prev.map((x) => x.id));
          return [...prev, ...res.data.itens.filter((x) => !vistos.has(x.id))];
        });
        setPagina(res.data.pagina);
        setTemMais(res.data.temMais);
      } catch {
        mostrarToast("Não foi possível carregar a auditoria agora.", { erro: true });
      } finally {
        setCarregando(false);
      }
    },
    [mostrarToast],
  );

  useEffect(() => {
    void carregarPagina(1, false);
  }, [carregarPagina]);

  const [busca, setBusca] = useState("");
  const buscaDiferida = useDeferredValue(busca);
  const [staffFiltro, setStaffFiltro] = useState("todos");
  const [jogadorFiltro, setJogadorFiltro] = useState("todos");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState<TipoAuditoria>(() => {
    const t = params.get("tipo");
    if (t && (t === "saldo" || t === "nota" || t === "missao" || t === "combate" || t === "item" || t === "compras" || t === "garganta")) {
      return t;
    }
    return "todos";
  });

  const membrosStaff = useMemo(
    () => Array.from(new Set(auditoria.map((a) => a.staff))).sort((a, b) => a.localeCompare(b, "pt-BR")),
    [auditoria],
  );

  const filtrados = useMemo(
    () =>
      auditoria.filter((l) => {
        if (!contemBusca(buscaDiferida, l.acao, l.staff, l.valorAnterior, l.valorNovo)) return false;
        if (staffFiltro !== "todos" && l.staff !== staffFiltro) return false;
        if (tipoFiltro !== "todos" && inferirTipo(l.acao, l.tipo) !== tipoFiltro) return false;
        if (jogadorFiltro !== "todos") {
          const j = jogadores.find((x) => x.id === jogadorFiltro);
          const porId = l.jogadorId === jogadorFiltro;
          // Na prévia não há jogadorId: cai para o @usuário no texto da ação.
          const porTexto = !l.jogadorId && j ? l.acao.includes(j.usuario) || l.acao.includes(j.nome) : false;
          if (!porId && !porTexto) return false;
        }
        if (de || ate) {
          if (!l.criadoEmIso) return false;
          const dia = diaBrasilia(l.criadoEmIso);
          if (de && dia < de) return false;
          if (ate && dia > ate) return false;
        }
        return true;
      }),
    [ate, auditoria, buscaDiferida, de, jogadorFiltro, jogadores, staffFiltro, tipoFiltro],
  );

  const colunas: ColunaStaff<RegistroAuditoria>[] = [
    {
      chave: "acao",
      titulo: "Ação",
      renderizar: (l) => (
        <span className="stf-ninja">
          <b>{l.acao}</b>
          <small>{l.horario}</small>
        </span>
      ),
    },
    {
      chave: "tipo",
      titulo: "Tipo",
      largura: "7.5rem",
      ocultarNoCelular: true,
      renderizar: (l) => <Selo tom="neutro">{TIPO_LABEL[inferirTipo(l.acao, l.tipo)]}</Selo>,
    },
    {
      chave: "staff",
      titulo: "Por",
      largura: "9rem",
      ocultarNoCelular: true,
      ordenar: (a, b) => a.staff.localeCompare(b.staff, "pt-BR"),
      renderizar: (l) => l.staff,
    },
    {
      chave: "delta",
      titulo: "Alteração",
      alinhamento: "right",
      largura: "13rem",
      renderizar: (l) => (
        <span className="num stf-delta-cel">
          {l.valorAnterior ?? "—"} → <b>{l.valorNovo ?? "—"}</b>
        </span>
      ),
    },
  ];

  const exportarCsv = () => {
    const cel = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const linhas = [
      ["Quando", "Tipo", "Por", "Ação", "Antes", "Depois"].map(cel).join(";"),
      ...filtrados.map((l) =>
        [
          l.horario,
          TIPO_LABEL[inferirTipo(l.acao, l.tipo)],
          l.staff,
          l.acao,
          l.valorAnterior ?? "",
          l.valorNovo ?? "",
        ]
          .map(cel)
          .join(";"),
      ),
    ].join("\n");
    const blob = new Blob(["\uFEFF" + linhas], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "auditoria-sw3.csv";
    a.click();
    URL.revokeObjectURL(url);
    mostrarToast(`${filtrados.length} registros exportados em CSV.`);
  };

  return (
    <div className="stf-pilha">
      <div className="stf-sec-cab">
        <Filtros rotulo="Filtrar auditoria">
        <CampoBusca
          id="busca-aud"
          rotulo="Buscar na auditoria"
          placeholder="Buscar por ação, jogador ou valor"
          valor={busca}
          aoMudar={setBusca}
        />
        <CampoSelect
          id="f-staff"
          rotulo="Staff"
          valor={staffFiltro}
          aoMudar={setStaffFiltro}
          opcoes={[
            { valor: "todos", rotulo: "Toda a staff" },
            ...membrosStaff.map((s) => ({ valor: s, rotulo: s })),
          ]}
        />
        <CampoSelect
          id="f-jog-aud"
          rotulo="Jogador"
          valor={jogadorFiltro}
          aoMudar={setJogadorFiltro}
          opcoes={[
            { valor: "todos", rotulo: "Todos os jogadores" },
            ...[...jogadores]
              .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
              .map((j) => ({ valor: j.id, rotulo: j.nome })),
          ]}
        />
        <label className="stf-campo" htmlFor="f-de">
          <span className="stf-campo-r">De</span>
          <input id="f-de" type="date" value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} />
        </label>
        <label className="stf-campo" htmlFor="f-ate">
          <span className="stf-campo-r">Até</span>
          <input id="f-ate" type="date" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} />
        </label>
        <CampoSelect
          id="f-tipo-aud"
          rotulo="Tipo"
          valor={tipoFiltro}
          aoMudar={setTipoFiltro}
          opcoes={[
            { valor: "todos", rotulo: "Todos os tipos" },
            { valor: "saldo", rotulo: "Saldo" },
            { valor: "nota", rotulo: "Nota" },
            { valor: "missao", rotulo: "Missão" },
            { valor: "combate", rotulo: "Combate" },
            { valor: "garganta", rotulo: "Garganta" },
            { valor: "item", rotulo: "Item" },
            { valor: "compras", rotulo: "Compras" },
          ]}
        />
      </Filtros>
        <button type="button" className="stf-btn sec sm" onClick={exportarCsv} disabled={filtrados.length === 0}>
          Exportar CSV
        </button>
      </div>

      <Resultado mostrando={filtrados.length} total={auditoria.length} nome="registros" />

      <TabelaStaff
        legenda="Histórico de ações da staff com autor, horário e alteração."
        colunas={colunas}
        linhas={filtrados}
        chave={(l) => l.id}
        vazio={
          carregando ? (
            <Vazio titulo="Carregando auditoria...">
              Buscando os registros mais recentes da staff.
            </Vazio>
          ) : auditoria.length === 0 ? (
            <Vazio titulo="Nenhuma ação registrada">
              Toda ação da staff aparece aqui automaticamente com autor, horário e valores.
            </Vazio>
          ) : (
            <Vazio
              titulo="Nenhum registro com esses filtros"
              acao={{
                rotulo: "Limpar filtros",
                onClick: () => {
                  setBusca("");
                  setStaffFiltro("todos");
                  setTipoFiltro("todos");
                  setJogadorFiltro("todos");
                  setDe("");
                  setAte("");
                },
              }}
            />
          )
        }
      />

      {temMais ? (
        <div style={{ display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            className="stf-btn sec"
            disabled={carregando}
            onClick={() => void carregarPagina(pagina + 1, true)}
          >
            {carregando ? "Carregando..." : "Carregar mais 30 registros"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
