"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  escolherClaAction,
  escolherFanmadeAction,
} from "@/app/perfil/giros-actions";
import { useApp } from "@/context/AppContext";
import { formatarRyo } from "@/lib/format";
import {
  CLAS_OPCOES,
  FANMADES_OPCOES,
  type EscolhaSalva,
  type OpcaoGiro,
  type TipoEscolhaDireta,
} from "@/lib/giros";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import { Sons } from "@/lib/sons";
import { NarutoText } from "./NarutoText";
import "./giro-animacao.css";
import "./fanmade-escolha.css";

interface ConfigEscolha {
  kicker: string;
  titulo: string;
  listaAria: string;
  opcoes: OpcaoGiro[];
  nomeItem: string;
  placeholderBusca: string;
  rotuloVazio: string;
  dicaInicial: string;
  botaoSemSelecao: string;
  botaoTodosObtidos: string;
  msgTodosObtidos: (total: number) => string;
  msgJaPossui: string;
  seloSalvo: string;
  prefixoToast: string;
  rotuloSelecionado: string;
  textoSucesso: string;
  textoConfirmacao: (nome: string) => string;
  chaveStorage: string;
  escolher: (codigo: string, chave: string) => Promise<{ codigo?: string; erro?: string; chaveRecusada?: true }>;
}

const CONFIG_ESCOLHA: Record<TipoEscolhaDireta, ConfigEscolha> = {
  fanmade: {
    kicker: "秘伝 · Kekkei Fanmade",
    titulo: "Escolher Kekkei Fanmade",
    listaAria: "Lista de Kekkei Fanmade",
    opcoes: FANMADES_OPCOES,
    nomeItem: "Fanmade à Escolha",
    placeholderBusca: "Buscar Kekkei Fanmade...",
    rotuloVazio: "Nenhuma Kekkei Fanmade encontrada com esse nome.",
    dicaInicial: "Toque em uma Kekkei Fanmade acima para escolher e salvar no seu inventário.",
    botaoSemSelecao: "Escolha uma Kekkei",
    botaoTodosObtidos: "Todas obtidas",
    msgTodosObtidos: (total) => `Você já possui todas as ${total} Kekkei Fanmade no inventário.`,
    msgJaPossui: "Você já possui esta Kekkei Fanmade no inventário.",
    seloSalvo: "Salva no inventário",
    prefixoToast: "Kekkei Fanmade salva no inventário",
    rotuloSelecionado: "Selecionada",
    textoSucesso: "Adicionada ao seu inventário. A staff recebeu uma nota para registrar na sua ficha.",
    textoConfirmacao: (nome) =>
      `Ao confirmar, 1 unidade de Fanmade à Escolha será usada e ${nome} ficará salva no seu inventário.`,
    chaveStorage: "sw3-fanmade-pendente",
    escolher: escolherFanmadeAction,
  },
  cla: {
    kicker: "一族 · Clã Ninja",
    titulo: "Escolher Clã",
    listaAria: "Lista de clãs disponíveis",
    opcoes: CLAS_OPCOES,
    nomeItem: "Escolher Clã",
    placeholderBusca: "Buscar clã pelo nome...",
    rotuloVazio: "Nenhum clã encontrado com esse nome.",
    dicaInicial: "Toque em um clã acima para escolher e salvar no seu inventário.",
    botaoSemSelecao: "Escolha um clã",
    botaoTodosObtidos: "Todos obtidos",
    msgTodosObtidos: (total) => `Você já possui todos os ${total} clãs no inventário.`,
    msgJaPossui: "Você já possui este clã no inventário.",
    seloSalvo: "Salvo no inventário",
    prefixoToast: "Clã salvo no inventário",
    rotuloSelecionado: "Selecionado",
    textoSucesso: "Adicionado ao seu inventário. A staff recebeu uma nota para registrar na sua ficha.",
    textoConfirmacao: (nome) =>
      `Ao confirmar, 1 unidade de Escolher Clã será usada e ${nome} ficará salvo no seu inventário.`,
    chaveStorage: "sw3-cla-pendente",
    escolher: escolherClaAction,
  },
};

function normalizarBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export interface ModalEscolhaFanmadeProps {
  tipo?: TipoEscolhaDireta;
  quantidade: number;
  salvas: EscolhaSalva[];
  onFechar: () => void;
  onEscolhida: (salva: EscolhaSalva) => void;
}

export function ModalEscolhaFanmade({
  tipo = "fanmade",
  quantidade,
  salvas,
  onFechar,
  onEscolhida,
}: ModalEscolhaFanmadeProps) {
  const cfg = CONFIG_ESCOLHA[tipo];
  const { registrarSheetAberta, mostrarToast } = useApp();
  const router = useRouter();

  const [abertoVisual, setAbertoVisual] = useState(false);
  const [busca, setBusca] = useState("");
  const [selecionada, setSelecionada] = useState<OpcaoGiro | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [recemSalva, setRecemSalva] = useState<EscolhaSalva | null>(null);
  const [salvasLocais, setSalvasLocais] = useState<EscolhaSalva[]>(salvas);
  const [quantidadeLocal, setQuantidadeLocal] = useState(quantidade);
  const [quantidadeRecebida, setQuantidadeRecebida] = useState(quantidade);

  if (quantidade !== quantidadeRecebida && !enviando) {
    setQuantidadeRecebida(quantidade);
    setQuantidadeLocal(quantidade);
  }

  const codigosSalvos = useMemo(() => {
    const set = new Set<string>();
    for (const s of salvas) set.add(s.codigo);
    for (const s of salvasLocais) set.add(s.codigo);
    return set;
  }, [salvas, salvasLocais]);

  const opcoesFiltradas = useMemo(() => {
    const termo = normalizarBusca(busca);
    if (!termo) return cfg.opcoes;
    return cfg.opcoes.filter((op) => normalizarBusca(op.nome).includes(termo));
  }, [busca, cfg.opcoes]);

  const mostraBusca = cfg.opcoes.length > 12;
  const todasObtidas = codigosSalvos.size >= cfg.opcoes.length;
  const trava = useRef(false);
  const chavesPorCodigo = useRef<Record<string, string>>({});
  const dialogRef = useRef<HTMLDivElement>(null);
  const fecharRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const liberar = registrarSheetAberta();
    const raf = requestAnimationFrame(() => setAbertoVisual(true));
    return () => {
      cancelAnimationFrame(raf);
      liberar();
    };
  }, [registrarSheetAberta]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !trava.current) {
        e.preventDefault();
        onFechar();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focaveis = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            "input:not([disabled]), button:not([disabled]), summary, a[href], [tabindex]:not([tabindex='-1'])",
          ),
        );
        if (focaveis.length === 0) return;
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        if (e.shiftKey && document.activeElement === primeiro) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primeiro.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onFechar]);

  function lerOuCriarChave(codigo: string): string {
    const chaveStorage = `${cfg.chaveStorage}-${codigo}`;
    let atual = chavesPorCodigo.current[codigo];
    if (!atual) {
      try {
        atual = sessionStorage.getItem(chaveStorage) ?? "";
      } catch {
        atual = "";
      }
      if (!atual) atual = criarChaveIdempotencia();
      chavesPorCodigo.current[codigo] = atual;
      try {
        sessionStorage.setItem(chaveStorage, atual);
      } catch {
        // A referência em memória ainda protege contra clique duplo.
      }
    }
    return atual;
  }

  function limparChave(codigo: string) {
    delete chavesPorCodigo.current[codigo];
    try {
      sessionStorage.removeItem(`${cfg.chaveStorage}-${codigo}`);
    } catch {
      // ignore
    }
  }

  async function confirmarEscolha() {
    if (trava.current || !selecionada || quantidadeLocal <= 0) return;
    if (codigosSalvos.has(selecionada.id)) {
      setErro(cfg.msgJaPossui);
      return;
    }

    const alvo = selecionada;
    trava.current = true;
    setEnviando(true);
    setErro("");

    try {
      const chaveAtual = lerOuCriarChave(alvo.id);
      let resposta = await cfg.escolher(alvo.id, chaveAtual);
      if ("chaveRecusada" in resposta && resposta.chaveRecusada) {
        limparChave(alvo.id);
        const novaChave = lerOuCriarChave(alvo.id);
        resposta = await cfg.escolher(alvo.id, novaChave);
        if ("chaveRecusada" in resposta && resposta.chaveRecusada) {
          limparChave(alvo.id);
        }
      }

      if (!resposta.codigo) {
        Sons.tocar("ui_erro");
        setErro(resposta.erro ?? "Não foi possível salvar sua escolha.");
        return;
      }

      limparChave(alvo.id);
      const novaSalva: EscolhaSalva = {
        codigo: alvo.id,
        nome: alvo.nome,
        imagem: alvo.imagem,
        criadoEm: new Date().toISOString(),
      };

      setQuantidadeLocal((anterior) => Math.max(0, anterior - 1));
      setSalvasLocais((anterior) =>
        anterior.some((item) => item.codigo === novaSalva.codigo)
          ? anterior
          : [novaSalva, ...anterior],
      );
      setRecemSalva(novaSalva);
      setSelecionada(null);
      Sons.tocar("spin_resultado_raro", { variar: false });
      mostrarToast(`${cfg.prefixoToast}: ${alvo.nome}`);
      onEscolhida(novaSalva);
      router.refresh();
      requestAnimationFrame(() => fecharRef.current?.focus());
    } catch {
      Sons.tocar("ui_erro");
      setErro("A conexão caiu. Tente novamente para confirmar a mesma escolha.");
    } finally {
      setEnviando(false);
      trava.current = false;
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className={`kg-ov${abertoVisual ? " on" : ""}`}>
      <div
        className="kg-back"
        aria-hidden="true"
        onClick={() => {
          if (!trava.current) onFechar();
        }}
      />
      <div
        ref={dialogRef}
        className="kg-scroll fm-scroll"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fmTitle"
      >
        <div className="kg-rod" aria-hidden="true">
          <span className="cap" />
          <span className="body" />
          <span className="cap" />
        </div>

        <div className="kg-paper fm-paper">
          <p className="kg-kicker fm-kicker">{cfg.kicker}</p>
          <h2 id="fmTitle">
            <NarutoText>{cfg.titulo}</NarutoText>
          </h2>

          <div className="fm-meta">
            <span>
              {quantidadeLocal > 0
                ? `${formatarRyo(quantidadeLocal)} ${quantidadeLocal === 1 ? "escolha disponível" : "escolhas disponíveis"}`
                : "Nenhuma escolha disponível"}
            </span>
            <span className="fm-meta-cont">
              {codigosSalvos.size}/{cfg.opcoes.length} no inventário
            </span>
          </div>

          {recemSalva ? (
            <div className="fm-sucesso" role="status" aria-live="polite">
              {recemSalva.imagem ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={recemSalva.imagem}
                  alt={recemSalva.nome}
                  width={64}
                  height={64}
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
              <div className="fm-sucesso-txt">
                <span className="fm-selo obtida" style={{ justifySelf: "start" }}>
                  {cfg.seloSalvo}
                </span>
                <b>
                  <NarutoText>{recemSalva.nome}</NarutoText>
                </b>
                <small>{cfg.textoSucesso}</small>
              </div>
            </div>
          ) : null}

          {mostraBusca ? (
            <div className="fm-busca">
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={cfg.placeholderBusca}
                aria-label={cfg.placeholderBusca}
                disabled={enviando}
              />
            </div>
          ) : null}

          <div className={mostraBusca ? "fm-grid-scroll" : undefined}>
            {opcoesFiltradas.length > 0 ? (
              <div
                className="fm-grid"
                role="group"
                aria-label={cfg.listaAria}
              >
                {opcoesFiltradas.map((opcao) => {
                  const jaTem = codigosSalvos.has(opcao.id);
                  const estaSelecionada = selecionada?.id === opcao.id;
                  return (
                    <button
                      key={opcao.id}
                      type="button"
                      className={`fm-card${jaTem ? " salva" : ""}${estaSelecionada ? " sel" : ""}`}
                      disabled={jaTem || enviando}
                      aria-pressed={estaSelecionada}
                      aria-label={`${opcao.nome}${jaTem ? " — já está no seu inventário" : ""}`}
                      data-som-hover={jaTem ? undefined : "ui_hover"}
                      onClick={() => {
                        if (jaTem || enviando) return;
                        setErro("");
                        setSelecionada(opcao);
                      }}
                    >
                      {opcao.imagem ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          className="fm-card-img"
                          src={opcao.imagem}
                          alt=""
                          width={58}
                          height={58}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : null}
                      <span className="fm-card-nome">{opcao.nome}</span>
                      {jaTem ? (
                        <span className="fm-selo obtida">No inventário</span>
                      ) : estaSelecionada ? (
                        <span className="fm-selo ativa">{cfg.rotuloSelecionado}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="fm-vazio">{cfg.rotuloVazio}</p>
            )}
          </div>

          {selecionada && !todasObtidas ? (
            <div className="fm-confirm" aria-live="polite">
              {selecionada.imagem ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selecionada.imagem}
                  alt=""
                  width={48}
                  height={48}
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
              <div className="fm-confirm-txt">
                <b>{cfg.rotuloSelecionado}: {selecionada.nome}</b>
                <small>{cfg.textoConfirmacao(selecionada.nome)}</small>
              </div>
            </div>
          ) : todasObtidas ? (
            <p className="note-s" role="status">
              {cfg.msgTodosObtidos(cfg.opcoes.length)}
            </p>
          ) : (
            <p className="note-s">{cfg.dicaInicial}</p>
          )}

          {erro ? (
            <p className="field-err" role="alert">
              {erro}
            </p>
          ) : null}

          <div className="kg-acts">
            <button
              ref={fecharRef}
              type="button"
              className="btn sec"
              disabled={enviando}
              onClick={onFechar}
            >
              <NarutoText>Fechar</NarutoText>
            </button>
            <button
              type="button"
              className="btn"
              disabled={enviando || quantidadeLocal <= 0 || !selecionada || todasObtidas}
              data-som-hover="ui_hover"
              onClick={() => void confirmarEscolha()}
            >
              <NarutoText>
                {enviando
                  ? "Salvando..."
                  : todasObtidas
                  ? cfg.botaoTodosObtidos
                  : quantidadeLocal <= 0
                  ? "Sem unidades"
                  : selecionada
                  ? "Confirmar escolha"
                  : cfg.botaoSemSelecao}
              </NarutoText>
            </button>
          </div>
        </div>

        <div className="kg-rod" aria-hidden="true">
          <span className="cap" />
          <span className="body" />
          <span className="cap" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
