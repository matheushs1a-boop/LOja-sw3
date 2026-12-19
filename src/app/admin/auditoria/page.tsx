"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { useAdminDados } from "@/app/admin/AdminDados";
import { AuditoriaCartao } from "@/components/staff/AuditoriaCartao";
import { AuditoriaDetalhe } from "@/components/staff/AuditoriaDetalhe";
import { AuditoriaReverter } from "@/components/staff/AuditoriaReverter";
import {
  CampoBusca,
  CampoSelect,
  Filtros,
  Resultado,
  Vazio,
} from "@/components/staff/ui";
import { LOCAIS_AUDITORIA, type ContextoResolucaoAuditoria, type LocalAuditoria, type TipoAuditoria } from "@/lib/auditoria";
import type { RegistroAuditoria, RegistroAuditoriaDetalhePayload } from "@/types";

interface PaginaAuditoria {
  registros: RegistroAuditoria[];
  proximo: { antes: string; id: string } | null;
  /** false = banco ainda sem a migration 0082. */
  completa?: boolean;
}

const FMT_DATA_ISO_BR = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dataHojeBr(deslocamentoDias = 0): string {
  return FMT_DATA_ISO_BR.format(new Date(Date.now() + deslocamentoDias * 86_400_000));
}

export default function AdminAuditoriaPage() {
  const { jogadores, itens, eventos, mostrarToast } = useApp();
  const { missoes, combates } = useAdminDados();
  const [pagina, setPagina] = useState<PaginaAuditoria>({ registros: [], proximo: null });
  const [leitura, setLeitura] = useState<"carregando" | "pronta" | "erro">("carregando");
  const [cursor, setCursor] = useState<PaginaAuditoria["proximo"]>(null);
  const [revisao, setRevisao] = useState(0);
  const paginas = useRef(new Map<string, PaginaAuditoria>());

  const [detalhes, setDetalhes] = useState<Record<string, RegistroAuditoriaDetalhePayload>>({});
  const [carregandoDetalhe, setCarregandoDetalhe] = useState<Record<string, boolean>>({});
  const [erroDetalhe, setErroDetalhe] = useState<Record<string, boolean>>({});
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [revertendo, setRevertendo] = useState<string | null>(null);
  const controllersDetalhe = useRef(new Map<string, AbortController>());

  const exportandoRef = useRef(false);
  const [exportando, setExportando] = useState(false);
  const auditoria = pagina.registros;
  const params = useSearchParams();

  const [busca, setBusca] = useState("");
  const [buscaDiferida, setBuscaDiferida] = useState("");
  const [staffFiltro, setStaffFiltro] = useState("todos");
  const [jogadorFiltro, setJogadorFiltro] = useState("todos");
  const [localFiltro, setLocalFiltro] = useState<"todos" | LocalAuditoria>("todos");
  const [soRetrocedidos, setSoRetrocedidos] = useState(false);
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

  const temFiltroAtivo = Boolean(
    buscaDiferida || staffFiltro !== "todos" || jogadorFiltro !== "todos" || tipoFiltro !== "todos" || localFiltro !== "todos" || soRetrocedidos || de || ate,
  );

  const limparFiltros = () => {
    setBusca("");
    setBuscaDiferida("");
    setStaffFiltro("todos");
    setJogadorFiltro("todos");
    setTipoFiltro("todos");
    setLocalFiltro("todos");
    setSoRetrocedidos(false);
    setDe("");
    setAte("");
  };

  const filtros = useMemo(() => {
    const p = new URLSearchParams();
    if (buscaDiferida) p.set("q", buscaDiferida);
    if (staffFiltro !== "todos") p.set("staff", staffFiltro);
    if (jogadorFiltro !== "todos") p.set("jogador", jogadorFiltro);
    if (tipoFiltro !== "todos") p.set("tipo", tipoFiltro);
    if (localFiltro !== "todos") p.set("local", localFiltro);
    if (soRetrocedidos) p.set("retrocedidos", "1");
    if (de) p.set("de", de);
    if (ate) p.set("ate", ate);
    return p.toString();
  }, [buscaDiferida, staffFiltro, jogadorFiltro, tipoFiltro, localFiltro, soRetrocedidos, de, ate]);
  const filtroAnterior = useRef(filtros);

  useEffect(() => {
    const controller = new AbortController();
    const mudouFiltro = filtroAnterior.current !== filtros;
    filtroAnterior.current = filtros;
    if (mudouFiltro && cursor) {
      queueMicrotask(() => { if (!controller.signal.aborted) setCursor(null); });
      return () => controller.abort();
    }
    const p = new URLSearchParams(filtros);
    if (cursor) {
      p.set("antes", cursor.antes);
      p.set("id", cursor.id);
    }
    const chave = p.toString();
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
          completa: recebidos.completa,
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

  useEffect(() => {
    const map = controllersDetalhe.current;
    return () => {
      map.forEach((c) => c.abort());
      map.clear();
    };
  }, []);

  const carregarDetalhe = useCallback((id: string) => {
    controllersDetalhe.current.get(id)?.abort();
    const controller = new AbortController();
    controllersDetalhe.current.set(id, controller);
    setCarregandoDetalhe((prev) => ({ ...prev, [id]: true }));
    setErroDetalhe((prev) => ({ ...prev, [id]: false }));

    void fetch(`/api/admin/auditoria?registro=${id}`, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const payload = await r.json() as RegistroAuditoriaDetalhePayload;
        if (controller.signal.aborted) return;
        setDetalhes((atual) => ({ ...atual, [id]: payload }));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setErroDetalhe((prev) => ({ ...prev, [id]: true }));
        mostrarToast("Não foi possível abrir os detalhes deste registro.", { erro: true });
      })
      .finally(() => {
        if (controllersDetalhe.current.get(id) === controller) {
          controllersDetalhe.current.delete(id);
        }
        if (!controller.signal.aborted) {
          setCarregandoDetalhe((prev) => ({ ...prev, [id]: false }));
        }
      });
  }, [mostrarToast]);

  const alternarDetalhe = useCallback((id: string) => {
    const proximoEstado = !abertos[id];
    setAbertos((atual) => ({ ...atual, [id]: proximoEstado }));
    if (proximoEstado && !detalhes[id] && !carregandoDetalhe[id]) {
      carregarDetalhe(id);
    }
  }, [abertos, carregandoDetalhe, carregarDetalhe, detalhes]);

  const atualizar = () => {
    controllersDetalhe.current.forEach((c) => c.abort());
    controllersDetalhe.current.clear();
    paginas.current.clear();
    setDetalhes({});
    setCarregandoDetalhe({});
    setErroDetalhe({});
    setAbertos({});
    setRevertendo(null);
    setLeitura("carregando");
    setCursor(null);
    setRevisao((valor) => valor + 1);
  };

  const mostrarMais = () => {
    setLeitura("carregando");
    setCursor(pagina.proximo);
  };

  const copiarResumo = useCallback((texto: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(texto).then(
        () => mostrarToast("Resumo copiado para a área de transferência."),
        () => mostrarToast("Não foi possível copiar o resumo.", { erro: true }),
      );
      return;
    }
    mostrarToast("Cópia automática não disponível neste navegador.", { erro: true });
  }, [mostrarToast]);

  const contextoResolucao = useMemo<ContextoResolucaoAuditoria>(() => {
    const jogadoresPorId = new Map(
      jogadores.map((j) => [j.id, { nome: j.nome, usuario: j.usuario }]),
    );
    const itensPorId = new Map(itens.map((i) => [String(i.id), i.nome]));
    const eventosPorId = new Map(eventos.map((e) => [String(e.id), e.nome]));
    const missoesPorId = new Map(missoes.map((m) => [String(m.id), m.titulo]));
    const combatesPorId = new Map(combates.map((c) => [String(c.id), c.bossNome || c.missaoTitulo]));
    return { jogadoresPorId, itensPorId, eventosPorId, missoesPorId, combatesPorId };
  }, [combates, eventos, itens, jogadores, missoes]);

  const membrosAutor = useMemo(
    () =>
      Array.from(
        new Set(["Sistema", "Bot Iro", "Staff", ...jogadores.map((j) => j.nome), ...auditoria.map((a) => a.staff)]),
      ).sort((a, b) => a.localeCompare(b, "pt-BR")),
    [auditoria, jogadores],
  );

  const exportarCsv = async () => {
    if (exportandoRef.current) return;
    exportandoRef.current = true;
    setExportando(true);
    try {
      const p = new URLSearchParams(filtros);
      p.set("modo", "csv");
      const resposta = await fetch(`/api/admin/auditoria?${p}`, { cache: "no-store" });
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

  const hojeIso = dataHojeBr(0);
  const seteDiasIso = dataHojeBr(-6);
  const filtroEhHoje = de === hojeIso && ate === hojeIso;
  const filtroEh7Dias = de === seteDiasIso && ate === hojeIso;

  return (
    <div className="stf-pilha">
      <div className="stf-sec-cab">
        <Filtros rotulo="Filtrar auditoria">
          <CampoBusca
            id="busca-aud"
            rotulo="Buscar na auditoria"
            placeholder="Buscar por ação, jogador, item, motivo ou valor"
            valor={busca}
            aoMudar={setBusca}
          />
          <CampoSelect
            id="f-staff"
            rotulo="Quem fez"
            valor={staffFiltro}
            aoMudar={setStaffFiltro}
            opcoes={[
              { valor: "todos", rotulo: "Qualquer autor" },
              ...membrosAutor.map((s) => ({ valor: s, rotulo: s })),
            ]}
          />
          <CampoSelect
            id="f-jog-aud"
            rotulo="Jogador afetado"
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
            <span className="stf-campo-r">De (Brasília)</span>
            <input id="f-de" type="date" value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} />
          </label>
          <label className="stf-campo" htmlFor="f-ate">
            <span className="stf-campo-r">Até (Brasília)</span>
            <input id="f-ate" type="date" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} />
          </label>
          <CampoSelect
            id="f-tipo-aud"
            rotulo="Tipo"
            valor={tipoFiltro}
            aoMudar={setTipoFiltro}
            opcoes={[
              { valor: "todos", rotulo: "Todos os tipos" },
              { valor: "compras", rotulo: "Compras e estornos" },
              { valor: "saldo", rotulo: "Saldo e Ryō" },
              { valor: "item", rotulo: "Itens, fichas e sistema" },
              { valor: "missao", rotulo: "Missões" },
              { valor: "nota", rotulo: "Notas" },
              { valor: "combate", rotulo: "Combate" },
              { valor: "garganta", rotulo: "Garganta" },
            ]}
          />
          {pagina.completa !== false ? (
            <CampoSelect
              id="f-local-aud"
              rotulo="Local"
              valor={localFiltro}
              aoMudar={setLocalFiltro}
              opcoes={[
                { valor: "todos", rotulo: "Todos os locais" },
                ...(Object.entries(LOCAIS_AUDITORIA) as [LocalAuditoria, string][]).map(([valor, rotulo]) => ({ valor, rotulo })),
              ]}
            />
          ) : null}
        </Filtros>
        <div className="stf-aud-topo-acoes">
          <button type="button" className="stf-btn sec sm" onClick={atualizar} disabled={leitura === "carregando"}>
            Atualizar
          </button>
          <button
            type="button"
            className="stf-btn sec sm"
            onClick={() => void exportarCsv()}
            disabled={auditoria.length === 0 || exportando || leitura !== "pronta"}
          >
            {exportando ? "Exportando…" : "Exportar CSV"}
          </button>
        </div>
      </div>

      {/* Atalhos rápidos de período + dica clara */}
      <div className="stf-aud-atalhos">
        <div className="stf-aud-chips" role="group" aria-label="Atalhos de período">
          <button
            type="button"
            className={`stf-aud-chip${filtroEhHoje ? " ativo" : ""}`}
            onClick={() => {
              if (filtroEhHoje) { setDe(""); setAte(""); }
              else { setDe(hojeIso); setAte(hojeIso); }
            }}
          >
            Hoje
          </button>
          <button
            type="button"
            className={`stf-aud-chip${filtroEh7Dias ? " ativo" : ""}`}
            onClick={() => {
              if (filtroEh7Dias) { setDe(""); setAte(""); }
              else { setDe(seteDiasIso); setAte(hojeIso); }
            }}
          >
            Últimos 7 dias
          </button>
          {pagina.completa !== false ? (
            <button
              type="button"
              className={`stf-aud-chip${soRetrocedidos ? " ativo" : ""}`}
              aria-pressed={soRetrocedidos}
              onClick={() => setSoRetrocedidos((v) => !v)}
            >
              Retrocedidos
            </button>
          ) : null}
          {temFiltroAtivo ? (
            <button type="button" className="stf-aud-chip limpar" onClick={limparFiltros}>
              Limpar filtros
            </button>
          ) : null}
        </div>
        <span className="stf-aud-dica">Horário de Brasília</span>
      </div>

      {leitura === "carregando" && auditoria.length === 0 ? <p role="status">Carregando histórico…</p> : null}
      {leitura === "erro" ? (
        <p role="alert">Não foi possível consultar o histórico. Use Atualizar para tentar novamente.</p>
      ) : null}
      {leitura === "pronta" ? (
        <Resultado mostrando={auditoria.length} total={auditoria.length} nome={auditoria.length === 1 ? "registro carregado" : "registros carregados"} />
      ) : null}

      {auditoria.length === 0 ? (
        leitura === "pronta" ? (
          temFiltroAtivo ? (
            <Vazio
              titulo="Nenhum registro com esses filtros"
              acao={{ rotulo: "Limpar filtros", onClick: limparFiltros }}
            >
              Tente ampliar o período ou limpar a busca para ver outras alterações do site.
            </Vazio>
          ) : (
            <Vazio titulo="Nenhuma ação registrada">
              Toda compra, edição, ajuste de saldo, nota, missão ou alteração no site aparece aqui com data, horário, autor e o que mudou.
            </Vazio>
          )
        ) : null
      ) : (
        <div className="stf-aud-lista" role="region" aria-label="Histórico de auditoria do site">
          {auditoria.map((l) => {
            const aberto = Boolean(abertos[l.id]);
            return (
              <AuditoriaCartao
                key={l.id}
                registro={l}
                contexto={contextoResolucao}
                aberto={aberto}
                revertendo={revertendo === l.id}
                aoAlternar={() => alternarDetalhe(l.id)}
                aoReverter={() => setRevertendo((atual) => (atual === l.id ? null : l.id))}
              >
                {revertendo === l.id ? (
                  <AuditoriaReverter
                    registro={l}
                    aoFechar={() => setRevertendo(null)}
                    aoConcluir={(mensagem) => {
                      mostrarToast(mensagem);
                      atualizar();
                    }}
                  />
                ) : null}
                {aberto ? (
                  <AuditoriaDetalhe
                    registro={l}
                    detalhe={detalhes[l.id]}
                    carregando={Boolean(carregandoDetalhe[l.id])}
                    erro={Boolean(erroDetalhe[l.id])}
                    aoTentarNovamente={() => carregarDetalhe(l.id)}
                    aoCopiar={copiarResumo}
                    contexto={contextoResolucao}
                  />
                ) : null}
              </AuditoriaCartao>
            );
          })}
        </div>
      )}

      {pagina.proximo ? (
        <div className="stf-acoes">
          <button type="button" className="stf-btn sec sm" onClick={mostrarMais} disabled={leitura === "carregando"}>
            {leitura === "carregando" ? "Carregando…" : "Mostrar mais"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
