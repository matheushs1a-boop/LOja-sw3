"use client";

// Partes usadas tanto no mural (editar) quanto em /mural/novo (publicar).
import { useMemo, useState } from "react";
import { definirImagensMural } from "./actions";
import { enviarImagensMural, type ImagemMuralItem } from "@/lib/imagem-mural";
import { campoDataParaIso, DURACOES_MURAL, VISIBILIDADES_MURAL, type ConfigAnuncioMural } from "@/lib/mural";
import type { CargoDiscordOpcao } from "@/types";

export const CONFIG_PADRAO: ConfigAnuncioMural = {
  duracao: "7d",
  expiraEm: null,
  visibilidade: "todos",
  visivelCargos: [],
  interacao: "todos",
  interacaoCargos: [],
};

export const MAX_IMAGENS = 4;

/** Envia as imagens ao Storage e registra no anúncio. Devolve a mensagem de erro, se houver. */
export async function salvarImagens(usuarioId: string, postId: string, itens: ImagemMuralItem[]): Promise<string | null> {
  try {
    const paths = await enviarImagensMural(usuarioId, itens);
    const res = await definirImagensMural({ id: postId, paths });
    return res.ok ? null : res.mensagem;
  } catch (e) {
    return e instanceof Error ? e.message : "Não foi possível enviar as imagens.";
  }
}

export const ERRO_CONEXAO = "Não foi possível falar com o servidor. Confira sua conexão e tente de novo.";

/** Escolha de cargos do Discord com busca (quem vê / quem interage). */
function SeletorCargos({
  cargos,
  valor,
  onMudar,
  rotulo,
}: {
  cargos: CargoDiscordOpcao[];
  valor: string[];
  onMudar: (ids: string[]) => void;
  rotulo: string;
}) {
  const [busca, setBusca] = useState("");
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (q ? cargos.filter((c) => c.nome.toLowerCase().includes(q) || c.categoria.toLowerCase().includes(q)) : cargos).slice(0, 60);
  }, [busca, cargos]);
  const nomes = new Map(cargos.map((c) => [c.id, c.nome]));
  const alternar = (id: string) =>
    onMudar(valor.includes(id) ? valor.filter((x) => x !== id) : valor.length >= 20 ? valor : [...valor, id]);

  return (
    <fieldset className="mural-cargos">
      <legend>{rotulo}</legend>
      {valor.length > 0 ? (
        <div className="mural-cargos-escolhidos">
          {valor.map((id) => (
            <button key={id} type="button" className="chip" aria-pressed="true" onClick={() => alternar(id)}>
              {nomes.get(id) ?? id} ✕
            </button>
          ))}
        </div>
      ) : (
        <p className="note-s">Nenhum cargo escolhido.</p>
      )}
      <input
        type="search"
        placeholder="Buscar cargo (ex.: Uchiha, Konoha, Jōnin)"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        aria-label={`Buscar cargo — ${rotulo}`}
      />
      <div className="mural-cargos-lista" role="group" aria-label={rotulo}>
        {filtrados.map((c) => (
          <label key={c.id} className="mural-cargo-op">
            <input type="checkbox" checked={valor.includes(c.id)} onChange={() => alternar(c.id)} />
            <span>
              {c.nome} <small>{c.categoria}</small>
            </span>
          </label>
        ))}
        {filtrados.length === 0 ? <p className="note-s">Nenhum cargo encontrado.</p> : null}
      </div>
    </fieldset>
  );
}

/** Bloco "Configurações" do anúncio: duração, visibilidade e quem pode interagir. */
export function ConfiguracoesAnuncio({
  config,
  onMudar,
  ehStaff,
  cargos,
  mostrarDuracao = true,
}: {
  config: ConfigAnuncioMural;
  onMudar: (c: ConfigAnuncioMural) => void;
  ehStaff: boolean;
  cargos: CargoDiscordOpcao[];
  mostrarDuracao?: boolean;
}) {
  const set = (parcial: Partial<ConfigAnuncioMural>) => onMudar({ ...config, ...parcial });
  return (
    <details className="mural-config" open>
      <summary>Configurações</summary>
      {mostrarDuracao ? (
        <label>
          Duração
          <select value={config.duracao} onChange={(e) => set({ duracao: e.target.value as ConfigAnuncioMural["duracao"] })}>
            {DURACOES_MURAL.filter((d) => !d.soStaff || ehStaff).map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {mostrarDuracao && config.duracao === "custom" ? (
        <label>
          Termina em
          <input
            type="datetime-local"
            onChange={(e) => set({ expiraEm: campoDataParaIso(e.target.value) })}
          />
        </label>
      ) : null}
      <label>
        Quem pode ver
        <select
          value={config.visibilidade}
          onChange={(e) => set({ visibilidade: e.target.value as ConfigAnuncioMural["visibilidade"] })}
        >
          {VISIBILIDADES_MURAL.filter((v) => !v.soStaff || ehStaff).map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </label>
      {config.visibilidade === "cargos" ? (
        <SeletorCargos
          cargos={cargos}
          valor={config.visivelCargos}
          onMudar={(ids) => set({ visivelCargos: ids })}
          rotulo="Cargos que podem ver"
        />
      ) : null}
      <label>
        Quem pode responder (chamar o autor, propor troca)
        <select
          value={config.interacao}
          onChange={(e) => set({ interacao: e.target.value as ConfigAnuncioMural["interacao"] })}
        >
          <option value="todos">Todos os jogadores logados</option>
          <option value="cargos">Cargos específicos</option>
        </select>
      </label>
      {config.interacao === "cargos" ? (
        <SeletorCargos
          cargos={cargos}
          valor={config.interacaoCargos}
          onMudar={(ids) => set({ interacaoCargos: ids })}
          rotulo="Cargos que podem responder"
        />
      ) : null}
    </details>
  );
}
