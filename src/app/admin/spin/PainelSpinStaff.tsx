"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { EmblemaCla } from "@/components/spin/EmblemaCla";
import { TabelaStaff, type ColunaStaff } from "@/components/staff/Tabela";
import { CampoBusca, CampoSelect, Filtros, Resultado, Selo, Vazio, contemBusca } from "@/components/staff/ui";
import { ORIGEM_LABEL, type ClaSpin, type OrigemSpin } from "@/lib/spin-clas";
import { darSpinExtraAction, resetarClaSpinAction, salvarClaSpinAction } from "./actions";
import "@/components/spin/spin-clas.css";

export interface EstadoJogadorSpin {
  jogadorId: string;
  gratisUsado: boolean;
  extras: number;
  cla: string | null;
}
export interface RegistroSpin {
  id: number;
  jogadorId: string;
  cla: string;
  origem: OrigemSpin;
  em: string;
}

const MSG_REDE = "Falha de conexão com o servidor. Confira a internet e tente de novo.";
const dataHora = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

type FiltroAtivo = "todos" | "ativos" | "inativos";

export function PainelSpinStaff({
  erro,
  clas,
  estados,
  historico,
}: {
  erro: "nao_ativado" | "falha" | null;
  clas: ClaSpin[];
  estados: EstadoJogadorSpin[];
  historico: RegistroSpin[];
}) {
  const router = useRouter();
  const { jogadores, mostrarToast } = useApp();
  const [rascunho, setRascunho] = useState<Record<number, ClaSpin>>({});
  const [salvando, setSalvando] = useState<number | null>(null);
  const [buscaCla, setBuscaCla] = useState("");
  const [filtroAtivo, setFiltroAtivo] = useState<FiltroAtivo>("todos");
  const [jogadorId, setJogadorId] = useState("");
  const [buscaJog, setBuscaJog] = useState("");
  const [qtd, setQtd] = useState(1);
  const [devolver, setDevolver] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [buscaHist, setBuscaHist] = useState("");
  const buscaHistDif = useDeferredValue(buscaHist);

  const nomeDe = useMemo(() => {
    const m = new Map(jogadores.map((j) => [j.id, j.nome || j.usuario]));
    return (id: string) => m.get(id) ?? "Jogador removido";
  }, [jogadores]);
  const estadoDe = useMemo(() => new Map(estados.map((e) => [e.jogadorId, e])), [estados]);

  const atual = (c: ClaSpin) => rascunho[c.id] ?? c;
  const mudou = (c: ClaSpin) => {
    const r = rascunho[c.id];
    return Boolean(r && (r.cor !== c.cor || r.icone !== c.icone || r.ativo !== c.ativo || r.peso !== c.peso));
  };
  const editar = (c: ClaSpin, patch: Partial<ClaSpin>) => setRascunho((s) => ({ ...s, [c.id]: { ...atual(c), ...patch } }));

  const totalPesoAtivo = clas.reduce((s, c) => (atual(c).ativo ? s + atual(c).peso : s), 0);
  const ativos = clas.filter((c) => c.ativo).length;

  const salvar = async (c: ClaSpin) => {
    const r = atual(c);
    setSalvando(c.id);
    try {
      const res = await salvarClaSpinAction({ id: c.id, cor: r.cor, icone: r.icone, ativo: r.ativo, peso: r.peso });
      if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
      mostrarToast(`${c.nome} salvo.`);
      setRascunho((s) => {
        const { [c.id]: _, ...resto } = s;
        return resto;
      });
      router.refresh();
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setSalvando(null);
    }
  };

  const darExtra = async () => {
    if (!jogadorId) return mostrarToast("Escolha um jogador.", { erro: true });
    setOcupado(true);
    try {
      const r = await darSpinExtraAction({ jogadorId, qtd });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(`${qtd} spin${qtd > 1 ? "s" : ""} extra para ${nomeDe(jogadorId)} (total: ${r.data.extras}).`);
      router.refresh();
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const resetar = async () => {
    if (!jogadorId) return mostrarToast("Escolha um jogador.", { erro: true });
    const e = estadoDe.get(jogadorId);
    const msg = `Resetar o clã do spin de ${nomeDe(jogadorId)}${e?.cla ? ` (${e.cla})` : ""}?` +
      (devolver ? " Ele poderá girar de novo de graça." : "") +
      " O cargo no Discord precisa ser tirado à mão.";
    if (!window.confirm(msg)) return;
    setOcupado(true);
    try {
      const r = await resetarClaSpinAction({ jogadorId, devolverGratis: devolver });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(`Clã de ${nomeDe(jogadorId)} resetado.`);
      router.refresh();
    } catch {
      mostrarToast(MSG_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  if (erro) {
    return (
      <Vazio titulo={erro === "nao_ativado" ? "Spin de Clãs ainda não ativado" : "Não deu para carregar o Spin"}>
        {erro === "nao_ativado"
          ? "Rode a migration 20261207000045_spin_clas.sql no Supabase para ligar o sistema."
          : MSG_REDE}
      </Vazio>
    );
  }

  const clasVisiveis = clas.filter(
    (c) =>
      contemBusca(buscaCla, c.nome) &&
      (filtroAtivo === "todos" || (filtroAtivo === "ativos" ? atual(c).ativo : !atual(c).ativo)),
  );

  const colunasClas: ColunaStaff<ClaSpin>[] = [
    {
      chave: "nome",
      titulo: "Clã",
      ordenar: (a, b) => a.nome.localeCompare(b.nome, "pt-BR"),
      renderizar: (c) => (
        <span className={`spn-stf-linha${atual(c).ativo ? "" : " spn-stf-inativo"}`}>
          <EmblemaCla nome={c.nome} cor={atual(c).cor} icone={atual(c).icone} tamanho={32} />
          <b>{c.nome}</b>
        </span>
      ),
    },
    {
      chave: "cor",
      titulo: "Cor e ícone",
      ocultarNoCelular: true,
      renderizar: (c) => (
        <span className="spn-stf-linha">
          <input type="color" aria-label={`Cor de ${c.nome}`} value={atual(c).cor} onChange={(e) => editar(c, { cor: e.target.value })} />
          <input
            className="spn-stf-ico"
            aria-label={`Ícone de ${c.nome} (até 4 letras ou /giros/arquivo.webp)`}
            value={atual(c).icone}
            maxLength={80}
            onChange={(e) => editar(c, { icone: e.target.value })}
          />
        </span>
      ),
    },
    {
      chave: "peso",
      titulo: "Peso · chance",
      ordenar: (a, b) => a.peso - b.peso,
      renderizar: (c) => {
        const r = atual(c);
        return (
          <span className="spn-stf-linha">
            <input
              className="spn-stf-num"
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              aria-label={`Peso de ${c.nome}`}
              value={r.peso}
              onChange={(e) => editar(c, { peso: Math.min(1000, Math.max(1, Math.floor(Number(e.target.value) || 1))) })}
            />
            <small>
              {r.ativo && totalPesoAtivo > 0
                ? (r.peso / totalPesoAtivo).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 2 })
                : "—"}
            </small>
          </span>
        );
      },
    },
    {
      chave: "ativo",
      titulo: "Status",
      renderizar: (c) => (
        <label className="stf-check">
          <input type="checkbox" checked={atual(c).ativo} onChange={(e) => editar(c, { ativo: e.target.checked })} />
          {atual(c).ativo ? <Selo tom="ok">✓ Ativo</Selo> : <Selo tom="alerta">⏸ Fora</Selo>}
        </label>
      ),
    },
    {
      chave: "salvar",
      titulo: "",
      alinhamento: "right",
      renderizar: (c) =>
        mudou(c) ? (
          <span className="spn-stf-linha">
            <button type="button" className="stf-btn sm" disabled={salvando === c.id} onClick={() => void salvar(c)}>
              {salvando === c.id ? "Salvando…" : "Salvar"}
            </button>
            <button
              type="button"
              className="stf-btn fantasma sm"
              onClick={() => setRascunho((s) => {
                const { [c.id]: _, ...resto } = s;
                return resto;
              })}
            >
              Desfazer
            </button>
          </span>
        ) : null,
    },
  ];

  const histVisivel = historico.filter((h) => contemBusca(buscaHistDif, nomeDe(h.jogadorId), h.cla));
  const colunasHist: ColunaStaff<RegistroSpin>[] = [
    { chave: "em", titulo: "Quando", largura: "9rem", ordenar: (a, b) => a.em.localeCompare(b.em), renderizar: (h) => dataHora.format(new Date(h.em)) },
    { chave: "jog", titulo: "Jogador", renderizar: (h) => nomeDe(h.jogadorId) },
    { chave: "cla", titulo: "Clã", renderizar: (h) => <b>{h.cla}</b> },
    {
      chave: "origem",
      titulo: "Origem",
      ocultarNoCelular: true,
      renderizar: (h) => <Selo tom={h.origem === "gratis" ? "info" : h.origem === "extra" ? "ok" : "neutro"}>{ORIGEM_LABEL[h.origem]}</Selo>,
    },
  ];

  const jogadoresFiltrados = jogadores
    .filter((j) => contemBusca(buscaJog, j.nome, j.usuario))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const sel = jogadorId ? estadoDe.get(jogadorId) : undefined;
  const qtdAlterados = Object.keys(rascunho).filter((id) => {
    const c = clas.find((x) => x.id === Number(id));
    return c && mudou(c);
  }).length;

  return (
    <div className="stf-pilha">
      <div className="stf-sec-cab">
        <div>
          <h2 className="stf-h2">
            <NarutoText>Spin de Clãs</NarutoText>
          </h2>
          <p className="stf-meta">
            {ativos} de {clas.length} clãs ativos · {historico.length} spins recentes. O jogador gira em /spin (1 grátis,
            depois spin extra ou Tubo Células).
          </p>
        </div>
      </div>

      <section className="panel spn-stf-jog" aria-labelledby="spnJog">
        <h3 id="spnJog" className="stf-h2">
          <NarutoText>Jogador</NarutoText>
        </h3>
        <Filtros rotulo="Escolher jogador">
          <CampoBusca id="spnBuscaJog" valor={buscaJog} aoMudar={setBuscaJog} placeholder="Buscar jogador…" rotulo="Buscar jogador" />
          <label className="stf-campo" htmlFor="spnJogSel">
            <span className="stf-campo-r">Jogador</span>
            <select id="spnJogSel" value={jogadorId} onChange={(e) => setJogadorId(e.target.value)}>
              <option value="">Escolha…</option>
              {jogadoresFiltrados.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.nome}
                  {estadoDe.get(j.id)?.cla ? ` · ${estadoDe.get(j.id)?.cla}` : ""}
                </option>
              ))}
            </select>
          </label>
        </Filtros>
        {jogadorId ? (
          <p className="stf-meta" aria-live="polite">
            Clã do spin: <b>{sel?.cla ?? "nenhum"}</b> · Grátis: {sel?.gratisUsado ? "usado" : "disponível"} · Extras:{" "}
            <b>{sel?.extras ?? 0}</b>
          </p>
        ) : null}
        <div className="spn-stf-jog-acoes">
          <label className="stf-campo" htmlFor="spnQtd">
            <span className="stf-campo-r">Spins extras</span>
            <input
              id="spnQtd"
              className="spn-stf-num"
              type="number"
              min={1}
              max={20}
              value={qtd}
              onChange={(e) => setQtd(Math.min(20, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
            />
          </label>
          <button type="button" className="stf-btn sucesso" disabled={ocupado || !jogadorId} onClick={() => void darExtra()}>
            + Dar spin extra
          </button>
          <label className="stf-check">
            <input type="checkbox" checked={devolver} onChange={(e) => setDevolver(e.target.checked)} />
            Devolver o spin grátis
          </label>
          <button type="button" className="stf-btn perigo" disabled={ocupado || !jogadorId || !sel} onClick={() => void resetar()}>
            Resetar clã
          </button>
        </div>
      </section>

      <section aria-labelledby="spnClas" className="stf-pilha">
        <div className="stf-sec-cab">
          <h3 id="spnClas" className="stf-h2">
            <NarutoText>Clãs do spin</NarutoText>
            {qtdAlterados ? <Selo tom="alerta">{qtdAlterados} sem salvar</Selo> : null}
          </h3>
        </div>
        <Filtros rotulo="Filtrar clãs">
          <CampoBusca id="spnBuscaCla" valor={buscaCla} aoMudar={setBuscaCla} placeholder="Buscar clã…" rotulo="Buscar clã" />
          <CampoSelect<FiltroAtivo>
            id="spnFiltroAtivo"
            rotulo="Status"
            valor={filtroAtivo}
            aoMudar={setFiltroAtivo}
            opcoes={[
              { valor: "todos", rotulo: "Todos" },
              { valor: "ativos", rotulo: "Ativos" },
              { valor: "inativos", rotulo: "Fora do spin" },
            ]}
          />
        </Filtros>
        <Resultado mostrando={clasVisiveis.length} total={clas.length} nome="clãs" />
        <TabelaStaff
          legenda="Clãs do Spin de Clãs"
          colunas={colunasClas}
          linhas={clasVisiveis}
          chave={(c) => c.id}
          porPagina={60}
          vazio={<Vazio titulo="Nenhum clã encontrado" />}
        />
      </section>

      <section aria-labelledby="spnHist" className="stf-pilha">
        <div className="stf-sec-cab">
          <h3 id="spnHist" className="stf-h2">
            <NarutoText>Histórico de spins</NarutoText>
          </h3>
        </div>
        <Filtros rotulo="Filtrar histórico">
          <CampoBusca id="spnBuscaHist" valor={buscaHist} aoMudar={setBuscaHist} placeholder="Buscar jogador ou clã…" rotulo="Buscar no histórico" />
        </Filtros>
        <Resultado mostrando={histVisivel.length} total={historico.length} nome="spins" />
        <TabelaStaff
          legenda="Histórico de spins"
          colunas={colunasHist}
          linhas={histVisivel}
          chave={(h) => h.id}
          ordemInicial={{ chave: "em", direcao: "desc" }}
          vazio={<Vazio titulo="Nenhum spin ainda">Quando um jogador girar, aparece aqui.</Vazio>}
        />
      </section>
    </div>
  );
}
