"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { girarClaAction } from "@/app/spin/actions";
import { useApp } from "@/context/AppContext";
import { NarutoText } from "@/components/NarutoText";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import { ORIGEM_LABEL, spinsDisponiveis, type ClaSpin, type EstadoSpin, type OrigemSpin } from "@/lib/spin-clas";
import { EmblemaCla } from "./EmblemaCla";
import "./spin-clas.css";

/** Posição da célula vencedora na fita (as de depois só enchem a janela). */
const INDICE_VENCEDOR = 56;
const TAMANHO_FITA = INDICE_VENCEDOR + 8;
const DURACAO = 6200;
const DURACAO_REDUZIDA = 900;
const CHAVE_PENDENTE = "sw3-spin-cla-pendente";

type Fase = "pronto" | "enviando" | "girando" | "revelado";
type Celula = Pick<ClaSpin, "id" | "nome" | "cor" | "icone">;

function embaralhar<T>(lista: T[]): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function reduzirMovimento() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function SpinClas({ clas, estadoInicial }: { clas: ClaSpin[]; estadoInicial: EstadoSpin }) {
  const { mostrarToast } = useApp();
  const router = useRouter();
  const [estado, setEstado] = useState(estadoInicial);
  const [fase, setFase] = useState<Fase>("pronto");
  const [fita, setFita] = useState<Celula[]>(() => clas.slice(0, 12));
  const [deslocamento, setDeslocamento] = useState(0);
  const [comTransicao, setComTransicao] = useState(false);
  const [duracao, setDuracao] = useState(DURACAO);
  const [premio, setPremio] = useState<(Celula & { origem: OrigemSpin }) | null>(null);
  const [erro, setErro] = useState("");

  const janelaRef = useRef<HTMLDivElement>(null);
  const trilhoRef = useRef<HTMLUListElement>(null);
  const trava = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const revelacaoRef = useRef<HTMLDivElement>(null);

  // Embaralha só uma vez, no navegador (evita diferença na hidratação). Não depende de `clas`:
  // o router.refresh() depois do spin entrega um array novo e não pode trocar a fita parada.
  const embaralhou = useRef(false);
  useEffect(() => {
    if (embaralhou.current) return;
    embaralhou.current = true;
    setFita(embaralhar(clas).slice(0, 14));
    // Parada, a faixa fica com células dos dois lados do marcador.
    requestAnimationFrame(() => {
      const alvo = trilhoRef.current?.children[5] as HTMLElement | undefined;
      const primeiro = trilhoRef.current?.children[0] as HTMLElement | undefined;
      if (alvo && primeiro) setDeslocamento(alvo.offsetLeft - primeiro.offsetLeft);
    });
  }, [clas]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const disponiveis = spinsDisponiveis(estado);
  const totalPeso = useMemo(() => clas.reduce((s, c) => s + c.peso, 0), [clas]);
  const ocupado = fase === "enviando" || fase === "girando";

  const proximaOrigem: OrigemSpin | null = estado.gratis ? "gratis" : estado.extras > 0 ? "extra" : estado.tubos > 0 ? "tubo" : null;

  const descontar = (origem: OrigemSpin, e: EstadoSpin): EstadoSpin =>
    origem === "gratis" ? { ...e, gratis: false } : origem === "extra" ? { ...e, extras: Math.max(0, e.extras - 1) } : { ...e, tubos: Math.max(0, e.tubos - 1) };

  const girar = useCallback(async () => {
    if (trava.current || clas.length === 0) return;
    trava.current = true;
    setErro("");
    setPremio(null);
    setComTransicao(false);
    setDeslocamento(0);
    // Enquanto o servidor sorteia, a fita roda em laço (CSS).
    setFita([...clas, ...clas]);
    setFase("enviando");

    let chave: string;
    try {
      chave = sessionStorage.getItem(CHAVE_PENDENTE) || criarChaveIdempotencia();
      sessionStorage.setItem(CHAVE_PENDENTE, chave);
    } catch {
      chave = criarChaveIdempotencia();
    }

    let resposta: Awaited<ReturnType<typeof girarClaAction>>;
    try {
      resposta = await girarClaAction(chave);
    } catch {
      resposta = { ok: false, mensagem: "A conexão caiu. Tente de novo: o mesmo spin será confirmado, sem gastar outro." };
    }
    if (!resposta.ok) {
      setErro(resposta.mensagem);
      setFita(embaralhar(clas).slice(0, 14));
      setComTransicao(false);
      setFase("pronto");
      trava.current = false;
      return;
    }
    try {
      sessionStorage.removeItem(CHAVE_PENDENTE);
    } catch {
      /* armazenamento bloqueado */
    }

    const vencedor = { ...resposta.cla, origem: resposta.origem };
    const novaFita: Celula[] = Array.from({ length: TAMANHO_FITA }, (_, i) =>
      i === INDICE_VENCEDOR ? resposta.cla : clas[Math.floor(Math.random() * clas.length)],
    );
    setFita(novaFita);
    setPremio(vencedor);

    const reduzido = reduzirMovimento();
    const dur = reduzido ? DURACAO_REDUZIDA : DURACAO;
    setDuracao(dur);
    setFase("girando");

    // Mede depois de a fita nova estar no DOM.
    requestAnimationFrame(() => {
      const trilho = trilhoRef.current;
      const janela = janelaRef.current;
      const alvo = trilho?.children[INDICE_VENCEDOR] as HTMLElement | undefined;
      if (!trilho || !janela || !alvo) return;
      const centroAlvo = alvo.offsetLeft + alvo.offsetWidth / 2;
      // Para em um ponto aleatório dentro da célula (o resultado já está decidido).
      const folga = reduzido ? 0 : (Math.random() - 0.5) * alvo.offsetWidth * 0.6;
      const destino = centroAlvo - janela.clientWidth / 2 + folga;
      requestAnimationFrame(() => {
        setComTransicao(true);
        setDeslocamento(destino);
      });
    });

    timer.current = setTimeout(() => {
      setFase("revelado");
      setEstado((e) => ({ ...descontar(resposta.origem, e), cla: resposta.cla }));
      trava.current = false;
      mostrarToast(`Clã sorteado: ${resposta.cla.nome}`);
      router.refresh();
      requestAnimationFrame(() => revelacaoRef.current?.focus());
    }, dur + 150);
  }, [clas, mostrarToast, router]);

  return (
    <section className="spn">
      <div className="ph">
        <h1>
          <NarutoText>Spin de Clãs</NarutoText>
        </h1>
        <p>Abra o Tubo de Células: a faixa gira e para no clã do seu ninja.</p>
      </div>

      <div className="panel spn-painel">
        <div className="spn-saldo" aria-live="polite">
          <span className={`spn-chip${estado.gratis ? " on" : ""}`}>
            <b>{estado.gratis ? 1 : 0}</b> grátis
          </span>
          <span className={`spn-chip${estado.extras ? " on" : ""}`}>
            <b>{estado.extras}</b> {estado.extras === 1 ? "spin extra" : "spins extras"}
          </span>
          <span className={`spn-chip${estado.tubos ? " on" : ""}`}>
            <b>{estado.tubos}</b> {estado.tubos === 1 ? "Tubo Células" : "Tubos Células"}
          </span>
          {estado.cla ? (
            <span className="spn-atual" style={{ "--cc": estado.cla.cor } as CSSProperties}>
              Clã atual: <b>{estado.cla.nome}</b>
            </span>
          ) : null}
        </div>

        <div
          ref={janelaRef}
          className={`spn-janela${fase === "revelado" ? " fim" : ""}`}
          aria-hidden="true"
          style={premio ? ({ "--cc": premio.cor } as CSSProperties) : undefined}
        >
          <ul
            ref={trilhoRef}
            className={`spn-trilho${fase === "enviando" ? " laco" : ""}${comTransicao ? " anima" : ""}`}
            style={
              {
                transform: `translate3d(${-deslocamento}px, 0, 0)`,
                "--spn-dur": `${duracao}ms`,
                "--spn-n": clas.length,
              } as CSSProperties
            }
          >
            {fita.map((c, i) => (
              <li
                key={`${i}-${c.id}`}
                className={`spn-cel${fase === "revelado" && i === INDICE_VENCEDOR ? " venceu" : ""}`}
                style={{ "--cc": c.cor } as CSSProperties}
              >
                <EmblemaCla nome={c.nome} cor={c.cor} icone={c.icone} tamanho={52} carregarJa />
                <span className="spn-nome">{c.nome}</span>
              </li>
            ))}
          </ul>
          <span className="spn-marca" />
        </div>

        <p className="spn-status" aria-live="polite">
          {fase === "enviando"
            ? "Confirmando o spin no servidor…"
            : fase === "girando"
              ? "As células estão girando…"
              : disponiveis > 0
                ? `Próximo spin: ${ORIGEM_LABEL[proximaOrigem ?? "gratis"]}`
                : "Você não tem spins agora."}
        </p>

        {erro ? (
          <p className="field-err" role="alert">
            {erro}
          </p>
        ) : null}

        <div className="spn-acoes">
          <button type="button" className="btn spn-girar" disabled={ocupado || disponiveis <= 0 || clas.length === 0} onClick={() => void girar()}>
            <NarutoText>{ocupado ? "Girando…" : disponiveis > 0 ? "Girar!" : "Sem spins"}</NarutoText>
          </button>
          {disponiveis <= 0 && !ocupado ? (
            <Link className="btn sec" href="/loja">
              <NarutoText>Comprar Tubo Células</NarutoText>
            </Link>
          ) : null}
        </div>

        {fase === "revelado" && premio ? (
          <div
            ref={revelacaoRef}
            tabIndex={-1}
            className="spn-revela"
            style={{ "--cc": premio.cor } as CSSProperties}
            role="status"
          >
            <span className="spn-raios" aria-hidden="true" />
            <EmblemaCla nome={premio.nome} cor={premio.cor} icone={premio.icone} tamanho={104} />
            <small>一族 · Seu clã</small>
            <b className="spn-revela-nome">
              <NarutoText>{premio.nome}</NarutoText>
            </b>
            <p>Já está na sua ficha. A staff recebeu uma nota para dar o cargo no Discord.</p>
            <div className="spn-acoes">
              <Link className="btn" href="/perfil">
                <NarutoText>Ver meu ninja</NarutoText>
              </Link>
              <button type="button" className="btn sec" onClick={() => setFase("pronto")}>
                <NarutoText>Fechar</NarutoText>
              </button>
            </div>
          </div>
        ) : null}

        <details className="spn-chances">
          <summary>Clãs e chances ({clas.length})</summary>
          <ul>
            {clas.map((c) => (
              <li key={c.id} style={{ "--cc": c.cor } as CSSProperties}>
                <EmblemaCla nome={c.nome} cor={c.cor} icone={c.icone} tamanho={28} />
                <span>{c.nome}</span>
                <b>
                  {totalPeso > 0
                    ? (c.peso / totalPeso).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 2 })
                    : "—"}
                </b>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </section>
  );
}
