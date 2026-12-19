"use client";

import { Sons } from "@/lib/sons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { Countdown } from "@/components/Countdown";
import { NarutoText } from "@/components/NarutoText";
import { useApp } from "@/context/AppContext";
import { salvarCupomStaff } from "@/app/admin/moderacao/cupons/actions";
import { resgatarCodigoAction } from "@/app/lootbox/actions";
import { LIMITES } from "@/lib/limites";
import { textoExtra } from "@/lib/recompensas";
import "@/components/lootbox/cupons-codigos.css";

import type { EventoAgenda, RecompensaExtra } from "@/types";

const USOS_PESSOA_ILIMITADO = 999_999;
const USOS_PESSOA_ATALHOS: Array<{ valor: number; rotulo: string }> = [
  { valor: 1, rotulo: "1×" },
  { valor: 2, rotulo: "2×" },
  { valor: 3, rotulo: "3×" },
  { valor: 5, rotulo: "5×" },
  { valor: 10, rotulo: "10×" },
  { valor: USOS_PESSOA_ILIMITADO, rotulo: "Ilimitado" },
];

export interface BannerFestivalProps {
  /** Evento acontecendo agora (vem do Supabase). Sem evento, o painel mostra a agenda. */
  evento: EventoAgenda | null;
  hrefEvento?: string;
}

export function BannerFestival({ evento, hrefEvento = "/eventos" }: BannerFestivalProps) {
  const router = useRouter();
  const { aplicarCupom, cupomAtivo, descontoCupom, isAdminPainel, mostrarToast } = useApp();
  const [cuponsAberto, setCuponsAberto] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [resgate, setResgate] = useState<{
    codigo: string;
    entregues: RecompensaExtra[];
    pendentes: number;
    descontoAplicado?: number;
  } | null>(null);
  const [aplicando, iniciarAplicacao] = useTransition();

  // Criação rápida de cupom no Modo Staff (com escolha de usos por pessoa)
  const [novoCodigo, setNovoCodigo] = useState("");
  const [novoDesconto, setNovoDesconto] = useState("10");
  const [novoUsosPessoa, setNovoUsosPessoa] = useState("1");
  const [novoUsosMax, setNovoUsosMax] = useState("");
  const [erroNovo, setErroNovo] = useState("");
  const [criandoCupom, setCriandoCupom] = useState(false);

  function enviarCupom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (aplicando) return;
    const cod = codigo.trim().toUpperCase();
    if (!cod) {
      setErro("Digite o código.");
      return;
    }
    setErro("");
    setResgate(null);
    iniciarAplicacao(async () => {
      try {
        const r = await resgatarCodigoAction(cod);
        if (r.ok) {
          let descontoAplicado: number | undefined;
          if (r.descontoPct && r.descontoPct > 0) {
            const d = await aplicarCupom(cod);
            if (d.ok) descontoAplicado = r.descontoPct;
          }
          Sons.tocar("loja_cupom_resgatar");
          setCodigo("");
          setResgate({
            codigo: r.codigo,
            entregues: r.entregues,
            pendentes: r.pendentes,
            descontoAplicado,
          });
          mostrarToast(`Código ${r.codigo} resgatado!`);
          router.refresh();
          return;
        }

        // Cupom só de desconto (ou híbrido cujo prêmio já foi resgatado): aplica o desconto na loja.
        if (r.erro === "so_desconto" || r.erro === "ja_usado") {
          const resultado = await aplicarCupom(cod);
          if (resultado.ok) {
            Sons.tocar("loja_cupom_resgatar");
            setCuponsAberto(false);
            window.location.reload();
            return;
          }
          Sons.tocar("loja_cupom_invalido");
          setErro(r.erro === "ja_usado" ? r.mensagem : (resultado.erro ?? "Não foi possível aplicar o cupom."));
          return;
        }

        Sons.tocar("loja_cupom_invalido");
        setErro(r.mensagem || "Não foi possível usar este código.");
      } catch {
        Sons.tocar("ui_erro");
        setErro("Não foi possível validar o código. Tente novamente.");
      }
    });
  }

  async function criarCupomRapido(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (criandoCupom) return;
    const cod = novoCodigo.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,24}$/.test(cod)) {
      setErroNovo("Use de 3 a 24 letras, números, _ ou - (sem espaços).");
      return;
    }
    const desc = parseInt(novoDesconto, 10);
    if (!Number.isInteger(desc) || desc < 1 || desc > 90) {
      setErroNovo("O desconto vai de 1% a 90%.");
      return;
    }
    const usosPorJogador = parseInt(novoUsosPessoa, 10);
    if (!Number.isInteger(usosPorJogador) || usosPorJogador < 1 || usosPorJogador > USOS_PESSOA_ILIMITADO) {
      setErroNovo("Informe quantos usos por pessoa (mínimo 1).");
      return;
    }
    const usosMax = novoUsosMax.trim() === "" ? null : parseInt(novoUsosMax, 10);
    if (usosMax !== null && (!Number.isInteger(usosMax) || usosMax < 1)) {
      setErroNovo("Limite total deve ser vazio (ilimitado) ou maior que zero.");
      return;
    }
    setErroNovo("");
    setCriandoCupom(true);
    try {
      const r = await salvarCupomStaff({
        codigo: cod,
        descontoPct: desc,
        inicioIso: null,
        fimIso: null,
        usosMax,
        usosPorJogador,
        ativo: true,
      });
      if (!r.ok) {
        setErroNovo(r.mensagem);
        return;
      }
      const rotuloUsos = usosPorJogador >= USOS_PESSOA_ILIMITADO ? "usos ilimitados" : `${usosPorJogador}× por pessoa`;
      mostrarToast(`Cupom ${cod} (${desc}% · ${rotuloUsos}) criado!`);
      setNovoCodigo("");
      setNovoDesconto("10");
      setNovoUsosPessoa("1");
      setNovoUsosMax("");
    } catch {
      setErroNovo("Falha de conexão. Confira a internet e tente de novo.");
    } finally {
      setCriandoCupom(false);
    }
  }

  const fimMs = evento?.fimIso ? new Date(evento.fimIso).getTime() : NaN;
  const titulo = evento?.nome ?? "Agenda de eventos";
  const descricao =
    evento?.descricao ||
    (evento
      ? "Evento da staff acontecendo agora."
      : "Nenhum evento acontecendo agora. Quando a staff abrir um, ele aparece aqui.");
  return (
    <>
      <div className="hero-wrap">
        <figure className="hero-art">
          <picture>
            <source
              type="image/webp"
              srcSet="/arte/sw3-ninja-trinity-480.webp 480w, /arte/sw3-ninja-trinity-800.webp 800w, /arte/sw3-ninja-trinity-1600.webp 1600w, /arte/sw3-ninja-trinity-2400.webp 2400w"
              sizes="(max-width: 520px) 100vw, (max-width: 760px) 100vw, 1180px"
            />
            <img
              src="/arte/sw3-ninja-trinity-800.jpg"
              srcSet="/arte/sw3-ninja-trinity-480.jpg 480w, /arte/sw3-ninja-trinity-800.jpg 800w, /arte/sw3-ninja-trinity-1600.jpg 1600w, /arte/sw3-ninja-trinity-2400.jpg 2400w"
              sizes="(max-width: 520px) 100vw, (max-width: 760px) 100vw, 1180px"
              alt="Arte do Shinobi World 3: Ninja Trinity"
              width={1600}
              height={887}
              fetchPriority="high"
              decoding="async"
            />
          </picture>
        </figure>

        <div className="hero-paineis">
          <Link className="ev-panel" href={hrefEvento}>
            {evento ? (
              <div className="ev-panel-top">
                <span className="burst">
                  <NarutoText>Evento!</NarutoText>
                </span>
              </div>
            ) : null}
            <h2>
              <NarutoText>{titulo}</NarutoText>
            </h2>
            <p>{descricao}</p>
            <div className="when">
              {evento && Number.isFinite(fimMs) ? (
                <span className="clock">
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  <span>
                    <small>Termina em</small>
                    <b>
                      <Countdown alvoMs={fimMs} />
                    </b>
                  </span>
                </span>
              ) : null}
              <span className="evlink">
                <NarutoText>{evento ? "Ver evento" : "Ver agenda"}</NarutoText>
              </span>
            </div>
          </Link>
          <button
            type="button"
            className="ev-panel hero-cupons"
            aria-haspopup="dialog"
            onClick={() => {
              setCodigo(cupomAtivo);
              setErro("");
              setErroNovo("");
              setResgate(null);
              setCuponsAberto(true);
            }}
          >
            <span className="hero-cupons-titulo"><NarutoText>Cupons e códigos</NarutoText></span>
            <span>{cupomAtivo ? `${descontoCupom}% de desconto aplicado` : "Use um cupom de desconto ou resgate um código."}</span>
            <span className="evlink"><NarutoText>{cupomAtivo ? "Trocar cupom" : "Usar código"}</NarutoText></span>
          </button>
        </div>
      </div>

      <div className="clouds" aria-hidden="true" />
      <BottomSheet
        aberto={cuponsAberto}
        tituloId="h-cupons-loja"
        onFechar={() => {
          if (!aplicando && !criandoCupom) setCuponsAberto(false);
        }}
      >
        <form className="cupom-loja-form" onSubmit={enviarCupom}>
          <h2 id="h-cupons-loja"><NarutoText>Cupons e códigos</NarutoText></h2>
          <p className="cc-dica">Digite um cupom de desconto ou um código de prêmios e lootbox.</p>
          {cupomAtivo ? <p>Cupom ativo: <strong>{cupomAtivo}</strong> ({descontoCupom}% de desconto)</p> : null}
          <label htmlFor="codigo-cupom-loja">Código</label>
          <input
            id="codigo-cupom-loja"
            value={codigo}
            onChange={(event) => {
              setCodigo(event.target.value.toUpperCase().replace(/\s/g, ""));
              setErro("");
              setResgate(null);
            }}
            placeholder="EX.: SHINOBI2026"
            minLength={LIMITES.CUPOM_CODIGO.min}
            maxLength={LIMITES.CUPOM_CODIGO.max}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(erro)}
            aria-describedby={erro ? "erro-cupom-loja" : undefined}
            disabled={aplicando}
            required
            data-focus
          />
          {erro ? <p className="field-err" id="erro-cupom-loja" role="alert">{erro}</p> : null}
          {resgate ? (
            <div className="cc-ok" role="status" style={{ marginTop: 10 }}>
              <b>Código {resgate.codigo} resgatado!</b>
              {resgate.entregues.length ? (
                <ul>
                  {resgate.entregues.map((x, i) => (
                    <li key={i} style={{ animationDelay: `${120 + i * 90}ms` }}>
                      + {textoExtra(x)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {resgate.descontoAplicado ? (
                <p className="cc-nota">Desconto de {resgate.descontoAplicado}% também aplicado na loja.</p>
              ) : null}
              {resgate.pendentes ? (
                <p className="cc-nota">Parte do prêmio não pôde ser entregue agora; a staff foi avisada e entrega depois.</p>
              ) : null}
              {resgate.entregues.some((x) => x.tipo === "lootbox") ? (
                <Link href="/perfil" className="btn sec sm" onClick={() => setCuponsAberto(false)}>
                  Ver lootbox no inventário
                </Link>
              ) : null}
            </div>
          ) : null}
          <div className="acts">
            <button type="button" className="btn sec" disabled={aplicando} onClick={() => setCuponsAberto(false)}>Fechar</button>
            <button type="submit" className="btn" disabled={aplicando}>{aplicando ? "Validando…" : "Usar código"}</button>
          </div>
        </form>

        {isAdminPainel ? (
          <details className="ficha-editor-manual" style={{ marginTop: 16 }}>
            <summary>Criar cupom rápido (Modo Staff)</summary>
            <form className="tform" onSubmit={(e) => void criarCupomRapido(e)} style={{ marginTop: 10 }}>
              <div className="row2">
                <label>
                  Código
                  <input
                    required
                    maxLength={24}
                    placeholder="Ex.: FESTIVAL20"
                    value={novoCodigo}
                    onChange={(e) => setNovoCodigo(e.target.value.toUpperCase())}
                  />
                </label>
                <label>
                  Desconto (%)
                  <input
                    type="number"
                    required
                    min={1}
                    max={90}
                    value={novoDesconto}
                    onChange={(e) => setNovoDesconto(e.target.value)}
                  />
                </label>
              </div>
              <div className="row2">
                <label>
                  Usos por pessoa
                  <input
                    type="number"
                    required
                    min={1}
                    max={USOS_PESSOA_ILIMITADO}
                    value={novoUsosPessoa}
                    onChange={(e) => setNovoUsosPessoa(e.target.value)}
                  />
                </label>
                <label>
                  Limite total (vazio = ∞)
                  <input
                    type="number"
                    min={1}
                    max={999_999}
                    placeholder="Ilimitado"
                    value={novoUsosMax}
                    onChange={(e) => setNovoUsosMax(e.target.value)}
                  />
                </label>
              </div>
              <div className="presets">
                {USOS_PESSOA_ATALHOS.map((op) => (
                  <button
                    key={op.valor}
                    type="button"
                    className="btn sec sm"
                    aria-pressed={Number(novoUsosPessoa) === op.valor}
                    onClick={() => setNovoUsosPessoa(String(op.valor))}
                  >
                    {op.rotulo} / pessoa
                  </button>
                ))}
              </div>
              {erroNovo ? <p className="field-err" role="alert">{erroNovo}</p> : null}
              <div className="acts">
                <button type="submit" className="btn sm" disabled={criandoCupom}>
                  {criandoCupom ? "Criando..." : "Criar cupom"}
                </button>
                <Link href="/admin/moderacao/cupons" className="btn sec sm" onClick={() => setCuponsAberto(false)}>
                  Gerenciar todos os cupons
                </Link>
              </div>
            </form>
          </details>
        ) : null}
      </BottomSheet>
    </>
  );
}
