"use client";

import { comprimirImagem } from "@/lib/imagem-compressao";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { NarutoText } from "@/components/NarutoText";
import { useApp } from "@/context/AppContext";
import { MAX_MEMBROS_EQUIPE, type EquipeDoJogador, type MembroEquipe } from "@/lib/equipe";
import {
  adicionarJogadorEquipeAction,
  buscarJogadoresEquipeAction,
  cancelarConviteEquipeAction,
  carregarEquipeAction,
  convidarJogadorEquipeAction,
  convitesDaEquipeAction,
  criarEquipeAction,
  removerMembroEquipeAction,
  renomearEquipeAction,
  sairDaEquipeAction,
  salvarNpcEquipeAction,
  type ConvitePendente,
  type JogadorBusca,
} from "@/app/perfil/equipe-actions";
import "./equipe.css";

/** Avisa os cards abertos (e o balão) que alguma equipe mudou. */
export const EVENTO_EQUIPE_MUDOU = "sw:equipe-mudou";

type Modo =
  | { tipo: "lista" }
  | { tipo: "escolher" }
  | { tipo: "jogador" }
  | { tipo: "npc"; membro: MembroEquipe | null };

export interface EditorEquipeProps {
  aberto: boolean;
  onFechar: () => void;
  /** Staff: adiciona direto, cria NPC e remove. Player: convida e sai. */
  ehStaff: boolean;
  /** Quem está usando o site (para "Você" e "Sair da equipe"). */
  viewerId: string | null;
  donoId: string;
  donoNome: string;
  donoAvatar: string | null;
  /** Nome antigo (texto da ficha), sugestão ao criar a equipe. */
  nomeLegado: string | null;
  equipe: EquipeDoJogador;
  onMudou: (equipe: EquipeDoJogador) => void;
}

function Avatar({ url, nome, grande }: { url: string | null; nome: string; grande?: boolean }) {
  const [falhou, setFalhou] = useState(false);
  return (
    <span className={`eqx-av${grande ? " g" : ""}`} aria-hidden="true">
      {url && !falhou ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFalhou(true)} />
      ) : (
        (nome.trim()[0] ?? "?").toUpperCase()
      )}
    </span>
  );
}

export function EditorEquipe({
  aberto, onFechar, ehStaff, viewerId, donoId, donoNome, donoAvatar, nomeLegado, equipe, onMudou,
}: EditorEquipeProps) {
  const { mostrarToast } = useApp();
  const [modo, setModo] = useState<Modo>({ tipo: "lista" });
  const [nome, setNome] = useState(equipe.equipe?.nome ?? nomeLegado ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<JogadorBusca[] | null>(null);
  const [conflito, setConflito] = useState<{ jogador: JogadorBusca; equipe: string } | null>(null);
  const [convites, setConvites] = useState<ConvitePendente[]>([]);
  const [npcNome, setNpcNome] = useState("");
  const [npcDesc, setNpcDesc] = useState("");
  const [npcLink, setNpcLink] = useState("");
  const [npcArquivo, setNpcArquivo] = useState<File | null>(null);
  const [npcPrevia, setNpcPrevia] = useState<string | null>(null);
  const buscaSeq = useRef(0);

  const equipeId = equipe.equipe?.id ?? null;
  // Sem equipe ainda: o dono da ficha já conta como 1 membro.
  const membros: MembroEquipe[] = equipe.equipe
    ? equipe.membros
    : [{ membroId: null, tipo: "jogador", jogadorId: donoId, nome: donoNome, discord: null, avatarUrl: donoAvatar, descricao: null }];
  const souMembro = Boolean(viewerId && membros.some((m) => m.jogadorId === viewerId));
  const podeRenomear = ehStaff || souMembro;
  const ocupadas = membros.length + convites.length;
  const vagas = Math.max(0, MAX_MEMBROS_EQUIPE - ocupadas);

  const carregarConvites = useCallback(async (id: number | null) => {
    if (!id) return setConvites([]);
    const r = await convitesDaEquipeAction(id);
    if (r.ok) setConvites(r.data);
  }, []);

  useEffect(() => {
    if (!aberto || !equipeId) return;
    let vivo = true;
    void convitesDaEquipeAction(equipeId).then((r) => { if (vivo && r.ok) setConvites(r.data); }).catch(() => {});
    return () => { vivo = false; };
  }, [aberto, equipeId]);

  // Busca: sugestões assim que abre e filtro a cada letra.
  useEffect(() => {
    if (modo.tipo !== "jogador") return;
    const seq = ++buscaSeq.current;
    const t = window.setTimeout(() => {
      void buscarJogadoresEquipeAction(busca)
        .then((r) => {
          if (seq !== buscaSeq.current) return;
          if (r.ok) setResultados(r.data);
          else { setResultados([]); mostrarToast(r.mensagem, { erro: true }); }
        })
        .catch(() => {});
    }, busca ? 150 : 0);
    return () => window.clearTimeout(t);
  }, [busca, modo.tipo, mostrarToast]);

  const recarregar = async () => {
    const r = await carregarEquipeAction(donoId);
    if (r.ok) {
      onMudou(r.data);
      if (r.data.equipe) setNome(r.data.equipe.nome);
      await carregarConvites(r.data.equipe?.id ?? null);
    }
    window.dispatchEvent(new Event(EVENTO_EQUIPE_MUDOU));
  };

  /** Staff: garante que a equipe existe (cria com o dono dentro) e devolve o id. */
  const garantirEquipe = async (): Promise<number | null> => {
    if (equipeId) return equipeId;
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
      if (!equipeId) {
        if (!ehStaff) {
          mostrarToast("O nome fica salvo quando você convidar o primeiro companheiro.");
          return false;
        }
        const id = await garantirEquipe();
        if (id) mostrarToast("Equipe criada.");
        return Boolean(id);
      }
      const r = await renomearEquipeAction({ equipeId, nome: n });
      if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return false; }
      mostrarToast("Nome da equipe salvo.");
      return true;
    });
  };

  const abrirBusca = () => {
    setBusca("");
    setResultados(null);
    setConflito(null);
    setModo({ tipo: "jogador" });
  };

  const escolherJogador = (jogador: JogadorBusca, mover = false) => {
    void executar(async () => {
      if (!ehStaff) {
        const r = await convidarJogadorEquipeAction({ jogadorId: jogador.id, nomeEquipe: equipeId ? undefined : nome.trim() || undefined });
        if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return false; }
        mostrarToast(`Convite enviado para ${jogador.discord ? `@${jogador.discord}` : jogador.nome}. Ele precisa aceitar.`);
        setModo({ tipo: "lista" });
        return true;
      }
      const id = await garantirEquipe();
      if (!id) return false;
      const r = await adicionarJogadorEquipeAction({ equipeId: id, jogadorId: jogador.id, mover });
      if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return true; }
      if (r.data.conflito) {
        setConflito({ jogador, equipe: r.data.conflito });
        return true;
      }
      setConflito(null);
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

  const sair = () => {
    if (!window.confirm("Sair da equipe? Você perde o acesso às fichas dos companheiros.")) return;
    void executar(async () => {
      const r = await sairDaEquipeAction();
      if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return false; }
      mostrarToast("Você saiu da equipe.");
      return true;
    });
  };

  const cancelarConvite = (c: ConvitePendente) => {
    void executar(async () => {
      const r = await cancelarConviteEquipeAction({ conviteId: c.id });
      if (!r.ok) { mostrarToast(r.mensagem, { erro: true }); return false; }
      mostrarToast(`Convite de ${c.nome} cancelado.`);
      return true;
    });
  };

  const escolherArquivo = (arquivo: File | null) => {
    if (npcPrevia) URL.revokeObjectURL(npcPrevia);
    setNpcArquivo(arquivo);
    setNpcPrevia(arquivo ? URL.createObjectURL(arquivo) : null);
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
      if (npcArquivo) form.set("imagem", await comprimirImagem(npcArquivo, 768));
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

  const titulo = equipe.equipe?.nome || nome.trim() || "Nova equipe";

  return (
    <BottomSheet aberto={aberto} tituloId="eqx-titulo" onFechar={fechar} variante="modal" className="eqx-modal">
      <header className="eqx-head">
        <div>
          <span className="eqx-eyebrow">{ehStaff ? "Modo Staff · Equipe" : "Sua equipe"}</span>
          <h2 id="eqx-titulo" className="eqx-title"><NarutoText>{titulo}</NarutoText></h2>
        </div>
        <span className="eqx-contador" title="Vagas ocupadas (membros + convites)">
          {ocupadas}/{MAX_MEMBROS_EQUIPE}
        </span>
        <button type="button" className="eqx-fechar" aria-label="Fechar" onClick={fechar}>✕</button>
      </header>

      <div className="eqx-corpo">
        {podeRenomear ? (
          <form className="eqx-nome" onSubmit={salvarNome}>
            <label htmlFor="eqx-nome-input">Nome da equipe</label>
            <div className="eqx-linha">
              <input id="eqx-nome-input" value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Time 14" disabled={ocupado} />
              <button type="submit" className="eqx-btn" disabled={ocupado}>
                {equipeId || !ehStaff ? "Salvar" : "Criar equipe"}
              </button>
            </div>
          </form>
        ) : null}

        {modo.tipo === "lista" || modo.tipo === "escolher" ? (
          <>
            <h3 className="eqx-sec">Membros</h3>
            <ul className="eqx-lista">
              {membros.map((m) => {
                const souEu = m.jogadorId !== null && m.jogadorId === viewerId;
                return (
                  <li key={m.membroId ?? `dono-${m.jogadorId}`} className={`eqx-item${m.tipo === "npc" ? " npc" : ""}`}>
                    <Avatar url={m.avatarUrl} nome={m.nome} />
                    <span className="eqx-info">
                      <b>{m.nome}</b>
                      <small>
                        {m.tipo === "npc" ? (m.descricao || "Personagem criado") : m.discord ? `@${m.discord}` : "Jogador"}
                      </small>
                    </span>
                    <span className="eqx-selos">
                      {m.tipo === "npc" ? <span className="eqx-selo npc">NPC</span> : null}
                      {souEu ? <span className="eqx-selo voce">Você</span> : null}
                      {m.jogadorId === donoId && !souEu ? <span className="eqx-selo">Dono da ficha</span> : null}
                    </span>
                    <span className="eqx-acoes">
                      {ehStaff && m.tipo === "npc" && m.membroId ? (
                        <button type="button" className="eqx-btn sec" disabled={ocupado} onClick={() => abrirNpc(m)}>Editar</button>
                      ) : null}
                      {ehStaff && m.membroId ? (
                        <button type="button" className="eqx-btn perigo" disabled={ocupado} onClick={() => remover(m)}>Remover</button>
                      ) : !ehStaff && souEu && m.membroId ? (
                        <button type="button" className="eqx-btn perigo" disabled={ocupado} onClick={sair}>Sair</button>
                      ) : null}
                    </span>
                  </li>
                );
              })}
              {convites.map((c) => (
                <li key={`c-${c.id}`} className="eqx-item pendente">
                  <Avatar url={c.avatarUrl} nome={c.nome} />
                  <span className="eqx-info">
                    <b>{c.discord ? `@${c.discord}` : c.nome}</b>
                    <small>Convite enviado · aguardando resposta</small>
                  </span>
                  <span className="eqx-acoes">
                    <button type="button" className="eqx-btn sec" disabled={ocupado} onClick={() => cancelarConvite(c)}>Cancelar</button>
                  </span>
                </li>
              ))}
              {Array.from({ length: vagas }, (_, i) =>
                modo.tipo === "escolher" && i === 0 ? (
                  <li key="escolha" className="eqx-escolha">
                    <button type="button" className="eqx-opcao" disabled={ocupado} onClick={abrirBusca}>
                      <span aria-hidden="true">🥷</span>
                      <b>Jogador do Discord</b>
                      <small>Alguém que já entrou no site</small>
                    </button>
                    <button type="button" className="eqx-opcao" disabled={ocupado} onClick={() => abrirNpc(null)}>
                      <span aria-hidden="true">📜</span>
                      <b>Personagem criado</b>
                      <small>NPC com nome e imagem</small>
                    </button>
                    <button type="button" className="eqx-link" onClick={() => setModo({ tipo: "lista" })}>Cancelar</button>
                  </li>
                ) : (
                  <li key={`vaga-${i}`}>
                    <button type="button" className="eqx-vaga" disabled={ocupado}
                      onClick={() => (ehStaff ? setModo({ tipo: "escolher" }) : abrirBusca())}>
                      <span aria-hidden="true">+</span> {ehStaff ? "Adicionar" : "Convidar jogador"}
                    </button>
                  </li>
                ),
              )}
            </ul>
            {vagas === 0 ? <p className="eqx-nota">Equipe completa. {ehStaff ? "Remova alguém" : "Cancele um convite"} para abrir uma vaga.</p> : null}
            {!ehStaff ? (
              <p className="eqx-nota">Quem você convidar recebe um aviso no site e escolhe se aceita. Personagens (NPC) só a staff cria.</p>
            ) : null}
          </>
        ) : null}

        {modo.tipo === "jogador" ? (
          <div className="eqx-busca">
            <div className="eqx-campo-busca">
              <span aria-hidden="true">🔎</span>
              <input autoFocus value={busca} placeholder="Nome, login ou apelido do Discord"
                onChange={(e) => { setBusca(e.target.value); setConflito(null); }} aria-label="Buscar jogador" />
            </div>
            {conflito ? (
              <div className="eqx-conflito" role="alert">
                <p><b>{conflito.jogador.nome}</b> já está na equipe <b>{conflito.equipe}</b>. Um jogador só pode estar em uma equipe.</p>
                <div className="eqx-linha">
                  <button type="button" className="eqx-btn" disabled={ocupado} onClick={() => escolherJogador(conflito.jogador, true)}>
                    Mover para esta equipe
                  </button>
                  <button type="button" className="eqx-btn sec" onClick={() => setConflito(null)}>Cancelar</button>
                </div>
              </div>
            ) : null}
            <ul className="eqx-lista eqx-resultados" aria-live="polite">
              {resultados === null ? (
                <li className="eqx-nota">Carregando jogadores...</li>
              ) : resultados.length === 0 ? (
                <li className="eqx-nota">Ninguém encontrado. O jogador precisa ter entrado no site pelo menos uma vez.</li>
              ) : (
                resultados.map((j) => {
                  const jaAqui = membros.some((m) => m.jogadorId === j.id);
                  const jaConvidado = convites.some((c) => c.jogadorId === j.id);
                  const eu = j.id === viewerId;
                  return (
                    <li key={j.id} className="eqx-item">
                      <Avatar url={j.avatarUrl} nome={j.discord || j.nome} />
                      <span className="eqx-info">
                        <b>{j.discord ? `@${j.discord}` : j.nome}</b>
                        <small>{[j.apelido, j.nome].filter((v, i, a) => v && a.indexOf(v) === i).join(" · ")}</small>
                      </span>
                      {j.equipeNome && !jaAqui ? <span className="eqx-selo">em {j.equipeNome}</span> : null}
                      <span className="eqx-acoes">
                        <button type="button" className="eqx-btn" disabled={ocupado || jaAqui || jaConvidado || eu || vagas === 0}
                          onClick={() => escolherJogador(j)}>
                          {jaAqui ? "Já está" : jaConvidado ? "Convidado" : ehStaff ? "Adicionar" : "Convidar"}
                        </button>
                      </span>
                    </li>
                  );
                })
              )}
            </ul>
            <button type="button" className="eqx-btn sec" onClick={() => setModo({ tipo: "lista" })}>Voltar</button>
          </div>
        ) : null}

        {modo.tipo === "npc" ? (
          <form className="eqx-npc" onSubmit={salvarNpc}>
            <div className="eqx-npc-topo">
              <Avatar grande url={npcPrevia ?? (npcLink.trim().startsWith("https://") ? npcLink.trim() : null)} nome={npcNome || "?"} />
              <span className="eqx-selo npc">NPC</span>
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
            <div className="eqx-linha">
              <button type="submit" className="eqx-btn" disabled={ocupado}>
                {ocupado ? "Salvando..." : modo.membro ? "Salvar personagem" : "Adicionar personagem"}
              </button>
              <button type="button" className="eqx-btn sec" onClick={() => setModo({ tipo: "lista" })}>Voltar</button>
            </div>
          </form>
        ) : null}
      </div>
    </BottomSheet>
  );
}
