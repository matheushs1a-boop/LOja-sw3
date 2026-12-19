"use client";

import { useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { MoedaRyoBot } from "@/components/MoedaRyo";
import { contemBusca } from "@/components/staff/ui";
import { formatarDataBrasilia, formatarRyo } from "@/lib/format";
import {
  ajustarRyoBot,
  listarAjustesRyoBot,
  type LinhaAjusteRyoBot,
} from "@/app/admin/jogadores/ryo-bot-actions";

type Acao = "adicionar" | "remover";

/**
 * Painel da staff: dar ou tirar Ryō (moeda do bot) de um ou vários players de uma vez.
 * Não mexe em S Ryō nem S Token. O banco confere cargo, saldo e teto (staff_ajustar_ryo, 0071)
 * e grava quem fez, quanto e quando. O lote só muda quando o formulário muda, então
 * clique duplo ou reenvio não ajustam duas vezes.
 */
export function AjusteRyoBotLote() {
  const { jogadores, aplicarResumoJogador, mostrarToast } = useApp();
  const [busca, setBusca] = useState("");
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [acao, setAcao] = useState<Acao>("adicionar");
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [historico, setHistorico] = useState<LinhaAjusteRyoBot[] | null>(null);
  const [lendoHistorico, setLendoHistorico] = useState(false);
  const lote = useRef<string | null>(null);
  const travado = useRef(false);

  const mudou = () => {
    lote.current = null;
    setConfirmando(false);
    setErro(null);
  };

  const lista = useMemo(
    () => jogadores.filter((j) => contemBusca(busca, j.nome, j.usuario)).slice(0, 60),
    [busca, jogadores],
  );
  const nomes = useMemo(() => new Map(jogadores.map((j) => [j.id, j.nome])), [jogadores]);

  const n = Number(valor);
  const valido = valor.trim() !== "" && Number.isInteger(n) && n > 0 && n <= 10_000_000;
  const sinal = acao === "remover" ? -1 : 1;

  const alternar = (id: string) => {
    mudou();
    setEscolhidos((atual) =>
      atual.includes(id) ? atual.filter((x) => x !== id) : atual.length >= 50 ? atual : [...atual, id],
    );
  };

  const revisar = (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (escolhidos.length === 0) return setErro("Escolha pelo menos um player.");
    if (!valido) return setErro("Digite um número inteiro entre 1 e 10.000.000.");
    if (motivo.trim().length < 3) return setErro("Diga o motivo (fica no histórico).");
    setConfirmando(true);
  };

  const aplicar = async () => {
    if (travado.current) return;
    travado.current = true;
    setEnviando(true);
    setErro(null);
    try {
      lote.current ??= crypto.randomUUID();
      const r = await ajustarRyoBot({ jogadores: escolhidos, valor: sinal * n, motivo: motivo.trim(), lote: lote.current });
      if (!r.ok) {
        setErro(r.mensagem);
        setConfirmando(false);
        return;
      }
      for (const x of r.data.resultados) aplicarResumoJogador(x.jogador_id, { ryoBot: x.depois });
      mostrarToast(
        `${acao === "remover" ? "Removido" : "Adicionado"}: ${formatarRyo(n)} Ryō para ${r.data.jogadores} ${
          r.data.jogadores === 1 ? "player" : "players"
        }.`,
      );
      setEscolhidos([]);
      setValor("");
      setMotivo("");
      setConfirmando(false);
      lote.current = null;
      if (historico) setHistorico(null);
    } catch {
      setErro("Falha de conexão. Tente de novo: o mesmo pedido não é aplicado duas vezes.");
    } finally {
      travado.current = false;
      setEnviando(false);
    }
  };

  const abrirHistorico = async () => {
    if (lendoHistorico) return;
    setLendoHistorico(true);
    const r = await listarAjustesRyoBot()
      .catch(() => ({ ok: false as const, mensagem: "Falha de conexão. Confira a internet e tente de novo." }))
      .finally(() => setLendoHistorico(false));
    if (!r.ok) return mostrarToast(r.mensagem, { erro: true });
    setHistorico(r.data);
  };

  return (
    <details className="pj-card ryo-lote">
      <summary className="ryo-lote-sum">
        <MoedaRyoBot /> Dar ou tirar Ryō <small>(moeda do bot · um ou vários players)</small>
      </summary>

      <form onSubmit={revisar} className="ryo-lote-form">
        <label className="pj-field" htmlFor="ryo-lote-busca">
          Players ({escolhidos.length} escolhido{escolhidos.length === 1 ? "" : "s"}, máx. 50)
          <input
            id="ryo-lote-busca"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome ou @usuário"
            autoComplete="off"
          />
        </label>

        {escolhidos.length > 0 ? (
          <div className="ryo-lote-chips" aria-label="Players escolhidos">
            {escolhidos.map((id) => (
              <button key={id} type="button" className="chip" aria-pressed="true" onClick={() => alternar(id)}>
                {nomes.get(id) ?? "Player"} <span aria-hidden="true">×</span>
                <span className="sr"> (tirar da lista)</span>
              </button>
            ))}
          </div>
        ) : null}

        <ul className="ryo-lote-lista" aria-label="Escolha os players">
          {lista.map((j) => (
            <li key={j.id}>
              <label>
                <input type="checkbox" checked={escolhidos.includes(j.id)} onChange={() => alternar(j.id)} />
                <span className="ryo-lote-nome">
                  <b>{j.nome}</b> <small>{j.usuario}</small>
                </span>
                <span className="ryo-lote-saldo">
                  <MoedaRyoBot /> {typeof j.ryoBot === "number" ? formatarRyo(j.ryoBot) : "—"}
                </span>
              </label>
            </li>
          ))}
          {lista.length === 0 ? <li className="pj-hint">Nenhum player com essa busca.</li> : null}
        </ul>

        <div className="pj-fields-3">
          <label className="pj-field" htmlFor="ryo-lote-acao">
            Ação
            <select
              id="ryo-lote-acao"
              value={acao}
              onChange={(e) => {
                mudou();
                setAcao(e.target.value as Acao);
              }}
            >
              <option value="adicionar">Adicionar Ryō</option>
              <option value="remover">Remover Ryō</option>
            </select>
          </label>
          <label className="pj-field" htmlFor="ryo-lote-valor">
            Quanto (por player)
            <input
              id="ryo-lote-valor"
              type="number"
              inputMode="numeric"
              min={1}
              max={10_000_000}
              step={1}
              value={valor}
              onChange={(e) => {
                mudou();
                setValor(e.target.value);
              }}
            />
          </label>
          <label className="pj-field" htmlFor="ryo-lote-motivo">
            Motivo
            <input
              id="ryo-lote-motivo"
              type="text"
              maxLength={200}
              value={motivo}
              onChange={(e) => {
                mudou();
                setMotivo(e.target.value);
              }}
              placeholder="Ex.: prêmio do evento de sábado"
            />
          </label>
        </div>

        {erro ? (
          <p className="field-err" role="alert">
            {erro}
          </p>
        ) : null}

        {confirmando ? (
          <div className="ryo-lote-confirma" role="group" aria-label="Confirmar ajuste">
            <p>
              {acao === "remover" ? "Remover" : "Adicionar"} <MoedaRyoBot /> <b>{formatarRyo(n)} Ryō</b> {acao === "remover" ? "de" : "para"}{" "}
              <b>
                {escolhidos.length} {escolhidos.length === 1 ? "player" : "players"}
              </b>{" "}
              (total {formatarRyo(n * escolhidos.length)} Ryō). Se algum falhar, ninguém é alterado.
            </p>
            <div className="acts">
              <button type="button" className="btn sec sm" onClick={() => setConfirmando(false)} disabled={enviando}>
                Voltar
              </button>
              <button type="button" className="btn sm" onClick={aplicar} disabled={enviando}>
                {enviando ? "Aplicando…" : "Confirmar"}
              </button>
            </div>
          </div>
        ) : (
          <button type="submit" className="btn sm" disabled={enviando}>
            Revisar ajuste
          </button>
        )}
      </form>

      <div className="ryo-lote-hist">
        {historico ? (
          historico.length === 0 ? (
            <p className="pj-hint">Nenhum ajuste de Ryō ainda.</p>
          ) : (
            <table className="ryo-lote-tabela">
              <caption className="sr">Últimos 30 ajustes de Ryō</caption>
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  <th scope="col">Player</th>
                  <th scope="col">Valor</th>
                  <th scope="col">Saldo</th>
                  <th scope="col">Quem fez</th>
                  <th scope="col">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((h) => (
                  <tr key={h.id}>
                    <td>{formatarDataBrasilia(h.quando)}</td>
                    <td>{h.jogador}</td>
                    <td className={h.valor < 0 ? "neg" : "ok"}>
                      {h.valor > 0 ? "+" : "−"}
                      {formatarRyo(Math.abs(h.valor))}
                    </td>
                    <td>
                      {formatarRyo(h.antes)} → {formatarRyo(h.depois)}
                    </td>
                    <td>{h.autor}</td>
                    <td>{h.motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : (
          <button type="button" className="btn sec sm" onClick={abrirHistorico} disabled={lendoHistorico}>
            {lendoHistorico ? "Carregando…" : "Ver últimos ajustes de Ryō"}
          </button>
        )}
      </div>
    </details>
  );
}
