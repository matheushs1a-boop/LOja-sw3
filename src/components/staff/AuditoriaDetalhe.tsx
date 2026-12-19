"use client";

import { useMemo } from "react";
import {
  analisarMudancaAuditoria,
  descreverAcaoAuditoria,
  descreverAlvoAuditoria,
  formatarDataHoraAuditoria,
  gerarResumoTextoAuditoria,
  parsearAcaoAuditoria,
  type ContextoResolucaoAuditoria,
} from "@/lib/auditoria";
import type { RegistroAuditoria, RegistroAuditoriaDetalhePayload } from "@/types";

interface AuditoriaDetalheProps {
  registro: RegistroAuditoria;
  detalhe?: RegistroAuditoriaDetalhePayload;
  carregando: boolean;
  erro?: boolean;
  aoTentarNovamente: () => void;
  aoCopiar: (texto: string) => void;
  contexto: ContextoResolucaoAuditoria;
}

/** O registro completo traz só o número da categoria, do evento e da missão; a lista já trouxe o nome. */
function comNomes(completo: unknown, daLista: unknown): unknown {
  if (!completo || typeof completo !== "object" || Array.isArray(completo)) return completo;
  const nomes = (daLista ?? {}) as Record<string, unknown>;
  const saida = { ...(completo as Record<string, unknown>) };
  for (const chave of ["categoria_id", "evento_id", "missao_id"]) {
    if (!(chave in saida) || saida[chave] === null) continue;
    if (typeof nomes[chave] === "string") saida[chave] = nomes[chave];
    else delete saida[chave];
  }
  return saida;
}

export function AuditoriaDetalhe({
  registro,
  detalhe,
  carregando,
  erro,
  aoTentarNovamente,
  aoCopiar,
  contexto,
}: AuditoriaDetalheProps) {
  const partes = useMemo(() => {
    const base = parsearAcaoAuditoria(registro.acao);
    return {
      acaoCodigo: detalhe?.acaoCodigo ?? base.acaoCodigo,
      alvoTabela: detalhe?.alvoTabela ?? base.alvoTabela,
      alvoId: detalhe?.alvoId ?? base.alvoId,
    };
  }, [detalhe?.acaoCodigo, detalhe?.alvoId, detalhe?.alvoTabela, registro.acao]);

  const contextoCompleto = useMemo<ContextoResolucaoAuditoria>(
    () => ({
      ...contexto,
      perfisRelacionados: detalhe?.perfisRelacionados ?? contexto.perfisRelacionados,
    }),
    [contexto, detalhe?.perfisRelacionados],
  );

  const dataHora = useMemo(
    () => formatarDataHoraAuditoria(detalhe?.criadoEmIso ?? registro.criadoEmIso),
    [detalhe?.criadoEmIso, registro.criadoEmIso],
  );

  const tituloAcao = useMemo(
    () =>
      descreverAcaoAuditoria(
        partes.acaoCodigo,
        partes.alvoTabela,
        detalhe?.dadosAntes,
        detalhe?.dadosDepois,
      ),
    [detalhe?.dadosAntes, detalhe?.dadosDepois, partes.acaoCodigo, partes.alvoTabela],
  );

  const alvoTexto = useMemo(
    () =>
      descreverAlvoAuditoria(
        partes.alvoTabela,
        partes.alvoId,
        contextoCompleto,
        detalhe?.dadosAntes,
        detalhe?.dadosDepois,
      ),
    [contextoCompleto, detalhe?.dadosAntes, detalhe?.dadosDepois, partes.alvoId, partes.alvoTabela],
  );

  const analise = useMemo(() => {
    if (!detalhe) return null;
    return analisarMudancaAuditoria({
      acaoCodigo: partes.acaoCodigo,
      alvoTabela: partes.alvoTabela,
      alvoId: partes.alvoId,
      autor: registro.staff,
      dadosAntes: comNomes(detalhe.dadosAntes, registro.antes),
      dadosDepois: comNomes(detalhe.dadosDepois, registro.depois),
      ctx: contextoCompleto,
    });
  }, [contextoCompleto, detalhe, partes.acaoCodigo, partes.alvoId, partes.alvoTabela, registro.antes, registro.depois, registro.staff]);

  if (carregando && !detalhe) {
    return (
      <div className="stf-aud-det" role="status">
        <p className="stf-aud-det-estado">Carregando detalhes…</p>
      </div>
    );
  }

  if (erro && !detalhe) {
    return (
      <div className="stf-aud-det" role="alert">
        <div className="stf-aud-det-erro">
          <span>Não foi possível carregar os detalhes deste registro.</span>
          <button type="button" className="stf-btn sec sm" onClick={aoTentarNovamente}>
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (!detalhe || !analise) return null;

  const resumoParaCopiar = gerarResumoTextoAuditoria({
    id: registro.id,
    dataHora: dataHora?.completa ?? registro.horario,
    autor: registro.staff,
    tituloAcao,
    alvo: alvoTexto,
    analise,
  });

  return (
    <div className="stf-aud-det">
      {/* Cabeçalho com metadados claros */}
      <div className="stf-aud-det-cab">
        <div className="stf-aud-meta-lista">
          <div className="stf-aud-meta-item">
            <span className="stf-aud-meta-r">Data e horário</span>
            <strong className="num">{dataHora?.completa ?? registro.horario}</strong>
          </div>
          <div className="stf-aud-meta-item">
            <span className="stf-aud-meta-r">Quem fez</span>
            <strong>{registro.staff}</strong>
          </div>
          {alvoTexto ? (
            <div className="stf-aud-meta-item">
              <span className="stf-aud-meta-r">Alvo</span>
              <strong>{alvoTexto}</strong>
            </div>
          ) : null}
          <div className="stf-aud-meta-item">
            <span className="stf-aud-meta-r">Registro</span>
            <strong className="num">#{registro.id}</strong>
          </div>
        </div>
        <button
          type="button"
          className="stf-btn sec sm"
          onClick={() => aoCopiar(resumoParaCopiar)}
        >
          Copiar resumo
        </button>
      </div>

      {/* Destaques contextuais (compra, saldo, XP, inventário, motivo...) */}
      {analise.destaques.length > 0 ? (
        <div className="stf-aud-destaques" aria-label="Resumo principal">
          {analise.destaques.map((d, idx) => (
            <div key={`${d.rotulo}-${idx}`} className={`stf-aud-destaque ${d.tom ?? "neutro"}`}>
              <span className="stf-aud-destaque-r">{d.rotulo}</span>
              <strong className="stf-aud-destaque-v num">{d.valor}</strong>
            </div>
          ))}
        </div>
      ) : null}

      {analise.semAnterior && analise.modo !== "sem_dados" ? (
        <p className="stf-aud-vazio-det">Valor anterior não registrado.</p>
      ) : null}

      {/* Bloco 1: Edição (Antes → Depois campo a campo) */}
      {analise.modo === "edicao" ? (
        <div className="stf-aud-secao">
          <div className="stf-aud-secao-cab">
            <h3>O que mudou</h3>
            <span className="stf-aud-contagem">
              {analise.alteracoes.length === 0
                ? "Nenhum campo mudou de valor"
                : analise.alteracoes.length === 1
                  ? "1 campo alterado"
                  : `${analise.alteracoes.length} campos alterados`}
            </span>
          </div>

          {analise.alteracoes.length > 0 ? (
            <div className="stf-aud-diffs">
              {analise.alteracoes.map((c) => (
                <div key={c.chave} className={`stf-aud-diff-item${c.longo ? " longo" : ""}`}>
                  <div className="stf-aud-diff-topo">
                    <span className="stf-aud-diff-campo">{c.rotulo}</span>
                    {c.deltaTexto ? (
                      <span className={`stf-aud-delta ${c.deltaSinal ?? ""}`}>{c.deltaTexto}</span>
                    ) : null}
                  </div>
                  <div className="stf-aud-diff-par">
                    <div className="stf-aud-caixa antes">
                      <span className="stf-aud-caixa-r">Antes (como era)</span>
                      <div className="stf-aud-caixa-v">{c.antes}</div>
                    </div>
                    <span className="stf-aud-seta" aria-hidden="true">→</span>
                    <div className="stf-aud-caixa depois">
                      <span className="stf-aud-caixa-r">Depois (como ficou)</span>
                      <div className="stf-aud-caixa-v">{c.depois}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="stf-aud-vazio-det">Nenhum valor mudou.</p>
          )}

          {analise.inalterados.length > 0 ? (
            <details className="stf-aud-exp">
              <summary>
                O que não mudou ({analise.inalterados.length})
              </summary>
              <dl className="stf-aud-grade">
                {analise.inalterados.map((c) => (
                  <div key={c.chave} className={`stf-aud-kv${c.longo ? " longo" : ""}`}>
                    <dt>{c.rotulo}</dt>
                    <dd>{c.valor}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
        </div>
      ) : null}

      {/* Bloco 2: Criação ou Evento (só depois) */}
      {analise.registrados.length > 0 ? (
        <div className="stf-aud-secao">
          <div className="stf-aud-secao-cab">
            <h3>{analise.modo === "criacao" ? "Como foi criado" : "Outros detalhes"}</h3>
            <span className="stf-aud-contagem">
              {analise.registrados.length} {analise.registrados.length === 1 ? "campo" : "campos"}
            </span>
          </div>
          <dl className="stf-aud-grade">
            {analise.registrados.map((c) => (
              <div key={c.chave} className={`stf-aud-kv${c.longo ? " longo" : ""}`}>
                <dt>{c.rotulo}</dt>
                <dd>{c.valor}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {/* Bloco 3: Exclusão / Remoção (só antes) */}
      {analise.modo === "exclusao" && analise.removidos.length > 0 ? (
        <div className="stf-aud-secao">
          <div className="stf-aud-secao-cab">
            <h3>Como era antes de excluir / remover</h3>
            <span className="stf-aud-contagem">
              {analise.removidos.length} {analise.removidos.length === 1 ? "campo" : "campos"}
            </span>
          </div>
          <dl className="stf-aud-grade removidos">
            {analise.removidos.map((c) => (
              <div key={c.chave} className={`stf-aud-kv${c.longo ? " longo" : ""}`}>
                <dt>{c.rotulo}</dt>
                <dd>{c.valor}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {/* Bloco 4: Sem dados extras */}
      {analise.modo === "sem_dados" ? (
        <p className="stf-aud-vazio-det">
          {analise.semAnterior ? "Valor anterior não registrado." : "Sem outros detalhes."}
        </p>
      ) : null}
    </div>
  );
}
