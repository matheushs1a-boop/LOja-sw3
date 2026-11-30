"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { girarAction } from "@/app/perfil/giros-actions";
import { formatarRyo, RARIDADE_LABEL } from "@/lib/format";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import { GIROS, type OpcaoGiro, type TipoGiro } from "@/lib/giros";
import { BottomSheet } from "./BottomSheet";
import { NarutoText } from "./NarutoText";
import { ThumbItem } from "./ThumbItem";

const PASSOS = 18;
const DURACAO = 1800;

export function ModalGiro({ tipo, quantidade, onFechar }: {
  tipo: TipoGiro;
  quantidade: number;
  onFechar: () => void;
}) {
  const { titulo, opcoes } = GIROS[tipo];
  const router = useRouter();
  const [fase, setFase] = useState<"pronto" | "enviando" | "animando" | "resultado">("pronto");
  const [premio, setPremio] = useState<OpcaoGiro | null>(null);
  const [erro, setErro] = useState("");
  const [quantidadeLocal, setQuantidadeLocal] = useState(quantidade);
  const aguardando = fase === "enviando" || fase === "animando";
  const chave = useRef<string | null>(null);
  const trava = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fechar = useRef<HTMLButtonElement>(null);
  const total = opcoes.reduce((soma, opcao) => soma + opcao.peso, 0);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function girar() {
    if (trava.current || quantidadeLocal <= 0) return;
    trava.current = true;
    setFase("enviando");
    setErro("");
    setPremio(null);
    try {
      const chavePendente = `sw3-giro-pendente-${tipo}`;
      if (!chave.current) {
        try {
          chave.current = sessionStorage.getItem(chavePendente) || criarChaveIdempotencia();
          sessionStorage.setItem(chavePendente, chave.current);
        } catch {
          chave.current ??= criarChaveIdempotencia();
        }
      }
      const resposta = await girarAction(tipo, chave.current);
      const resultado = opcoes.find((opcao) => opcao.id === resposta.codigo);
      if (!resultado) {
        setErro(resposta.erro ?? "O resultado ainda não está disponível nesta versão da loja.");
        setFase("pronto");
        trava.current = false;
        return;
      }
      chave.current = null;
      try {
        sessionStorage.removeItem(chavePendente);
      } catch {
        // A sessão pode bloquear armazenamento.
      }
      setQuantidadeLocal((anterior) => Math.max(0, anterior - 1));
      setPremio(resultado);

      const revelar = () => {
        setFase("resultado");
        trava.current = false;
        router.refresh();
        requestAnimationFrame(() => fechar.current?.focus());
      };

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        revelar();
      } else {
        setFase("animando");
        timer.current = setTimeout(revelar, DURACAO);
      }
    } catch {
      setErro("A conexão caiu. Tente novamente para confirmar o mesmo giro.");
      setFase("pronto");
      trava.current = false;
    }
  }

  const fita = fase === "animando" && premio
    ? Array.from({ length: PASSOS + 1 }, (_, indice) => indice === PASSOS
        ? premio
        : opcoes[(indice * 7 + opcoes.indexOf(premio)) % opcoes.length])
    : fase === "enviando"
      ? [...opcoes.slice(0, 5), opcoes[0]]
      : [premio ?? opcoes[0]];

  return (
    <BottomSheet aberto tituloId="giro-titulo" onFechar={() => { if (!trava.current) onFechar(); }} className="sw-giro">
      <div className="sw-giro-papel">
        <h2 id="giro-titulo"><NarutoText>{titulo}</NarutoText></h2>
        <p>{formatarRyo(quantidadeLocal)} {quantidadeLocal === 1 ? "giro disponível" : "giros disponíveis"}</p>
        <div className="sw-giro-janela" aria-hidden="true">
          <ul className="sw-giro-fita" data-fase={fase}>
            {fita.map((opcao, indice) => (
              <li key={`${indice}-${opcao.id}`}>
                <ThumbItem src={opcao.imagem} size={56} />
                <span>
                  <b>{opcao.nome}</b>
                  {opcao.raridade ? <small>{RARIDADE_LABEL[opcao.raridade]}</small> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="sw-giro-resultado" aria-live="polite">
          {fase === "resultado" && premio ? (
            <>
              <b>{premio.nome}</b>
              <p>A staff recebeu uma nota para registrar o resultado na sua ficha.</p>
            </>
          ) : fase === "enviando" ? "Confirmando giro no servidor…" : aguardando ? "Girando…" : null}
        </div>
        {erro ? <p role="alert">{erro}</p> : null}
        <div className="acts">
          <button ref={fechar} type="button" className="btn sec" data-focus disabled={aguardando} onClick={onFechar}>Fechar</button>
          <button type="button" className="btn" disabled={aguardando || quantidadeLocal <= 0} onClick={() => void girar()}>
            Girar
          </button>
        </div>
        <details className="sw-giro-chances">
          <summary>Resultados e chances</summary>
          <ul>{opcoes.map((opcao) => (
            <li key={opcao.id}>
              {opcao.nome}
              <span>{(opcao.peso / total).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 2 })}</span>
            </li>
          ))}</ul>
        </details>
      </div>
    </BottomSheet>
  );
}
