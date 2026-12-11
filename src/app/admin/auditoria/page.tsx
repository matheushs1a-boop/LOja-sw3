"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { TabelaStaff, type ColunaStaff } from "@/components/staff/Tabela";
import {
  CampoBusca,
  CampoSelect,
  Filtros,
  Resultado,
  Selo,
  Vazio,
} from "@/components/staff/ui";
import type { RegistroAuditoria } from "@/types";

import { rotuloAuditoria, type TipoAuditoria } from "@/lib/auditoria";

interface PaginaAuditoria {
  registros: RegistroAuditoria[];
  proximo: { antes: string; id: string } | null;
}

export default function AdminAuditoriaPage() {
  const { jogadores, mostrarToast } = useApp();
  const [pagina, setPagina] = useState<PaginaAuditoria>({ registros: [], proximo: null });
  const [leitura, setLeitura] = useState<"carregando" | "pronta" | "erro">("carregando");
  const [cursor, setCursor] = useState<PaginaAuditoria["proximo"]>(null);
  const [revisao, setRevisao] = useState(0);
  const paginas = useRef(new Map<string, PaginaAuditoria>());
  const [detalhes, setDetalhes] = useState<Record<string, Pick<RegistroAuditoria, "valorAnterior" | "valorNovo">>>({});
  const [registroAberto, setRegistroAberto] = useState<string | null>(null);
  const exportandoRef = useRef(false);
  const [exportando, setExportando] = useState(false);
  const auditoria = pagina.registros;
  const params = useSearchParams();

  const [busca, setBusca] = useState("");
  const [buscaDiferida, setBuscaDiferida] = useState("");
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

  useEffect(() => {
    const timer = setTimeout(() => setBuscaDiferida(busca.trim()), 300);
    return () => clearTimeout(timer);
  }, [busca]);

  const filtros = useMemo(() => {
    const params = new URLSearchParams();
    if (buscaDiferida) params.set("q", buscaDiferida);
    if (staffFiltro !== "todos") params.set("staff", staffFiltro);
    if (jogadorFiltro !== "todos") params.set("jogador", jogadorFiltro);
    if (tipoFiltro !== "todos") params.set("tipo", tipoFiltro);
    if (de) params.set("de", de);
    if (ate) params.set("ate", ate);
    return params.toString();
  }, [buscaDiferida, staffFiltro, jogadorFiltro, tipoFiltro, de, ate]);
  const filtroAnterior = useRef(filtros);

  useEffect(() => {
    const controller = new AbortController();
    const mudouFiltro = filtroAnterior.current !== filtros;
    filtroAnterior.current = filtros;
    if (mudouFiltro && cursor) {
      queueMicrotask(() => { if (!controller.signal.aborted) setCursor(null); });
      return () => controller.abort();
    }
    const params = new URLSearchParams(filtros);
    if (cursor) {
      params.set("antes", cursor.antes);
      params.set("id", cursor.id);
    }
    const chave = params.toString();
    async function carregar() {
      try {
        let dados = paginas.current.get(chave);
        if (!dados) {
          const resposta = await fetch(`/api/admin/auditoria?${chave}`, {
            cache: "no-store", signal: controller.signal,
          });
          if (!resposta.ok) throw new Error("Falha ao consultar a auditoria.");
          dados = await resposta.json() as PaginaAuditoria;
          if (controller.signal.aborted) return;
          if (paginas.current.size >= 30) paginas.current.delete(paginas.current.keys().next().value!);
          paginas.current.set(chave, dados);
        }
        const recebidos = dados;
        if (controller.signal.aborted) return;
        setPagina((atual) => ({
          registros: cursor ? [...atual.registros, ...recebidos.registros] : recebidos.registros,
          proximo: recebidos.proximo,
        }));
        setLeitura("pronta");
      } catch {
        if (!controller.signal.aborted) setLeitura("erro");
      }
    }
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      setLeitura("carregando");
      void carregar();
    });
    return () => controller.abort();
  }, [cursor, filtros, revisao]);

  const detalheCarregado = registroAberto !== null && Boolean(detalhes[registroAberto]);
  useEffect(() => {
    if (!registroAberto || detalheCarregado) return;
    const controller = new AbortController();
    void fetch(`/api/admin/auditoria?registro=${registroAberto}`, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const detalhe = await r.json();
        if (!controller.signal.aborted) setDetalhes((atual) => ({ ...atual, [registroAberto]: detalhe }));
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRegistroAberto(null);
          mostrarToast("Não foi possível abrir os detalhes.", { erro: true });
        }
      });
    return () => controller.abort();
  }, [detalheCarregado, mostrarToast, registroAberto]);

  const atualizar = () => {
    paginas.current.clear();
    setDetalhes({});
    setLeitura("carregando");
    setCursor(null);
    setRevisao((valor) => valor + 1);
  };
  const mostrarMais = () => {
    setLeitura("carregando");
    setCursor(pagina.proximo);
  };

  const membrosStaff = useMemo(() => Array.from(new Set([
    "Sistema", "Staff", ...jogadores.map((j) => j.nome), ...auditoria.map((a) => a.staff),
  ])).sort((a, b) => a.localeCompare(b, "pt-BR")), [auditoria, jogadores]);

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
      renderizar: (l) => <Selo tom="neutro">{rotuloAuditoria(l.tipo)}</Selo>,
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
      renderizar: (l) => {
        const aberto = registroAberto === l.id;
        const detalhe = detalhes[l.id];
        return (
          <div>
            <button type="button" className="stf-btn sec sm" aria-expanded={aberto}
              onClick={() => setRegistroAberto(aberto ? null : l.id)}>
              {aberto ? "Fechar" : "Ver detalhes"}
            </button>
            {aberto && (detalhe ? (
              <p className="num stf-delta-cel">{detalhe.valorAnterior} → <b>{detalhe.valorNovo}</b></p>
            ) : <span role="status">Carregando…</span>)}
          </div>
        );
      },
    },
  ];

  const exportarCsv = async () => {
    if (exportandoRef.current) return;
    exportandoRef.current = true;
    setExportando(true);
    try {
      const params = new URLSearchParams(filtros);
      params.set("modo", "csv");
      const resposta = await fetch(`/api/admin/auditoria?${params}`, { cache: "no-store" });
      if (!resposta.ok) throw new Error();
      const url = URL.createObjectURL(await resposta.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "auditoria-sw3.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      mostrarToast("Não foi possível exportar o histórico.", { erro: true });
    } finally {
      exportandoRef.current = false;
      setExportando(false);
    }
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
        <button type="button" className="stf-btn sec sm" onClick={atualizar} disabled={leitura === "carregando"}>
          Atualizar
        </button>
        <button type="button" className="stf-btn sec sm" onClick={() => void exportarCsv()} disabled={auditoria.length === 0 || exportando || leitura !== "pronta"}>
          Exportar CSV
        </button>
      </div>

      {leitura === "carregando" && <p role="status">Carregando histórico…</p>}
      {leitura === "erro" && <p role="alert">Não foi possível consultar o histórico. Use Atualizar para tentar novamente.</p>}
      {leitura === "pronta" && <Resultado mostrando={auditoria.length} total={auditoria.length} nome="registros" />}

      <TabelaStaff
        legenda="Histórico de ações da staff com autor, horário e alteração."
        colunas={colunas}
        linhas={auditoria}
        chave={(l) => l.id}
        porPagina={Number.POSITIVE_INFINITY}
        vazio={
          leitura !== "pronta" ? null : auditoria.length === 0 ? (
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
      {pagina.proximo && (
        <div className="stf-acoes">
          <button type="button" className="stf-btn sec sm" onClick={mostrarMais} disabled={leitura === "carregando"}>
            Mostrar mais
          </button>
        </div>
      )}
    </div>
  );
}
