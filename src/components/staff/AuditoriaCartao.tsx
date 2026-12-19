"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Selo } from "@/components/staff/ui";
import {
  formatarDataHoraAuditoria, formatarValorCampoAuditoria, montarCartaoAuditoria, type ContextoResolucaoAuditoria,
} from "@/lib/auditoria";
import type { RegistroAuditoria } from "@/types";

interface Props {
  registro: RegistroAuditoria;
  contexto: ContextoResolucaoAuditoria;
  aberto: boolean;
  revertendo: boolean;
  aoAlternar: () => void;
  aoReverter: () => void;
  children?: ReactNode;
}

const BOTAO = { retroceder: "Retroceder", restaurar: "Restaurar", estornar: "Estornar" } as const;

export function AuditoriaCartao({ registro: r, contexto, aberto, revertendo, aoAlternar, aoReverter, children }: Props) {
  const c = montarCartaoAuditoria(r, contexto);
  const dt = formatarDataHoraAuditoria(r.criadoEmIso);
  const imagem = r.compra?.imagem;
  return (
    <article className={`stf-aud-cartao${r.reversao && !r.compra ? " desfeito" : ""}`}>
      <header className="stf-aud-cartao-topo">
        <span className="stf-aud-cartao-tit"><span aria-hidden="true">{c.icone}</span> {c.titulo}</span>
        <time className="num" dateTime={r.criadoEmIso} title={dt?.completa}>{dt?.dataHora ?? r.horario}</time>
      </header>

      <div className="stf-aud-cartao-corpo">
        {imagem ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="stf-aud-cartao-img" src={imagem} alt="" width={48} height={48} loading="lazy" decoding="async" />
        ) : null}
        <div className="stf-aud-cartao-texto">
          <p className="stf-aud-cartao-frase">{c.frase}</p>
          {c.linhas.map((l) => <p key={l}>{l}</p>)}
          {c.mudancas.length > 0 ? (
            <dl className="stf-aud-cartao-mud">
              {c.mudancas.map((m) => (
                <div key={m.chave}>
                  <dt>{m.rotulo}:</dt>
                  <dd><span className="antes">{m.antes}</span> <i aria-label="para">→</i> <strong>{m.depois}</strong></dd>
                </div>
              ))}
            </dl>
          ) : null}
          {c.maisMudancas > 0 ? <p className="stf-aud-cartao-mais">+{c.maisMudancas} {c.maisMudancas === 1 ? "campo" : "campos"}</p> : null}
          {c.semAnterior ? <p className="stf-aud-cartao-mais">Valor anterior não registrado</p> : null}
          {r.motivo ? <p><b>Motivo:</b> {r.motivo}</p> : null}
        </div>
      </div>

      <div className="stf-aud-cartao-quem">
        {r.staffAvatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.staffAvatar} alt="" width={24} height={24} loading="lazy" decoding="async" />
        ) : <span className="stf-aud-cartao-ini" aria-hidden="true">{r.staff.charAt(0).toUpperCase()}</span>}
        <b>{r.staff}</b>
        {r.staffCargo ? <span>{formatarValorCampoAuditoria("cargo", r.staffCargo)}</span> : null}
        {r.jogador && r.jogadorId ? (
          <Link href={`/admin/jogadores?j=${r.jogadorId}`} prefetch={false}>Ver {r.jogador}</Link>
        ) : null}
        {r.itemSlug ? <Link href={`/loja/${r.itemSlug}`} prefetch={false}>Ver item</Link> : null}
        {c.situacao ? <Selo tom={c.situacao.tom}>{c.situacao.rotulo}</Selo> : null}
        {r.reversao ? (
          <Selo tom="alerta">
            {r.compra ? "Último estorno" : "Retrocedido"} por {r.reversao.por} em {formatarDataHoraAuditoria(r.reversao.em)?.dataHora}
          </Selo>
        ) : null}
      </div>

      <div className="stf-aud-cartao-acoes">
        <button type="button" className="stf-btn sec sm" aria-expanded={aberto} onClick={aoAlternar}>
          {aberto ? "Ocultar detalhes" : "Ver detalhes"}
        </button>
        {r.pode ? (
          <button type="button" className="stf-btn sec sm" aria-expanded={revertendo} onClick={aoReverter}>{BOTAO[r.pode]}</button>
        ) : null}
      </div>
      {children}
    </article>
  );
}
