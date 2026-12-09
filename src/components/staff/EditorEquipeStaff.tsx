"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { useApp } from "@/context/AppContext";
import { MAX_MEMBROS_EQUIPE, type EquipeDoJogador, type MembroEquipe } from "@/lib/equipe";
import {
  adicionarJogadorEquipeAction,
  buscarJogadoresEquipeAction,
  carregarEquipeAction,
  criarEquipeAction,
  removerMembroEquipeAction,
  renomearEquipeAction,
  salvarNpcEquipeAction,
  type JogadorBusca,
} from "@/app/perfil/equipe-actions";

type Modo =
  | { tipo: "lista" }
  | { tipo: "escolher" }
  | { tipo: "jogador" }
  | { tipo: "npc"; membro: MembroEquipe | null };

export interface EditorEquipeStaffProps {
  aberto: boolean;
  onFechar: () => void;
  donoId: string;
  donoNome: string;
  donoAvatar: string | null;
  /** Nome antigo (texto da ficha), usado como sugestão ao criar a equipe. */
  nomeLegado: string | null;
  equipe: EquipeDoJogador;
  onMudou: (equipe: EquipeDoJogador) => void;
}

function Avatar({ url, nome }: { url: string | null; nome: string }) {
  return (
    <span className="eq-av" aria-hidden="true">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" width={40} height={40} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
      ) : (
        (nome.trim()[0] ?? "?").toUpperCase()
      )}
    </span>
  );
}

export function EditorEquipeStaff({
  aberto, onFechar, donoId, donoNome, donoAvatar, nomeLegado, equipe, onMudou,
}: EditorEquipeStaffProps) {
  const { mostrarToast } = useApp();
  const [modo, setModo] = useState<Modo>({ tipo: "lista" });
  const [nome, setNome] = useState(equipe.equipe?.nome ?? nomeLegado ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<JogadorBusca[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [conflito, setConflito] = useState<{ jogador: JogadorBusca; equipe: string } | null>(null);
  const [npcNome, setNpcNome] = useState("");
  const [npcDesc, setNpcDesc] = useState("");
  const [npcLink, setNpcLink] = useState("");
  const [npcArquivo, setNpcArquivo] = useState<File | null>(null);
  const [npcPrevia, setNpcPrevia] = useState<string | null>(null);

  // Sem equipe ainda: o dono da ficha já conta como 1 membro.
  const membros: MembroEquipe[] = equipe.equipe
    ? equipe.membros
    : [{ membroId: null, tipo: "jogador", jogadorId: donoId, nome: donoNome, discord: null, avatarUrl: donoAvatar, descricao: null }];
  const vagas = Math.max(0, MAX_MEMBROS_EQUIPE - membros.length);

  useEffect(() => {
    if (modo.tipo !== "jogador") return;
    const termo = busca.trim();
    if (termo.length < 2) return;
    let vivo = true;
    const t = window.setTimeout(() => {
      setBuscando(true);
      void buscarJogadoresEquipeAction(termo)
        .then((r) => {
          if (!vivo) return;
          if (r.ok) setResultados(r.data);
          else mostrarToast(r.mensagem, { erro: true });
        })
        .catch(() => {})
        .finally(() => { if (vivo) setBuscando(false); });
    }, 300);
    return () => { vivo = false; window.clearTimeout(t); };
  }, [busca, modo.tipo, mostrarToast]);

  const escolherArquivo = (arquivo: File | null) => {
    if (npcPrevia) URL.revokeObjectURL(npcPrevia);
    setNpcArquivo(arquivo);
    setNpcPrevia(arquivo ? URL.createObjectURL(arquivo) : null);
  };

  const recarregar = async () => {
    const r = await carregarEquipeAction(donoId);
    if (r.ok) {
      onMudou(r.data);
      if (r.data.equipe) setNome(r.data.equipe.nome);
    }
  };

  /** Garante que a equipe existe (cria com o dono dentro) e devolve o id. */
  const garantirEquipe = async (): Promise<number | null> => {
    if (equipe.equipe) return equipe.equipe.id;
    const n = nome.trim() || `Equipe de ${donoNome.split(/\s+/)[0] || "Ninja"}`;
    const r = await criarEquipeAction({ donoId, nome: n.slice(0, 40) });
    if (!r.ok) {
      mostrarToast(r.mensagem, { erro: true });
      return null;
    }
    return r.data.id;
  };

  const executar = async (fn: () => Promise<boolean>) => {
    setOcupado(true);
    try {
      if (await fn()) await recarregar();
    } catch {
      mostrarToast("Sem conexão com o servidor. Tente de novo.", { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const salvarNome = (e: FormEvent) => {
    e.preventDefault();
    const n = nome.trim();
    if (!n) return mostrarToast("Dê um nome para a equipe.", { erro: true });
    void executar(async () => {
      if (!equipe.equipe) {
        const id = await garantirEquipe();
        if (id) mostrarToast("Equipe criada.");
        return Boolean(id);
      }
      const r = await renomearEquipeAction({ equipeId: equipe.equipe.id, nome: n });
      if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return false; }
      mostrarToast("Nome da equipe salvo.");
      return true;
    });
  };

  const adicionarJogador = (jogador: JogadorBusca, mover = false) => {
    void executar(async () => {
      const id = await garantirEquipe();
      if (!id) return false;
      const r = await adicionarJogadorEquipeAction({ equipeId: id, jogadorId: jogador.id, mover });
      if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return true; }
      if (r.data.conflito) {
        setConflito({ jogador, equipe: r.data.conflito });
        return true;
      }
      setConflito(null);
      setBusca("");
      setResultados([]);
      setModo({ tipo: "lista" });
      mostrarToast(mover ? `${jogador.nome} foi movido para esta equipe.` : `${jogador.nome} entrou na equipe.`);
      return true;
    });
  };

  const remover = (m: MembroEquipe) => {
    if (!m.membroId) return;
    const ehDono = m.jogadorId === donoId;
    const pergunta = ehDono
      ? `Tirar ${m.nome} (dono desta ficha) da equipe? A equipe some da ficha dele.`
      : `Remover ${m.nome} da equipe?`;
    if (!window.confirm(pergunta)) return;
    void executar(async () => {
      const r = await removerMembroEquipeAction({ membroId: m.membroId });
      if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return false; }
      mostrarToast(`${m.nome} saiu da equipe.`);
      return true;
    });
  };

  const abrirNpc = (membro: MembroEquipe | null) => {
    setNpcNome(membro?.nome ?? "");
    setNpcDesc(membro?.descricao ?? "");
    setNpcLink(membro?.avatarUrl ?? "");
    escolherArquivo(null);
    setModo({ tipo: "npc", membro });
  };

  const salvarNpc = (e: FormEvent) => {
    e.preventDefault();
    if (!npcNome.trim()) return mostrarToast("Dê um nome ao personagem.", { erro: true });
    const membro = modo.tipo === "npc" ? modo.membro : null;
    void executar(async () => {
      const id = await garantirEquipe();
      if (!id) return false;
      const form = new FormData();
      form.set("equipeId", String(id));
      if (membro?.membroId) form.set("membroId", String(membro.membroId));
      form.set("nome", npcNome.trim());
      form.set("descricao", npcDesc.trim());
      form.set("avatarUrl", npcArquivo ? "" : npcLink.trim());
      if (npcArquivo) form.set("imagem", npcArquivo);
      const r = await salvarNpcEquipeAction(form);
      if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return true; }
      mostrarToast(membro ? "Personagem atualizado." : `${npcNome.trim()} entrou na equipe.`);
      setModo({ tipo: "lista" });
      return true;
    });
  };

  const fechar = () => {
    setModo({ tipo: "lista" });
    setConflito(null);
    onFechar();
  };

  return (
    <BottomSheet aberto={aberto} tituloId="editor-equipe-titulo" onFechar={fechar} variante="modal" className="eq-editor">
      <h2 id="editor-equipe-titulo">
        <NarutoText>Equipe</NarutoText>
      </h2>

      <form className="tform eq-nome" onSubmit={salvarNome}>
        <label>
          Nome da equipe
          <input value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Time 14" disabled={ocupado} />
        </label>
        <button type="submit" className="btn sm" disabled={ocupado}>
          {equipe.equipe ? "Salvar nome" : "Criar equipe"}
        </button>
      </form>

      {modo.tipo === "lista" || modo.tipo === "escolher" ? (
        <>
          <p className="note-s">
            {membros.length} de {MAX_MEMBROS_EQUIPE} membros (contando o dono da ficha).
          </p>
          <ul className="eq-lista">
            {membros.map((m) => (
              <li key={m.membroId ?? `dono-${m.jogadorId}`} className="eq-item">
                <Avatar url={m.avatarUrl} nome={m.nome} />
                <span className="eq-nome-m">
                  <b>{m.nome}</b>
                  <small>
                    {m.tipo === "npc" ? "Personagem criado" : m.discord ? `@${m.discord}` : "Jogador"}
                    {m.jogadorId === donoId ? " · dono da ficha" : ""}
                  </small>
                </span>
                {m.tipo === "npc" ? <span className="eq-selo-npc">NPC</span> : null}
                {m.tipo === "npc" && m.membroId ? (
                  <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => abrirNpc(m)}>Editar</button>
                ) : null}
                {m.membroId ? (
                  <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => remover(m)}>Remover</button>
                ) : null}
              </li>
            ))}
            {Array.from({ length: vagas }, (_, i) => (
              <li key={`vaga-${i}`} className="eq-item eq-vaga">
                {modo.tipo === "escolher" && i === 0 ? (
                  <div className="eq-escolha">
                    <button type="button" className="btn sm" disabled={ocupado} onClick={() => { setBusca(""); setResultados([]); setConflito(null); setModo({ tipo: "jogador" }); }}>
                      Jogador do Discord
                    </button>
                    <button type="button" className="btn sm" disabled={ocupado} onClick={() => abrirNpc(null)}>
                      Personagem criado
                    </button>
                    <button type="button" className="btn sec sm" onClick={() => setModo({ tipo: "lista" })}>Cancelar</button>
                  </div>
                ) : (
                  <button type="button" className="eq-add" disabled={ocupado} onClick={() => setModo({ tipo: "escolher" })}>
                    + Adicionar
                  </button>
                )}
              </li>
            ))}
          </ul>
          {vagas === 0 ? <p className="note-s">Equipe completa. Remova alguém para abrir uma vaga.</p> : null}
        </>
      ) : null}

      {modo.tipo === "jogador" ? (
        <div className="tform eq-busca">
          <label>
            Buscar jogador (nome ou login do Discord)
            <input
              autoFocus
              value={busca}
              onChange={(e) => { setBusca(e.target.value); setConflito(null); if (e.target.value.trim().length < 2) setResultados([]); }}
              placeholder="Ex.: kkfeijo"
            />
          </label>
          {conflito ? (
            <div className="eq-conflito" role="alert">
              <p>
                <b>{conflito.jogador.nome}</b> já está na equipe <b>{conflito.equipe}</b>. Um jogador só pode estar em uma equipe.
              </p>
              <div className="eq-escolha">
                <button type="button" className="btn sm" disabled={ocupado} onClick={() => adicionarJogador(conflito.jogador, true)}>
                  Mover para esta equipe
                </button>
                <button type="button" className="btn sec sm" onClick={() => setConflito(null)}>Cancelar</button>
              </div>
            </div>
          ) : null}
          {buscando ? <p className="note-s">Buscando...</p> : null}
          <ul className="eq-lista">
            {resultados.map((j) => {
              const jaAqui = membros.some((m) => m.jogadorId === j.id);
              return (
                <li key={j.id} className="eq-item">
                  <Avatar url={j.avatarUrl} nome={j.nome} />
                  <span className="eq-nome-m">
                    <b>{j.discord ? `@${j.discord}` : j.nome}</b>
                    <small>{j.nome}{j.equipeNome ? ` · na equipe ${j.equipeNome}` : ""}</small>
                  </span>
                  <button type="button" className="btn sm" disabled={ocupado || jaAqui} onClick={() => adicionarJogador(j)}>
                    {jaAqui ? "Já está" : "Adicionar"}
                  </button>
                </li>
              );
            })}
          </ul>
          {busca.trim().length >= 2 && !buscando && resultados.length === 0 ? (
            <p className="note-s">Ninguém encontrado. O jogador precisa ter entrado no site pelo menos uma vez.</p>
          ) : null}
          <button type="button" className="btn sec sm" onClick={() => setModo({ tipo: "lista" })}>Voltar</button>
        </div>
      ) : null}

      {modo.tipo === "npc" ? (
        <form className="tform eq-npc" onSubmit={salvarNpc}>
          <div className="eq-npc-topo">
            <Avatar url={npcPrevia ?? (npcLink.trim().startsWith("https://") ? npcLink.trim() : null)} nome={npcNome || "?"} />
            <span className="eq-selo-npc">NPC</span>
          </div>
          <label>
            Nome do personagem
            <input autoFocus required maxLength={40} value={npcNome} onChange={(e) => setNpcNome(e.target.value)} placeholder="Ex.: Ryuji" />
          </label>
          <label>
            Imagem (PNG, JPG, WebP ou GIF até 2 MB)
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => escolherArquivo(e.target.files?.[0] ?? null)} />
          </label>
          <label>
            ou link da imagem
            <input type="url" inputMode="url" value={npcLink} disabled={Boolean(npcArquivo)}
              onChange={(e) => setNpcLink(e.target.value)} placeholder="https://..." />
          </label>
          <label>
            Descrição curta (opcional)
            <textarea maxLength={200} rows={3} value={npcDesc} onChange={(e) => setNpcDesc(e.target.value)} />
          </label>
          <div className="eq-escolha">
            <button type="submit" className="btn sm" disabled={ocupado}>
              {ocupado ? "Salvando..." : modo.membro ? "Salvar personagem" : "Adicionar personagem"}
            </button>
            <button type="button" className="btn sec sm" onClick={() => setModo({ tipo: "lista" })}>Voltar</button>
          </div>
        </form>
      ) : null}
    </BottomSheet>
  );
}
