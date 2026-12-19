"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { girarAction } from "@/app/perfil/giros-actions";
import { useApp } from "@/context/AppContext";
import { formatarRyo, RARIDADE_LABEL } from "@/lib/format";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import { GIROS, type OpcaoGiro, type TipoGiro } from "@/lib/giros";
import { NarutoText } from "./NarutoText";
import { EmblemaCla } from "./spin/EmblemaCla";
import "./spin/spin-clas.css";
import { ThumbItem } from "./ThumbItem";
import "./giro-animacao.css";
import { Sons } from "@/lib/sons";

const PASSOS = 38;
const ALTURA_CELULA = 76;
const DURACAO_ANIMACAO = 4200;

const KICKER_TIPO: Record<TipoGiro, string> = {
  kekkei: "血継限界 · Linhagem",
  cla: "一族 · Clã Ninja",
  fanmade: "秘伝 · Kekkei Fanmade",
};

/**
 * Giro que não vem do giros.json (ex.: Spin de Clãs, com clãs e sorteio próprios no banco).
 * Usa a mesma roleta; só troca a lista, os textos e quem sorteia.
 */
export interface FonteGiro {
  id: string;
  titulo: string;
  kicker: string;
  opcoes: OpcaoGiro[];
  girar: (chave: string) => Promise<{ codigo?: string; erro?: string }>;
  /** Texto do contador quando há giros (padrão: "N giros guardados"). */
  rotuloQuantidade?: (n: number) => string;
}

export interface ModalGiroProps {
  tipo?: TipoGiro;
  fonte?: FonteGiro;
  quantidade: number;
  onFechar: () => void;
  onResultado?: (opcao: OpcaoGiro) => void;
}

export function ModalGiro({
  tipo,
  fonte,
  quantidade,
  onFechar,
  onResultado,
}: ModalGiroProps) {
  const { registrarSheetAberta, mostrarToast } = useApp();
  const { titulo, opcoes } = fonte ?? GIROS[tipo ?? "kekkei"];
  const idGiro = fonte?.id ?? tipo ?? "kekkei";
  const kicker = fonte?.kicker ?? KICKER_TIPO[tipo ?? "kekkei"];
  const router = useRouter();

  const [abertoVisual, setAbertoVisual] = useState(false);
  const [fase, setFase] = useState<"pronto" | "enviando" | "animando" | "resultado">("pronto");
  const [premio, setPremio] = useState<OpcaoGiro | null>(null);
  const [fitaAnimacao, setFitaAnimacao] = useState<OpcaoGiro[]>(() => opcoes.slice(0, 3));
  const [offsetY, setOffsetY] = useState(0);
  const [transicaoAtiva, setTransicaoAtiva] = useState(false);
  const [duracaoGiro, setDuracaoGiro] = useState(DURACAO_ANIMACAO);
  const [erro, setErro] = useState("");
  const [quantidadeLocal, setQuantidadeLocal] = useState(quantidade);
  // O inventário chega depois (ex.: giro aberto direto da compra): acompanha o valor novo
  // enquanto não há giro em curso.
  const [quantidadeRecebida, setQuantidadeRecebida] = useState(quantidade);
  if (quantidade !== quantidadeRecebida && (fase === "pronto" || fase === "resultado")) {
    setQuantidadeRecebida(quantidade);
    setQuantidadeLocal(quantidade);
  }

  const aguardando = fase === "enviando" || fase === "animando";
  const chave = useRef<string | null>(null);
  const trava = useRef(false);
  const jaGirouRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fecharRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const reelRef = useRef<HTMLUListElement>(null);
  const total = opcoes.reduce((soma, opcao) => soma + opcao.peso, 0);

  const fecharComReload = () => {
    onFechar();
    if (jaGirouRef.current) window.location.reload();
  };

  // Marca fundo inerte e anima a abertura do pergaminho
  useEffect(() => {
    const liberar = registrarSheetAberta();
    const raf = requestAnimationFrame(() => setAbertoVisual(true));
    return () => {
      cancelAnimationFrame(raf);
      liberar();
    };
  }, [registrarSheetAberta]);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Som do giro: um spin_tique por célula que cruza a mira, lido da posição REAL da fita
  // (laço do servidor + freada) no mesmo requestAnimationFrame; o vento acompanha a velocidade
  // e morre no último segundo da freada.
  const girandoSom = fase === "enviando" || fase === "animando";
  useEffect(() => {
    if (!girandoSom) return;
    const reel = reelRef.current;
    // Reduzir animações: sem tiques nem vento, só o som do resultado.
    if (!reel || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Aparelho fraco: em vez de sincronizar célula por célula, o giro pronto (spin_girar) na freada.
    const nav = navigator as Navigator & { deviceMemory?: number };
    if ((nav.hardwareConcurrency ?? 8) <= 2 || (nav.deviceMemory ?? 8) <= 2) {
      if (fase === "animando") Sons.tocar("spin_girar", { variar: false });
      return;
    }
    Sons.preparar(["spin_tique", "spin_resultado", "spin_resultado_raro"]);
    Sons.loop("spin_vento_loop", { fadeIn: 0.2, volume: 0.6 });
    let raf = 0;
    let celulaAnterior: number | null = null;
    let yAnterior = 0;
    let tAnterior = performance.now();
    let velocidade = 0;
    const lerY = () => {
      const m = getComputedStyle(reel).transform;
      if (!m || m === "none") return 0;
      try {
        return -new DOMMatrixReadOnly(m).m42;
      } catch {
        return 0;
      }
    };
    const quadro = (agora: number) => {
      const y = lerY();
      const dt = Math.max(1, agora - tAnterior);
      const v = Math.abs(y - yAnterior) / dt; // px/ms
      velocidade += (v - velocidade) * 0.25;
      const celula = Math.floor((y + ALTURA_CELULA / 2) / ALTURA_CELULA);
      if (celulaAnterior !== null && celula > celulaAnterior) {
        // rápido: até +2 semitons; voltando a 0 na freada
        const tom = Math.min(2, velocidade * 1.6);
        Sons.tocar("spin_tique", { variar: false, tom });
      }
      celulaAnterior = celula;
      yAnterior = y;
      tAnterior = agora;
      Sons.volumeLoop("spin_vento_loop", Math.min(1, 0.15 + velocidade * 0.6), 0.1);
      raf = requestAnimationFrame(quadro);
    };
    raf = requestAnimationFrame(quadro);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a fase só decide o spin_girar do aparelho fraco
  }, [girandoSom, fase === "animando"]);

  // Fechou o giro no meio (ou desmontou): nada de vento sobrando.
  useEffect(() => () => Sons.pararLoop("spin_vento_loop", 0.3), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !trava.current) {
        e.preventDefault();
        onFechar();
        if (jaGirouRef.current) window.location.reload();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focaveis = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            "button:not([disabled]), summary, a[href], [tabindex]:not([tabindex='-1'])",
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

  async function girar() {
    if (trava.current || quantidadeLocal <= 0) return;
    trava.current = true;
    setErro("");
    setPremio(null);
    setTransicaoAtiva(false);
    setOffsetY(0);
    // A roleta começa a girar já no clique (laço contínuo) enquanto o servidor sorteia.
    setFitaAnimacao([...opcoes, ...opcoes]);
    setFase("enviando");

    try {
      let resultado: OpcaoGiro | undefined;

      const chavePendente = `sw3-giro-pendente-${idGiro}`;
      const guardarChave = (valor: string | null) => {
        chave.current = valor;
        try {
          if (valor) sessionStorage.setItem(chavePendente, valor);
          else sessionStorage.removeItem(chavePendente);
        } catch {
          // A referência em memória ainda protege as novas tentativas.
        }
      };
      let chaveAtual = chave.current;
      if (!chaveAtual) {
        let anterior: string | null = null;
        try {
          anterior = sessionStorage.getItem(chavePendente);
        } catch {
          // Armazenamento da sessão pode estar bloqueado.
        }
        chaveAtual = anterior || criarChaveIdempotencia();
        guardarChave(chaveAtual);
      }
      let resposta = fonte
        ? await fonte.girar(chaveAtual)
        : await girarAction(tipo ?? "kekkei", chaveAtual);
      if ("chaveRecusada" in resposta && resposta.chaveRecusada) {
        // Só troca a chave quando a tentativa anterior foi recusada sem consumir o item.
        const novaChave = criarChaveIdempotencia();
        guardarChave(novaChave);
        resposta = await girarAction(tipo ?? "kekkei", novaChave);
        if ("chaveRecusada" in resposta && resposta.chaveRecusada) guardarChave(null);
      }
      resultado = opcoes.find((opcao) => opcao.id === resposta.codigo);
      if (!resultado) {
        Sons.pararLoop("spin_vento_loop", 0.3);
        Sons.tocar("ui_erro");
        setErro(resposta.erro ?? "O resultado ainda não está disponível nesta versão da loja.");
        setFitaAnimacao(opcoes.slice(0, 3));
        setFase("pronto");
        trava.current = false;
        return;
      }
      guardarChave(null);

      setQuantidadeLocal((anterior) => Math.max(0, anterior - 1));
      setPremio(resultado);

      // Monta fita com item sorteado centralizado na mira (linha 2 da janela de 3 linhas)
      const idxResultado = opcoes.indexOf(resultado);
      const novaFita = Array.from({ length: PASSOS + 2 }, (_, indice) => {
        if (indice === PASSOS) return resultado;
        return opcoes[(indice * 7 + Math.max(0, idxResultado) + 3) % opcoes.length];
      });
      setFitaAnimacao(novaFita);

      const revelar = () => {
        jaGirouRef.current = true;
        Sons.pararLoop("spin_vento_loop", 0.4);
        // Clã raro (épico/lendário na configuração da staff) ganha o rufar com gongo.
        const raro = resultado.raridade === "epico" || resultado.raridade === "lendario";
        Sons.tocar(raro ? "spin_resultado_raro" : "spin_resultado", { variar: false });
        setFase("resultado");
        trava.current = false;
        onResultado?.(resultado);
        const rarTxt = resultado.raridade ? ` (${RARIDADE_LABEL[resultado.raridade]})` : "";
        mostrarToast(`${titulo}: ${resultado.nome}${rarTxt}`);
        router.refresh();
        requestAnimationFrame(() => fecharRef.current?.focus());
      };

      const reduzido =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduzido) {
        setDuracaoGiro(0);
        setTransicaoAtiva(false);
        setOffsetY((PASSOS - 1) * ALTURA_CELULA);
        revelar();
        return;
      }
      setDuracaoGiro(DURACAO_ANIMACAO);
      setFase("animando");
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTransicaoAtiva(true);
          setOffsetY((PASSOS - 1) * ALTURA_CELULA);
        });
      });
      timer.current = setTimeout(revelar, DURACAO_ANIMACAO);
      // O vento morre junto com a desaceleração: começa a sumir no último segundo.
      setTimeout(() => Sons.pararLoop("spin_vento_loop", 1), DURACAO_ANIMACAO - 1000);
    } catch {
      Sons.pararLoop("spin_vento_loop", 0.3);
      Sons.tocar("ui_erro");
      setErro("A conexão caiu. Tente novamente para confirmar o mesmo giro.");
      setFitaAnimacao(opcoes.slice(0, 3));
      setFase("pronto");
      trava.current = false;
    }
  }

  const raridadeVencedora = premio?.raridade ?? "epico";

  // Vai direto para o <body>: ao abrir, registrarSheetAberta() põe `inert` no #sw-app-shell,
  // e um modal renderizado dentro dele ficaria sem cliques (o "Girar!" não respondia).
  if (typeof document === "undefined") return null;

  return createPortal(
    <div className={`kg-ov${abertoVisual ? " on" : ""}`}>
      <div
        className="kg-back"
        aria-hidden="true"
        onClick={() => {
          if (!trava.current) fecharComReload();
        }}
      />
      <div
        ref={dialogRef}
        className={`kg-scroll${fase === "resultado" ? " revelou" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kgTitle"
        style={{ "--rc": `var(--${raridadeVencedora})` } as CSSProperties}
      >
        <div className="kg-rod" aria-hidden="true">
          <span className="cap" />
          <span className="body" />
          <span className="cap" />
        </div>

        <div className="kg-paper">
          <p className="kg-kicker">{kicker}</p>
          <h2 id="kgTitle">
            <NarutoText>{titulo}</NarutoText>
          </h2>
          <p className="kg-giros">
            {quantidadeLocal > 0 && fonte?.rotuloQuantidade
              ? fonte.rotuloQuantidade(quantidadeLocal)
              : quantidadeLocal > 0
              ? `${formatarRyo(quantidadeLocal)} ${quantidadeLocal === 1 ? "giro guardado" : "giros guardados"}`
              : "Nenhum giro guardado"}
          </p>

          <div className="kg-janela" aria-hidden="true">
            <ul
              ref={reelRef}
              className={`kg-reel${fase === "enviando" ? " girando" : ""}${transicaoAtiva ? " anima" : ""}`}
              style={
                {
                  transform: `translate3d(0, -${offsetY}px, 0)`,
                  "--kg-dur": `${duracaoGiro}ms`,
                  "--kg-loop": opcoes.length,
                } as CSSProperties
              }
            >
              {fitaAnimacao.map((opcao, indice) => (
                <li
                  key={`${indice}-${opcao.id}`}
                  className="kg-cel"
                  style={
                    {
                      "--rc": `var(--${opcao.raridade ?? "raro"})`,
                    } as CSSProperties
                  }
                >
                  {!opcao.cor ? (
                    <ThumbItem src={opcao.imagem} alt="" size={56} />
                  ) : (
                    <EmblemaCla nome={opcao.nome} cor={opcao.cor} icone={opcao.imagem || opcao.emblema || ""} tamanho={56} carregarJa />
                  )}
                  <span>
                    <b>{opcao.nome}</b>
                    {opcao.raridade ? (
                      <small>{RARIDADE_LABEL[opcao.raridade]}</small>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            <span className="kg-mira" />
          </div>

          <div className="kg-resultado" aria-live="polite">
            {fase === "resultado" && premio ? (
              <>
                {premio.cor ? (
                  <EmblemaCla nome={premio.nome} cor={premio.cor} icone={premio.imagem || premio.emblema || ""} tamanho={96} />
                ) : premio.imagem ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="kg-res-img"
                    src={premio.imagem}
                    alt={premio.nome}
                    width={96}
                    height={96}
                  />
                ) : null}
                {premio.raridade ? (
                  <span
                    className="kg-rar"
                    style={{ "--rc": `var(--${premio.raridade})` } as CSSProperties}
                  >
                    {RARIDADE_LABEL[premio.raridade]}
                  </span>
                ) : (
                  <span
                    className="kg-rar"
                    style={{ "--rc": "var(--raro)" } as CSSProperties}
                  >
                    Clã
                  </span>
                )}
                <b>
                  <NarutoText>{premio.nome}</NarutoText>
                </b>
                <small>
                  A staff recebeu uma nota para registrar na sua ficha.
                </small>
              </>
            ) : fase === "enviando" ? (
              <small>Confirmando giro no servidor…</small>
            ) : fase === "animando" ? (
              <small>Desenrolando o destino…</small>
            ) : null}
          </div>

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
              disabled={aguardando}
              onClick={fecharComReload}
            >
              <NarutoText>Fechar</NarutoText>
            </button>
            <button
              type="button"
              className="btn"
              disabled={aguardando || quantidadeLocal <= 0}
              data-som-hover="ui_hover"
              onClick={() => void girar()}
            >
              <NarutoText>
                {quantidadeLocal > 0 ? "Girar!" : "Sem giros"}
              </NarutoText>
            </button>
          </div>

          <details className="kg-chances">
            <summary>Chances do giro</summary>
            <ul>
              {opcoes.map((opcao) => (
                <li
                  key={opcao.id}
                  style={
                    {
                      "--rc": `var(--${opcao.raridade ?? "raro"})`,
                    } as CSSProperties
                  }
                >
                  <span>{opcao.nome}</span>
                  <b>
                    {(opcao.peso / total).toLocaleString("pt-BR", {
                      style: "percent",
                      maximumFractionDigits: 2,
                    })}
                  </b>
                </li>
              ))}
            </ul>
          </details>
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
