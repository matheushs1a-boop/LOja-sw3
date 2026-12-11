"use client";

import { IndicadorCarregamento } from "@/components/IndicadorCarregamento";
import { useEffect, useState } from "react";
import { listarCapacidadesEditor, salvarCapacidadeEditor } from "@/app/perfil/capacidades-actions";
import type { CartaoPlayer } from "@/lib/discord/roles/cartao";
import type { AjusteCapacidade } from "@/lib/discord/roles/permissions";

const TIPOS = { cargo: "Cargo do catálogo", ficha: "Ficha", titulo: "Título personalizado", kekkei: "Kekkei personalizado ou de giro" } as const;
type Tipo = keyof typeof TIPOS;

export function EditorCapacidadesLoja({ jogadorId, kekkei, onAtualizar }: {
  jogadorId: string;
  kekkei?: string | null;
  onAtualizar: (cartao: CartaoPlayer) => void;
}) {
  const [resultado, setResultado] = useState<Awaited<ReturnType<typeof listarCapacidadesEditor>> | null>(null);
  const [tipo, setTipo] = useState<Tipo>("cargo");
  const [busca, setBusca] = useState("");
  const [alvo, setAlvo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    let vigente = true;
    listarCapacidadesEditor(jogadorId).then((dados) => {
      if (vigente) setResultado(dados);
    }).catch(() => {
      if (vigente) setErro("Não foi possível carregar o catálogo da loja.");
    });
    return () => { vigente = false; };
  }, [jogadorId]);

  const dados = resultado?.ok ? resultado.data : null;
  const lista = tipo === "cargo" ? dados?.cargos : tipo === "ficha" ? dados?.fichas : undefined;
  const buscaNormalizada = busca.trim().toLocaleLowerCase("pt-BR");
  const opcoes = (lista ?? []).filter((item) =>
    `${item.nome} ${"categoria" in item ? item.categoria : ""} ${item.id}`.toLocaleLowerCase("pt-BR").includes(buscaNormalizada));
  const kekkeiExistentes = [...new Set([kekkei, ...(dados?.cartao.girosKekkei ?? [])].filter((nome): nome is string => Boolean(nome)))];

  const alterar = async (entrada: Pick<AjusteCapacidade, "tipo" | "alvo"> & { ativo: boolean | null }) => {
    if (ocupado) return;
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      const retorno = await salvarCapacidadeEditor({ ...entrada, jogadorId });
      if (!retorno.ok) {
        setErro(retorno.mensagem);
        return;
      }
      const atualizado = await listarCapacidadesEditor(jogadorId);
      setResultado(atualizado);
      if (atualizado.ok) onAtualizar(atualizado.data.cartao);
      setAviso(entrada.tipo === "cargo" && entrada.ativo !== null
        ? "Cargo atualizado no Discord e no Supabase."
        : "Alteração gravada no Supabase.");
    } catch {
      setErro("Não foi possível confirmar a alteração. Reabra o editor para conferir o estado atual.");
    } finally {
      setOcupado(false);
    }
  };

  // Fica dentro do <form> do editor completo: por isso é um grupo com botões comuns, não outro <form>
  // (um form dentro de outro disparava o "Salvar tudo" e fechava o editor).
  function enviar(acao: "adicionar" | "remover") {
    if (!alvo.trim()) return;
    void alterar({ tipo, alvo: alvo.trim(), ativo: acao === "adicionar" });
  }

  return (
    <details className="ficha-editor-manual">
      <summary>Gerenciar capacidades da loja</summary>
      <p className="note-s">Os cargos são alterados no Discord e sincronizados com o Supabase. Fichas, títulos e Kekkei personalizados valem só na loja.</p>
      {resultado === null && !erro ? <p><IndicadorCarregamento texto="Carregando catálogo…" /></p> : null}
      {resultado && !resultado.ok ? <p className="field-err" role="alert">{resultado.mensagem}</p> : null}
      {dados ? (
        <>
          {tipo === "cargo" && !dados.discordDisponivel ? (
            <p className="note-s">A edição de cargos aguarda a configuração do bot do Discord no Worker.</p>
          ) : null}
          <div
            className="tform"
            role="group"
            aria-label="Adicionar ou remover capacidade"
            onKeyDown={(evento) => {
              if (evento.key === "Enter" && evento.target instanceof HTMLInputElement) {
                evento.preventDefault();
                enviar("adicionar");
              }
            }}
          >
            <label>
              Tipo de capacidade
              <select value={tipo} disabled={ocupado} onChange={(evento) => {
                setTipo(evento.target.value as Tipo);
                setBusca("");
                setAlvo("");
              }}>
                {Object.entries(TIPOS).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
              </select>
            </label>
            {lista ? (
              <>
                <label>Buscar no catálogo<input value={busca} onChange={(evento) => {
                  setBusca(evento.target.value);
                  setAlvo("");
                }} /></label>
                <label>
                  Capacidade
                  <select required value={alvo} onChange={(evento) => setAlvo(evento.target.value)}>
                    <option value="">Selecione</option>
                    {opcoes.map((item) => (
                      <option key={item.id} value={item.id}>{item.nome} — {item.ativo ? "Ativo" : "Inativo"}</option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <label>
                Nome
                <input required maxLength={120} value={alvo} onChange={(evento) => setAlvo(evento.target.value)} />
              </label>
            )}
            <div className="acts">
              <button type="button" onClick={() => enviar("adicionar")} className="btn sm" disabled={ocupado || !alvo.trim() || (tipo === "cargo" && !dados.discordDisponivel)}>Adicionar</button>
              <button type="button" onClick={() => enviar("remover")} className="btn sec sm" disabled={ocupado || !alvo.trim() || (tipo === "cargo" && !dados.discordDisponivel)}>Remover</button>
            </div>
          </div>
          {tipo === "kekkei" && kekkeiExistentes.length ? (
            <div className="acts">
              {kekkeiExistentes.map((nome) => <button type="button" className="btn sec sm" key={nome} disabled={ocupado} onClick={() => setAlvo(nome)}>{nome}</button>)}
            </div>
          ) : null}
          {dados.ajustes.length ? (
            <ul className="ficha-ajustes-lista" aria-label="Ajustes salvos">
              {dados.ajustes.map((ajuste) => {
                const opcoes = ajuste.tipo === "cargo" ? dados.cargos : ajuste.tipo === "ficha" ? dados.fichas : [];
                const nome = opcoes.find((item) => item.id === ajuste.alvo)?.nome ?? ajuste.alvo;
                return (
                  <li key={`${ajuste.tipo}:${ajuste.alvo}`}>
                    <span>{nome} · {ajuste.tipo === "cargo" ? "Ajuste local antigo" : ajuste.ativo ? "Adicionado" : "Removido"}</span>
                    <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => void alterar({ ...ajuste, ativo: null })}>{ajuste.tipo === "cargo" ? "Limpar ajuste antigo" : "Restaurar padrão"}</button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      ) : null}
      {erro ? <p className="field-err" role="alert">{erro}</p> : null}
      {aviso ? <p role="status">{aviso}</p> : null}
    </details>
  );
}
