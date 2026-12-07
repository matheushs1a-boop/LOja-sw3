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

const PASSOS = 38;
const ALTURA_CELULA = 76;
const DURACAO_ANIMACAO = 4200;

const KICKER_TIPO: Record<TipoGiro, string> = {
  kekkei: "血継限界 · Linhagem",
  cla: "一族 · Clã Ninja",
  fanmade: "秘伝 · Clã Exclusivo",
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
      if (!chave.current) {
        try {
          chave.current = sessionStorage.getItem(chavePendente) || criarChaveIdempotencia();
          sessionStorage.setItem(chavePendente, chave.current);
        } catch {
          chave.current ??= criarChaveIdempotencia();
        }
      }
      const resposta = fonte
        ? await fonte.girar(chave.current)
        : await girarAction(tipo ?? "kekkei", chave.current);
      resultado = opcoes.find((opcao) => opcao.id === resposta.codigo);
      if (!resultado) {
        setErro(resposta.erro ?? "O resultado ainda não está disponível nesta versão da loja.");
        setFitaAnimacao(opcoes.slice(0, 3));
        setFase("pronto");
        trava.current = false;
        return;
      }
      chave.current = null;
      try {
        sessionStorage.removeItem(chavePendente);
      } catch {
        // Armazenamento da sessão pode estar bloqueado.
      }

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
    } catch {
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
                  {opcao.imagem || !opcao.cor ? (
                    <ThumbItem src={opcao.imagem} alt="" size={56} />
                  ) : (
                    <EmblemaCla nome={opcao.nome} cor={opcao.cor} icone={opcao.emblema ?? ""} tamanho={56} carregarJa />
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
                {premio.imagem ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="kg-res-img"
                    src={premio.imagem}
                    alt={premio.nome}
                    width={96}
                    height={96}
                  />
                ) : premio.cor ? (
                  <EmblemaCla nome={premio.nome} cor={premio.cor} icone={premio.emblema ?? ""} tamanho={96} />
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
