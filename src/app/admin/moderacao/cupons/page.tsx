"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { TabelaStaff, type ColunaStaff } from "@/components/staff/Tabela";
import { CampoBusca, CampoSelect, Filtros, Resultado, Selo, Vazio, contemBusca } from "@/components/staff/ui";
import { EditorRecompensasExtras, extrasIncompletas } from "@/components/staff/EditorRecompensasExtras";
import { textoExtra } from "@/lib/recompensas";
import { formatarDataBrasilia } from "@/lib/format";
import type { CupomAdmin, RecompensaExtra } from "@/types";
import {
  alternarCupomStaff,
  excluirCupomStaff,
  listarCuponsStaff,
  salvarCupomStaff,
} from "./actions";
import "./cupom-form.css";

function isoParaLocal(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function localParaIso(valor: string): string | null {
  if (!valor.trim()) return null;
  const ms = Date.parse(valor);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

interface EdicaoCupom {
  id?: number;
  codigo: string;
  descontoPct: string;
  inicioLocal: string;
  fimLocal: string;
  usosMax: string;
  usosPorJogador: string;
  ativo: boolean;
  /** Usos já consumidos (só ao editar) — o novo limite total não pode ficar abaixo disso. */
  usosAtuais?: number;
  /** Prêmios entregues ao resgatar em "Cupons e Códigos" (S Ryō, S Token, lootbox…). */
  premios: RecompensaExtra[];
  /** O que o código dá. Decide quais campos aparecem. */
  modo: ModoCupom;
}

type ModoCupom = "desconto" | "premio" | "ambos";
const MODOS: { valor: ModoCupom; rotulo: string; dica: string }[] = [
  { valor: "desconto", rotulo: "Desconto", dica: "Vale na Loja, em “Aplicar cupom”." },
  { valor: "premio", rotulo: "Prêmio", dica: "Resgatado em Meu ninja → Cupons e Códigos." },
  { valor: "ambos", rotulo: "Os dois", dica: "Desconto na Loja e prêmio no resgate." },
];

const MSG_FALHA_REDE = "Falha de conexão com o servidor. Confira a internet e tente de novo.";

const USOS_PESSOA_ILIMITADO = 999_999;
const USOS_PESSOA_ATALHOS: Array<{ valor: number; rotulo: string }> = [
  { valor: 1, rotulo: "1×" },
  { valor: 2, rotulo: "2×" },
  { valor: 3, rotulo: "3×" },
  { valor: 5, rotulo: "5×" },
  { valor: 10, rotulo: "10×" },
  { valor: USOS_PESSOA_ILIMITADO, rotulo: "Ilimitado" },
];

const NOVO_CUPOM: EdicaoCupom = {
  codigo: "",
  descontoPct: "10",
  inicioLocal: "",
  fimLocal: "",
  usosMax: "",
  usosPorJogador: "1",
  ativo: true,
  premios: [],
  modo: "desconto",
};

export default function AdminCuponsPage() {
  const { mostrarToast } = useApp();
  const [cupons, setCupons] = useState<CupomAdmin[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<"todos" | "ativos" | "inativos">("todos");
  const [editando, setEditando] = useState<EdicaoCupom | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [alternandoIds, setAlternandoIds] = useState<Set<number>>(() => new Set());

  const recarregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await listarCuponsStaff();
      if (!r.ok) {
        mostrarToast(r.mensagem, { erro: true });
        return;
      }
      setCupons(r.data);
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setCarregando(false);
    }
  }, [mostrarToast]);

  useEffect(() => {
    let ativo = true;
    void listarCuponsStaff()
      .then((r) => {
        if (!ativo) return;
        if (!r.ok) {
          mostrarToast(r.mensagem, { erro: true });
        } else {
          setCupons(r.data);
        }
        setCarregando(false);
      })
      .catch(() => {
        if (!ativo) return;
        mostrarToast(MSG_FALHA_REDE, { erro: true });
        setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [mostrarToast]);

  const abrirEdicao = (c: CupomAdmin) => {
    setErro(null);
    setEditando({
      id: c.id,
      codigo: c.codigo,
      descontoPct: String(c.descontoPct),
      inicioLocal: isoParaLocal(c.inicioIso),
      fimLocal: isoParaLocal(c.fimIso),
      usosMax: c.usosMax === null ? "" : String(c.usosMax),
      usosPorJogador: String(c.usosPorJogador),
      ativo: c.ativo,
      // Cupom de prêmio conta resgates; de desconto conta compras.
      usosAtuais: Math.max(c.usos, c.resgates),
      premios: c.premios,
      modo: c.premios.length ? (c.descontoPct > 0 ? "ambos" : "premio") : "desconto",
    });
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    const codigo = editando.codigo.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,24}$/.test(codigo)) {
      return setErro("Use de 3 a 24 letras, números, _ ou - (sem espaços).");
    }
    const comDesconto = editando.modo !== "premio";
    const comPremio = editando.modo !== "desconto";
    const descontoPct = comDesconto ? parseInt(editando.descontoPct, 10) : 0;
    const premios = comPremio ? editando.premios : [];
    if (comDesconto && (!Number.isInteger(descontoPct) || descontoPct < 1 || descontoPct > 90)) {
      return setErro("O desconto vai de 1% a 90%.");
    }
    if (comPremio && !premios.length) {
      return setErro("Adicione ao menos um prêmio.");
    }
    if (extrasIncompletas(premios)) {
      return setErro("Preencha a quantidade de cada prêmio (e o nome do prêmio de RP).");
    }
    const usosPorJogador = parseInt(editando.usosPorJogador, 10);
    if (!Number.isInteger(usosPorJogador) || usosPorJogador < 1 || usosPorJogador > USOS_PESSOA_ILIMITADO) {
      return setErro("Informe pelo menos 1 uso por pessoa.");
    }
    const usosMax = editando.usosMax.trim() === "" ? null : parseInt(editando.usosMax, 10);
    if (usosMax !== null && (!Number.isInteger(usosMax) || usosMax < 1)) {
      return setErro("O limite total de usos deve ser vazio (ilimitado) ou maior que zero.");
    }
    if (usosMax !== null && editando.usosAtuais !== undefined && usosMax < editando.usosAtuais) {
      return setErro(
        `Este cupom já foi usado ${editando.usosAtuais} ${editando.usosAtuais === 1 ? "vez" : "vezes"}. O limite total não pode ser menor que isso.`,
      );
    }
    const inicioIso = localParaIso(editando.inicioLocal);
    const fimIso = localParaIso(editando.fimLocal);
    if (inicioIso && fimIso && Date.parse(fimIso) <= Date.parse(inicioIso)) {
      return setErro("A data final precisa ser depois da data inicial.");
    }

    setErro(null);
    setOcupado(true);
    try {
      const r = await salvarCupomStaff({
        ...(editando.id ? { id: editando.id } : {}),
        codigo,
        descontoPct,
        inicioIso,
        fimIso,
        usosMax,
        usosPorJogador,
        ativo: editando.ativo,
        premios,
      });
      if (!r.ok) return setErro(r.mensagem);
      mostrarToast(editando.id ? `Cupom ${codigo} atualizado.` : `Cupom ${codigo} criado.`);
      setEditando(null);
      await recarregar();
    } catch {
      setErro(MSG_FALHA_REDE);
    } finally {
      setOcupado(false);
    }
  };

  const excluir = async (c: CupomAdmin) => {
    if (!window.confirm(`Excluir o cupom “${c.codigo}”? O cupom sairá da lista. Compras e resgates já registrados serão preservados.`)) {
      return;
    }
    setOcupado(true);
    try {
      const r = await excluirCupomStaff(c.id);
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      mostrarToast(
        r.data.excluido
          ? `Cupom ${c.codigo} excluído.`
          : r.data.arquivado
            ? `Cupom ${c.codigo} removido da lista. O histórico foi preservado.`
            : `Cupom ${c.codigo} desativado. A remoção da lista precisa da migration de arquivamento.`,
      );
      if (r.data.excluido || r.data.arquivado) {
        setCupons((lista) => lista.filter((cupom) => cupom.id !== c.id));
      }
      if (editando?.id === c.id) setEditando(null);
      await recarregar();
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const alternar = async (c: CupomAdmin, ativo: boolean) => {
    if (alternandoIds.has(c.id)) return;
    setAlternandoIds((prev) => new Set(prev).add(c.id));
    try {
      const r = await alternarCupomStaff({ id: c.id, ativo });
      if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
      setCupons((prev) => prev.map((x) => (x.id === c.id ? { ...x, ativo } : x)));
      mostrarToast(`Cupom ${c.codigo} ${ativo ? "ativado" : "desativado"}.`);
    } catch {
      mostrarToast(MSG_FALHA_REDE, { erro: true });
    } finally {
      setAlternandoIds((prev) => {
        const prox = new Set(prev);
        prox.delete(c.id);
        return prox;
      });
    }
  };

  const filtrados = cupons.filter(
    (c) =>
      contemBusca(busca, c.codigo) &&
      (situacao === "todos" || (situacao === "ativos" ? c.ativo : !c.ativo)),
  );

  const colunas: ColunaStaff<CupomAdmin>[] = [
    {
      chave: "codigo",
      titulo: "Código",
      ordenar: (a, b) => a.codigo.localeCompare(b.codigo),
      renderizar: (c) => (
        <span className="stf-ninja">
          <b><code>{c.codigo}</code></b>
          <small>{c.usosPorJogador >= USOS_PESSOA_ILIMITADO ? "∞ por pessoa" : `${c.usosPorJogador}× por pessoa`}</small>
        </span>
      ),
    },
    {
      chave: "desconto",
      titulo: "Benefício",
      ordenar: (a, b) => a.descontoPct - b.descontoPct,
      renderizar: (c) => (
        <span className="stf-ninja">
          {c.descontoPct > 0 ? <b className="num">{c.descontoPct}% de desconto</b> : null}
          {c.premios.length ? <span className="cupons-premio">{c.premios.map(textoExtra).join(", ")}</span> : null}
        </span>
      ),
    },
    {
      chave: "usos",
      titulo: "Usos",
      alinhamento: "right",
      largura: "8rem",
      ordenar: (a, b) => Math.max(a.usos, a.resgates) - Math.max(b.usos, b.resgates),
      renderizar: (c) => (
        <span className="stf-ninja num">
          {c.premios.length ? (
            <>
              <b>{c.resgates} / {c.usosMax === null ? "∞" : c.usosMax}</b>
              <small>resgates{c.descontoPct > 0 ? ` · ${c.usos} compras` : ""}</small>
            </>
          ) : (
            <>
              {c.usos} / {c.usosMax === null ? "∞" : c.usosMax}
            </>
          )}
        </span>
      ),
    },
    {
      chave: "validade",
      titulo: "Validade",
      ocultarNoCelular: true,
      renderizar: (c) =>
        c.inicioIso || c.fimIso
          ? `${c.inicioIso ? formatarDataBrasilia(c.inicioIso) : "Agora"} → ${c.fimIso ? formatarDataBrasilia(c.fimIso) : "Sem fim"}`
          : "Sem prazo",
    },
    {
      chave: "ativo",
      titulo: "Situação",
      largura: "7.5rem",
      renderizar: (c) => (
        <label className="sw3-alternar" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={c.ativo}
            disabled={ocupado || alternandoIds.has(c.id)}
            aria-label={`Ativar cupom ${c.codigo}`}
            onChange={(e) => void alternar(c, e.target.checked)}
          />
          <Selo tom={c.ativo ? "ok" : "neutro"}>{c.ativo ? "Ativo" : "Inativo"}</Selo>
        </label>
      ),
    },
    {
      chave: "acoes",
      titulo: "Ações",
      alinhamento: "right",
      largura: "11rem",
      renderizar: (c) => (
        <span className="stf-acoes fim">
          <button type="button" className="stf-btn sec sm" onClick={() => abrirEdicao(c)}>
            Editar
          </button>
          <button type="button" className="stf-btn perigo sm" disabled={ocupado} onClick={() => void excluir(c)}>
            Excluir
          </button>
        </span>
      ),
    },
  ];

  return (
    <div className="stf-pilha cupons-painel">
      <header className="stf-sec-cab cupons-cabecalho">
        <div>
          <h2 id="cupons-titulo" className="stf-h2">
            <NarutoText>Cupons e códigos</NarutoText>
          </h2>
          <p className="stf-meta">
            Crie códigos de desconto para a Loja, prêmios para resgate em Meu ninja ou combine os dois no mesmo cupom.
          </p>
        </div>
        <button
          type="button"
          className="stf-btn"
          onClick={() => {
            setErro(null);
            setEditando({ ...NOVO_CUPOM });
          }}
        >
          + Novo cupom
        </button>
      </header>

      <section className="cupons-lista" aria-labelledby="cupons-titulo">
        <Filtros rotulo="Filtrar cupons">
          <CampoBusca
            id="busca-cupom"
            rotulo="Buscar por código"
            placeholder="Buscar por código"
            valor={busca}
            aoMudar={setBusca}
          />
          <CampoSelect
            id="f-cupom-sit"
            rotulo="Situação"
            valor={situacao}
            aoMudar={setSituacao}
            opcoes={[
              { valor: "todos", rotulo: "Todos" },
              { valor: "ativos", rotulo: "Ativos" },
              { valor: "inativos", rotulo: "Inativos" },
            ]}
          />
        </Filtros>

        <Resultado mostrando={filtrados.length} total={cupons.length} nome="cupons" />

        {carregando && cupons.length === 0 ? (
          <p className="stf-meta"><IndicadorCarregamento texto="Carregando cupons…" /></p>
        ) : (
          <TabelaStaff
            legenda="Lista de cupons e códigos da Loja SW3"
            colunas={colunas}
            linhas={filtrados}
            chave={(c) => c.id}
            vazio={
              cupons.length === 0 ? (
                <Vazio
                  titulo="Nenhum cupom cadastrado"
                  acao={{
                    rotulo: "Criar primeiro cupom",
                    onClick: () => {
                      setErro(null);
                      setEditando({ ...NOVO_CUPOM });
                    },
                  }}
                />
              ) : (
                <Vazio
                  titulo="Nenhum cupom com esses filtros"
                  acao={{
                    rotulo: "Limpar filtros",
                    onClick: () => {
                      setBusca("");
                      setSituacao("todos");
                    },
                  }}
                />
              )
            }
          />
        )}
      </section>

      <BottomSheet
        aberto={editando !== null}
        tituloId="h-ed-cupom"
        onFechar={() => {
          if (!ocupado) setEditando(null);
        }}
        className="stf-sheet"
      >
        {editando ? (
          <form className="stf-form" onSubmit={salvar} noValidate>
            <h2 id="h-ed-cupom" className="stf-h2">
              {editando.id ? `Editar cupom ${editando.codigo}` : "Novo cupom"}
            </h2>
            <label>
              Código
              <input
                required
                maxLength={24}
                placeholder="Ex.: SHINOBI15"
                className="cpf-codigo"
                value={editando.codigo}
                onChange={(e) => setEditando({ ...editando, codigo: e.target.value.toUpperCase().replace(/\s/g, "") })}
              />
            </label>

            <fieldset className="cpf-bloco">
              <legend>O que o código dá</legend>
              <div className="cpf-modos" role="radiogroup" aria-label="Tipo do cupom">
                {MODOS.map((m) => (
                  <button
                    key={m.valor}
                    type="button"
                    role="radio"
                    aria-checked={editando.modo === m.valor}
                    className="cpf-modo"
                    onClick={() => setEditando({ ...editando, modo: m.valor })}
                  >
                    {m.rotulo}
                  </button>
                ))}
              </div>
              <p className="cpf-dica">{MODOS.find((m) => m.valor === editando.modo)?.dica}</p>

              {editando.modo !== "premio" ? (
                <label className="cpf-desconto">
                  Desconto
                  <span className="cpf-sufixo">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={90}
                      value={editando.descontoPct}
                      onChange={(e) => setEditando({ ...editando, descontoPct: e.target.value })}
                    />
                    <span aria-hidden="true">%</span>
                  </span>
                </label>
              ) : null}

              {editando.modo !== "desconto" ? (
                <EditorRecompensasExtras
                  valor={editando.premios}
                  onChange={(premios) => setEditando({ ...editando, premios })}
                  titulo="Prêmios"
                  max={10}
                  opcional={false}
                />
              ) : null}
            </fieldset>

            <fieldset className="cpf-bloco">
              <legend>Limites</legend>
              <div className="cpf-campo">
                <span className="cpf-rot">Usos por pessoa</span>
                <div className="cpf-chips" role="group" aria-label="Usos por pessoa">
                  {(USOS_PESSOA_ATALHOS.some((op) => op.valor === Number(editando.usosPorJogador))
                    ? USOS_PESSOA_ATALHOS
                    : [{ valor: Number(editando.usosPorJogador), rotulo: `${editando.usosPorJogador}×` }, ...USOS_PESSOA_ATALHOS]
                  ).map((op) => (
                    <button
                      key={op.valor}
                      type="button"
                      className="cpf-chip"
                      aria-pressed={Number(editando.usosPorJogador) === op.valor}
                      onClick={() => setEditando({ ...editando, usosPorJogador: String(op.valor) })}
                    >
                      {op.rotulo}
                    </button>
                  ))}
                </div>
              </div>
              <label>
                Total de usos {editando.modo === "desconto" ? "" : "(resgates)"}
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={999_999}
                  placeholder="Sem limite"
                  value={editando.usosMax}
                  onChange={(e) => setEditando({ ...editando, usosMax: e.target.value })}
                />
              </label>
            </fieldset>

            <fieldset className="cpf-bloco">
              <legend>
                Validade <span className="cpf-opc">opcional</span>
              </legend>
              <div className="stf-form-linha">
                <label>
                  Começa em
                  <input
                    type="datetime-local"
                    value={editando.inicioLocal}
                    onChange={(e) => setEditando({ ...editando, inicioLocal: e.target.value })}
                  />
                </label>
                <label>
                  Termina em
                  <input
                    type="datetime-local"
                    value={editando.fimLocal}
                    onChange={(e) => setEditando({ ...editando, fimLocal: e.target.value })}
                  />
                </label>
              </div>
            </fieldset>

            <label className="stf-check">
              <input
                type="checkbox"
                checked={editando.ativo}
                onChange={(e) => setEditando({ ...editando, ativo: e.target.checked })}
              />
              Cupom ativo
            </label>
            {erro ? <p className="field-err" role="alert">{erro}</p> : null}
            <div className="stf-acoes">
              <button type="button" className="stf-btn sec" disabled={ocupado} onClick={() => setEditando(null)}>
                Cancelar
              </button>
              <button type="submit" className="stf-btn" disabled={ocupado}>
                {editando.id ? "Salvar cupom" : "Criar cupom"}
              </button>
            </div>
          </form>
        ) : null}
      </BottomSheet>
    </div>
  );
}
