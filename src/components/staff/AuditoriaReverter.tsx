"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { estornarCompra, retrocederRegistro } from "@/app/admin/auditoria/actions";
import { formatarValorCampoAuditoria, rotuloCampoAuditoria, textoPago } from "@/lib/auditoria";
import { criarChaveIdempotencia } from "@/lib/idempotencia";
import type { PreviaReversao, RegistroAuditoria } from "@/types";

interface Props {
  registro: RegistroAuditoria;
  aoFechar: () => void;
  aoConcluir: (mensagem: string) => void;
}

const TITULOS = { retroceder: "Retroceder", restaurar: "Restaurar", estornar: "Estornar compra" } as const;

/** Confirmação dentro do cartão: valor de agora, valor que volta, motivo e botão. */
export function AuditoriaReverter({ registro, aoFechar, aoConcluir }: Props) {
  const id = useId();
  const [previa, setPrevia] = useState<PreviaReversao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [quantidade, setQuantidade] = useState(1);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const travado = useRef(false);
  // Mesma chave enquanto o pedido for igual: reenviar não desfaz nem paga de novo.
  const chave = useRef({ pedido: "", valor: "" });
  const modo = registro.pode ?? "retroceder";

  const carregar = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await fetch(`/api/admin/auditoria?previa=${registro.id}`, { cache: "no-store", signal });
      const corpo = (await r.json().catch(() => null)) as (PreviaReversao & { mensagem?: string }) | null;
      if (signal?.aborted) return;
      if (!r.ok || !corpo) {
        setErro(corpo?.mensagem ?? "Não foi possível ver o que volta. Feche e tente de novo.");
        return;
      }
      setPrevia(corpo);
      setQuantidade(corpo.maximo ?? 1);
      const campos = corpo.campos ?? [];
      const bloqueados = new Set(campos.filter((c) => c.conflito || c.opcional).map((c) => c.grupo));
      setMarcados(new Set(campos.map((c) => c.grupo).filter((g) => !bloqueados.has(g))));
    } catch {
      if (!signal?.aborted) setErro("Sem conexão. Feche e tente de novo.");
    }
  }, [registro.id]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) void carregar(controller.signal); });
    return () => controller.abort();
  }, [carregar]);

  const campos = previa?.campos ?? [];
  const escolhe = previa?.tipo === "edicao";
  const formatar = (campo: string, valor: unknown) =>
    formatarValorCampoAuditoria(campo, valor, {
      acaoCodigo: registro.acaoCodigo, alvoTabela: registro.alvoTabela, objRef: { [campo]: valor },
    });
  const valores = previa?.valores?.find((v) => v.n === quantidade);
  const pronto = Boolean(previa?.pode) && motivo.trim().length >= 3 && (!escolhe || marcados.size > 0)
    && (previa?.tipo !== "estorno" || Boolean(valores));

  const confirmar = async () => {
    if (!pronto || travado.current) return;
    travado.current = true;
    setEnviando(true);
    setErro(null);
    const escolhidos = escolhe ? campos.filter((c) => marcados.has(c.grupo)).map((c) => c.campo) : null;
    const pedido = JSON.stringify([escolhidos, quantidade, motivo.trim()]);
    if (chave.current.pedido !== pedido) chave.current = { pedido, valor: criarChaveIdempotencia() };
    const comum = { registro: registro.id, motivo: motivo.trim(), chave: chave.current.valor };
    try {
      const r = previa?.tipo === "estorno"
        ? await estornarCompra({ ...comum, quantidade })
        : await retrocederRegistro({ ...comum, campos: escolhidos });
      if (r.ok) {
        aoConcluir(previa?.tipo === "estorno" ? "Compra estornada." : modo === "restaurar" ? "Registro restaurado." : "Mudança desfeita.");
        return;
      }
      setErro(r.mensagem);
      void carregar();
    } catch {
      setErro("Sem conexão. Confira o histórico antes de tentar de novo.");
    } finally {
      travado.current = false;
      setEnviando(false);
    }
  };

  return (
    <section className="stf-aud-rev" aria-label={TITULOS[modo]}>
      <h3>{TITULOS[modo]}</h3>
      {!previa && !erro ? <p role="status">Conferindo os valores de agora…</p> : null}
      {previa && !previa.pode ? <p className="stf-aud-rev-nao">{previa.impedimento}</p> : null}

      {campos.length > 0 ? (
        <ul className="stf-aud-rev-campos">
          {campos.map((c) => {
            const bloqueado = campos.some((x) => x.grupo === c.grupo && x.conflito);
            const texto = (
              <>
                <b>{rotuloCampoAuditoria(c.campo)}</b>
                <span className="stf-aud-rev-val">
                  {previa?.tipo === "exclusao" ? null : <><em>Agora:</em> {formatar(c.campo, c.atual)} <i aria-hidden="true">→</i> </>}
                  <em>Volta:</em> <strong>{formatar(c.campo, c.volta)}</strong>
                </span>
                {c.conflito ? <span className="stf-aud-rev-nao">{c.conflito}</span> : null}
              </>
            );
            return (
              <li key={c.campo}>
                {escolhe && previa?.pode ? (
                  <label>
                    <input
                      type="checkbox"
                      checked={marcados.has(c.grupo)}
                      disabled={bloqueado || enviando}
                      onChange={(e) => setMarcados((m) => {
                        const n = new Set(m);
                        if (e.target.checked) n.add(c.grupo); else n.delete(c.grupo);
                        return n;
                      })}
                    />
                    <span>{texto}</span>
                  </label>
                ) : <div>{texto}</div>}
              </li>
            );
          })}
        </ul>
      ) : null}

      {previa?.tipo === "estorno" && previa.pode ? (
        <div className="stf-aud-rev-est">
          <label className="stf-campo" htmlFor={`${id}-q`}>
            <span className="stf-campo-r">Unidades (até {previa.maximo})</span>
            <input
              id={`${id}-q`} type="number" inputMode="numeric" min={1} max={previa.maximo} value={quantidade || ""}
              disabled={enviando} onChange={(e) => setQuantidade(Math.trunc(Number(e.target.value)) || 0)}
            />
          </label>
          <p>
            Comprou {previa.comprada} · já estornadas {previa.estornada} · ainda tem {previa.tem}<br />
            Devolve: <strong>{valores ? (registro.alvoTabela === "compras_ryo" ? textoPago(null, null, valores.ryo) : textoPago(valores.sryo, valores.stoken)) : "—"}</strong>
          </p>
        </div>
      ) : null}

      {previa?.avisos?.length ? <ul className="stf-aud-rev-avisos">{previa.avisos.map((a) => <li key={a}>{a}</li>)}</ul> : null}
      {erro ? <p role="alert" className="stf-aud-rev-nao">{erro}</p> : null}

      {previa?.pode ? (
        <label className="stf-campo" htmlFor={`${id}-m`}>
          <span className="stf-campo-r">Motivo</span>
          <input id={`${id}-m`} type="text" value={motivo} maxLength={200} required disabled={enviando}
            autoComplete="off" onChange={(e) => setMotivo(e.target.value)} />
        </label>
      ) : null}
      <div className="stf-aud-cartao-acoes">
        {previa?.pode ? (
          <button type="button" className="stf-btn perigo sm" disabled={!pronto || enviando} onClick={() => void confirmar()}>
            {enviando ? "Salvando…" : `Confirmar ${modo === "estornar" ? "estorno" : modo === "restaurar" ? "restauração" : "retrocesso"}`}
          </button>
        ) : null}
        <button type="button" className="stf-btn sec sm" disabled={enviando} onClick={aoFechar}>
          {previa?.pode ? "Cancelar" : "Fechar"}
        </button>
      </div>
    </section>
  );
}
