"use client";

import { Sons } from "@/lib/sons";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apagarMural, apagarVariosMural, definirImagensMural, definirItensMural, editarAnuncioMural, encerrarMural, fixarMural, ocultarMural } from "./actions";
import { SeletorImagensMural } from "@/components/SeletorImagensMural";
import {
  CamposNegocioMural,
  ListaItensMural,
  NEGOCIO_VAZIO,
  negocioParaEnvio,
  validarNegocio,
  type NegocioMural,
} from "@/components/SeletorItensMural";
import { enviarImagensMural, type ImagemMuralItem } from "@/lib/imagem-mural";
import type { CSSProperties, FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import {
  AvatarAutorMural,
  KANJI_TIPO_MURAL,
  LinhaAutorMural,
  PostMural,
  SelosPostMural,
} from "@/components/PostMural";
import { NarutoText } from "@/components/NarutoText";
import { TIPOS_MURAL, formatarRyo } from "@/lib/format";
import {
  campoDataParaIso,
  DURACOES_MURAL,
  linkPerfilDiscord,
  passaNoFiltro,
  ROTULO_CARGO,
  VISIBILIDADES_MURAL,
  type ConfigAnuncioMural,
  type FiltroMural,
} from "@/lib/mural";
import type { AutorMural, CargoDiscordOpcao, PostMuralItem, TipoPostMural } from "@/types";

const FILTROS: readonly { id: FiltroMural; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "aviso_staff", label: "Avisos da Staff" },
  { id: "aviso_players", label: "Avisos dos Players" },
  { id: "venda", label: "Venda" },
  { id: "troca", label: "Troca" },
  { id: "procura", label: "Procura" },
];

const CONFIG_PADRAO: ConfigAnuncioMural = {
  duracao: "7d",
  expiraEm: null,
  visibilidade: "todos",
  visivelCargos: [],
  interacao: "todos",
  interacaoCargos: [],
};

const MAX_IMAGENS = 4;

/** Envia as imagens ao Storage e registra no anúncio. Devolve a mensagem de erro, se houver. */
async function salvarImagens(usuarioId: string, postId: string, itens: ImagemMuralItem[]): Promise<string | null> {
  try {
    const paths = await enviarImagensMural(usuarioId, itens);
    const res = await definirImagensMural({ id: postId, paths });
    return res.ok ? null : res.mensagem;
  } catch (e) {
    return e instanceof Error ? e.message : "Não foi possível enviar as imagens.";
  }
}

/** Preço e itens do anúncio aberto (Venda/Troca). */
function DetalheNegocio({ post }: { post: PostMuralItem }) {
  const oferece = (post.itens ?? []).filter((i) => i.papel === "oferece");
  const quer = (post.itens ?? []).filter((i) => i.papel === "quer");
  const preco = [
    post.precoSryo ? `${formatarRyo(post.precoSryo)} S Ryō` : null,
    post.precoStoken ? `${formatarRyo(post.precoStoken)} S Token` : null,
  ].filter(Boolean);
  if (oferece.length === 0 && quer.length === 0 && preco.length === 0 && !post.aceitaPropostas) return null;
  return (
    <div className="mural-negocio-detalhe">
      {oferece.length > 0 ? (
        <section>
          <h2>{post.tipo === "venda" ? "Vendendo" : "Oferece"}</h2>
          <ListaItensMural itens={oferece} />
        </section>
      ) : null}
      {preco.length > 0 ? (
        <p className="mural-preco"><strong>Preço:</strong> {preco.join(" + ")}</p>
      ) : null}
      {quer.length > 0 ? (
        <section>
          <h2>{post.tipo === "venda" ? "Aceita em troca" : "Quer em troca"}</h2>
          <ListaItensMural itens={quer} />
        </section>
      ) : null}
      {post.aceitaPropostas ? <p className="note-s">Aceita propostas.</p> : null}
    </div>
  );
}

const ERRO_CONEXAO = "Não foi possível falar com o servidor. Confira sua conexão e tente de novo.";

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
function ConfiguracoesAnuncio({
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
      <summary>
        <NarutoText>Configurações</NarutoText>
      </summary>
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

/** Mini perfil do autor (nome, clã, cargo e botão para chamar no Discord). */
function MiniPerfil({
  autor,
  podeChamar,
  onFechar,
}: {
  autor: AutorMural | null;
  podeChamar: boolean;
  onFechar: () => void;
}) {
  const cargo = autor?.cargo ? ROTULO_CARGO[autor.cargo] : null;
  return (
    <BottomSheet aberto={Boolean(autor)} tituloId="h-mini-perfil" onFechar={onFechar}>
      {autor ? (
        <div className="mural-mini-perfil">
          <AvatarAutorMural autor={autor} tamanho={72} />
          <h2 id="h-mini-perfil">
            <NarutoText>{autor.nome}</NarutoText>
          </h2>
          {autor.discord ? <p>@{autor.discord}</p> : null}
          <dl>
            {autor.cla ? (
              <>
                <dt>Clã</dt>
                <dd>{autor.cla}</dd>
              </>
            ) : null}
            {autor.rank ? (
              <>
                <dt>Patente</dt>
                <dd>{autor.rank}</dd>
              </>
            ) : null}
            {cargo ? (
              <>
                <dt>Cargo</dt>
                <dd>{cargo}</dd>
              </>
            ) : null}
          </dl>
          <div className="acts">
            {autor.discordId && podeChamar ? (
              <a className="btn" href={linkPerfilDiscord(autor.discordId)} target="_blank" rel="noopener noreferrer">
                <NarutoText>Chamar no Discord</NarutoText>
              </a>
            ) : null}
            <button type="button" className="btn sec" onClick={onFechar}>
              <NarutoText>Fechar</NarutoText>
            </button>
          </div>
        </div>
      ) : null}
    </BottomSheet>
  );
}

export function MuralCliente({
  posts: postsDaPagina,
  falhou,
  cargos,
}: {
  posts: PostMuralItem[];
  falhou: boolean;
  cargos: CargoDiscordOpcao[];
}) {
  const router = useRouter();
  const { isAdmin, autenticado, usuarioAtual, criarPostMural, mostrarToast, inventario, itens: catalogo, posts: postsAoVivo } = useApp();
  // Vale a leitura mais recente: a da página (navegação/router.refresh) ou a da sincronização "mural".
  // Ajuste durante a renderização (padrão do React para estado derivado de props).
  const [posts, setPosts] = useState(postsDaPagina);
  const [fontes, setFontes] = useState({ pagina: postsDaPagina, aoVivo: postsAoVivo });
  if (fontes.pagina !== postsDaPagina) {
    setFontes({ pagina: postsDaPagina, aoVivo: postsAoVivo });
    setPosts(postsDaPagina);
  } else if (fontes.aoVivo !== postsAoVivo) {
    setFontes({ pagina: postsDaPagina, aoVivo: postsAoVivo });
    if (postsAoVivo) setPosts(postsAoVivo);
  }
  // Staff = Modo Staff ligado. O banco confere o cargo de verdade em cada ação.
  const ehStaff = isAdmin;
  const [tipo, setTipo] = useState<TipoPostMural>("venda");
  const [avisoComoStaff, setAvisoComoStaff] = useState(true);
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [config, setConfig] = useState<ConfigAnuncioMural>(CONFIG_PADRAO);
  const [imagens, setImagens] = useState<ImagemMuralItem[]>([]);
  const [negocio, setNegocio] = useState<NegocioMural>(NEGOCIO_VAZIO);
  const [filtro, setFiltro] = useState<FiltroMural>("todos");
  const [formAberto, setFormAberto] = useState(false);
  const [postId, setPostId] = useState<string | null>(null);
  const postAberto = posts.find((post) => post.id === postId);
  const [edicao, setEdicao] = useState<{
    tipo: TipoPostMural;
    titulo: string;
    texto: string;
    config: ConfigAnuncioMural;
    mudarPrazo: boolean;
    imagens: ImagemMuralItem[];
    imagensMudaram: boolean;
    negocio: NegocioMural;
    negocioMudou: boolean;
  } | null>(null);
  const [perfilAberto, setPerfilAberto] = useState<{ autor: AutorMural; podeChamar: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [imagemZoom, setImagemZoom] = useState<{ nome: string; url: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<{ titulo?: string; texto?: string; geral?: string }>({});
  // Seleção da staff para apagar vários de uma vez (null = fora do modo de seleção).
  const [selecao, setSelecao] = useState<Set<string> | null>(null);
  const selecionando = ehStaff && selecao !== null;

  const tipos = Object.entries(TIPOS_MURAL) as [TipoPostMural, { label: string; color: string }][];
  const postsFiltrados = useMemo(() => posts.filter((p) => passaNoFiltro(p, filtro)), [filtro, posts]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const proximosErros: { titulo?: string; texto?: string; geral?: string } = {};
    if (titulo.trim().length < 3) proximosErros.titulo = "O título precisa ter pelo menos 3 caracteres.";
    if (texto.trim().length < 3) proximosErros.texto = "Os detalhes precisam ter pelo menos 3 caracteres.";
    if (config.duracao === "custom" && !config.expiraEm) proximosErros.geral = "Escolha a data e a hora em que o anúncio termina.";
    if (config.visibilidade === "cargos" && config.visivelCargos.length === 0) proximosErros.geral = "Escolha ao menos um cargo que pode ver.";
    if (config.interacao === "cargos" && config.interacaoCargos.length === 0) proximosErros.geral = "Escolha ao menos um cargo que pode responder.";
    const temNegocio = tipo === "venda" || tipo === "troca";
    const erroNegocio = temNegocio ? validarNegocio(tipo, negocio) : null;
    if (erroNegocio) proximosErros.geral = erroNegocio;
    if (proximosErros.titulo || proximosErros.texto || proximosErros.geral) {
      Sons.tocar("ui_erro");
      setErros(proximosErros);
      return;
    }

    setErros({});
    setEnviando(true);
    try {
      // Aviso de player: o banco grava de_staff=false; da staff, true (só se for staff de verdade).
      const res = await criarPostMural({
        tipo,
        titulo,
        texto,
        config: { ...config },
        deStaff: tipo === "aviso" ? ehStaff && avisoComoStaff : undefined,
      });
      if (!res.ok) {
        Sons.tocar("ui_erro");
        setErros({ geral: res.erro ?? "Não foi possível publicar." });
        return;
      }
      if (tipo === "procura" && imagens.length > 0 && res.id && usuarioAtual) {
        const erroImg = await salvarImagens(usuarioAtual.id, res.id, imagens);
        if (erroImg) mostrarToast(`Anúncio publicado, mas as imagens falharam: ${erroImg}`, { erro: true });
        router.refresh();
      }
      const envio = temNegocio ? negocioParaEnvio(tipo, negocio) : null;
      if (envio && res.id) {
        const r = await definirItensMural({ id: res.id, ...envio });
        if (!r.ok) mostrarToast(`Anúncio publicado, mas os itens falharam: ${r.mensagem} Abra o anúncio e edite.`, { erro: true });
        router.refresh();
      }
      Sons.tocar("ninja_shuriken_lancar");
      setNegocio(NEGOCIO_VAZIO);
      setImagens([]);
      setTitulo("");
      setTexto("");
      setConfig(CONFIG_PADRAO);
      setFiltro("todos");
      setFormAberto(false);
    } catch {
      Sons.tocar("ui_erro");
      setErros({ geral: ERRO_CONEXAO });
    } finally {
      setEnviando(false);
    }
  };

  const executar = async (acao: () => Promise<{ ok: boolean; mensagem?: string }>, ok: string, depois?: () => void) => {
    setOcupado(true);
    try {
      const res = await acao();
      if (!res.ok) return mostrarToast(res.mensagem ?? "Não foi possível concluir.", { erro: true });
      depois?.();
      mostrarToast(ok);
      router.refresh();
    } catch {
      mostrarToast(ERRO_CONEXAO, { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const excluir = (post: PostMuralItem) => {
    if (!window.confirm(`Apagar “${post.titulo}” do mural?`)) return;
    void executar(
      () => apagarMural({ id: post.id, moderar: ehStaff && !post.meu }),
      "Anúncio apagado do mural.",
      () => {
        setPostId(null);
        setEdicao(null);
      },
    );
  };

  const alternarSelecao = (post: PostMuralItem) => {
    setSelecao((atual) => {
      const nova = new Set(atual ?? []);
      if (nova.has(post.id)) nova.delete(post.id);
      else nova.add(post.id);
      return nova;
    });
  };

  const comecarSelecao = (post?: PostMuralItem) => {
    if (!ehStaff) return;
    setSelecao(new Set(post ? [post.id] : []));
  };

  const idsSelecionados = selecao ? posts.filter((p) => selecao.has(p.id)).map((p) => p.id) : [];
  const todosVisiveisMarcados =
    postsFiltrados.length > 0 && postsFiltrados.every((p) => selecao?.has(p.id));

  const apagarSelecionados = () => {
    const n = idsSelecionados.length;
    if (n === 0) return;
    if (!window.confirm(`Apagar ${n} ${n === 1 ? "anúncio" : "anúncios"} do mural? Não dá para desfazer.`)) return;
    setOcupado(true);
    void apagarVariosMural({ ids: idsSelecionados })
      .then((res) => {
        if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
        setSelecao(null);
        const { apagados, falhas } = res.data;
        const texto = apagados === 1 ? "1 anúncio apagado do mural." : `${apagados} anúncios apagados do mural.`;
        if (falhas > 0) mostrarToast(`${texto} ${falhas} não puderam ser apagados.`, { erro: true });
        else mostrarToast(texto);
        router.refresh();
      })
      .catch(() => mostrarToast(ERRO_CONEXAO, { erro: true }))
      .finally(() => setOcupado(false));
  };

  const encerrar = (post: PostMuralItem) => {
    if (!window.confirm(`Encerrar “${post.titulo}”? Ele sai do mural.`)) return;
    void executar(() => encerrarMural({ id: post.id }), "Anúncio encerrado.", () => setPostId(null));
  };

  const salvarEdicao = (e: FormEvent) => {
    e.preventDefault();
    if (!postAberto || !edicao || !(ehStaff || postAberto.meu)) return;
    void executar(
      async () => {
        const res = await editarAnuncioMural({
          id: postAberto.id,
          tipo: edicao.tipo,
          titulo: edicao.titulo,
          texto: edicao.texto,
          config: edicao.config,
          mudarPrazo: edicao.mudarPrazo,
        });
        // Imagens: só o autor troca (a pasta no Storage é dele).
        if (res.ok && edicao.imagensMudaram && postAberto.meu && usuarioAtual && postAberto.tipo === "procura") {
          const erroImg = await salvarImagens(usuarioAtual.id, postAberto.id, edicao.imagens);
          if (erroImg) return { ok: false, mensagem: `Texto salvo, mas as imagens falharam: ${erroImg}` };
        }
        if (res.ok && edicao.negocioMudou && postAberto.meu && (postAberto.tipo === "venda" || postAberto.tipo === "troca")) {
          const envio = negocioParaEnvio(postAberto.tipo, edicao.negocio) ?? {
            oferece: [], quer: [], precoSryo: null, precoStoken: null, aceitaPropostas: false,
          };
          const r = await definirItensMural({ id: postAberto.id, ...envio });
          if (!r.ok) return { ok: false, mensagem: `Texto salvo, mas os itens falharam: ${r.mensagem}` };
        }
        return res;
      },
      "Anúncio atualizado.",
      () => setEdicao(null),
    );
  };

  if (postAberto) {
    const meta = TIPOS_MURAL[postAberto.tipo];
    const conteudo = postAberto.textoCompleto || postAberto.texto;
    const imagens = postAberto.imagens ?? [];
    const podeEditar = ehStaff || Boolean(postAberto.meu);
    const autor = postAberto.autorInfo;

    return (
      <section aria-labelledby="mpostTitle">
        <div className="mural-topo-detalhe">
          <button type="button" className="btn sec sm" onClick={() => { setPostId(null); setEdicao(null); }}>
            <SwIcon name="i-back" />
            <NarutoText>Voltar para o mural</NarutoText>
          </button>
          <div className="acts">
            {autor?.discordId && postAberto.podeInteragir && !postAberto.meu ? (
              <a className="btn sm" href={linkPerfilDiscord(autor.discordId)} target="_blank" rel="noopener noreferrer">
                Chamar no Discord
              </a>
            ) : null}
            {ehStaff ? (
              <>
                <button type="button" className="btn sec sm" disabled={ocupado}
                  onClick={() => void executar(() => fixarMural({ id: postAberto.id, fixado: !postAberto.fixado }),
                    postAberto.fixado ? "Anúncio desafixado." : "Anúncio fixado no topo.")}>
                  {postAberto.fixado ? "Desafixar" : "Fixar no topo"}
                </button>
                <button type="button" className="btn sec sm" disabled={ocupado}
                  onClick={() => void executar(() => ocultarMural({ id: postAberto.id, oculto: !postAberto.oculto }),
                    postAberto.oculto ? "Anúncio visível de novo." : "Anúncio oculto para revisão.")}>
                  {postAberto.oculto ? "Mostrar de novo" : "Ocultar para revisar"}
                </button>
              </>
            ) : null}
            {podeEditar ? (
              <>
                <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => setEdicao({
                  tipo: postAberto.tipo,
                  titulo: postAberto.titulo,
                  texto: postAberto.texto,
                  mudarPrazo: false,
                  imagensMudaram: false,
                  negocioMudou: false,
                  negocio: {
                    oferece: (postAberto.itens ?? []).filter((i) => i.papel === "oferece")
                      .map((i) => ({ itemId: i.itemId, quantidade: i.quantidade })),
                    quer: (postAberto.itens ?? []).filter((i) => i.papel === "quer")
                      .map((i) => ({ itemId: i.itemId, quantidade: i.quantidade })),
                    precoSryo: postAberto.precoSryo ? String(postAberto.precoSryo) : "",
                    precoStoken: postAberto.precoStoken ? String(postAberto.precoStoken) : "",
                    aceitaPropostas: Boolean(postAberto.aceitaPropostas),
                  },
                  imagens: (postAberto.imagens ?? [])
                    .filter((img) => img.path)
                    .map((img) => ({ chave: img.path as string, previa: img.url, path: img.path })),
                  config: {
                    ...CONFIG_PADRAO,
                    visibilidade: postAberto.visibilidade ?? "todos",
                    interacao: postAberto.interacao ?? "todos",
                  },
                })}>
                  Editar
                </button>
                {!postAberto.encerrado ? (
                  <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => encerrar(postAberto)}>
                    Encerrar
                  </button>
                ) : null}
                <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => excluir(postAberto)}>
                  Apagar
                </button>
              </>
            ) : null}
          </div>
        </div>

        <article className={`mpost-card${postAberto.deStaff && postAberto.tipo === "aviso" ? " mural-de-staff" : ""}`}
          style={{ "--kc": meta.color } as CSSProperties}>
          <header className="mpost-banner">
            <div className="who">
              <span className="kind" style={{ "--kc": "#2B1505" } as CSSProperties}>
                <NarutoText>{meta.label}</NarutoText>
              </span>
              <SelosPostMural post={postAberto} />
              <span>
                {postAberto.horario}
                {postAberto.editado ? " · editado" : ""}
              </span>
            </div>
            <span className="mpost-kanji" aria-hidden="true">
              {KANJI_TIPO_MURAL[postAberto.tipo]}
            </span>
          </header>

          <div className="mpost-body">
            <button
              type="button"
              className="mural-autor-btn"
              onClick={() => autor && setPerfilAberto({ autor, podeChamar: Boolean(postAberto.podeInteragir && !postAberto.meu) })}
              aria-label={`Ver perfil de ${autor?.nome ?? postAberto.autor}`}
            >
              <LinhaAutorMural post={postAberto} />
            </button>

            <BottomSheet aberto={Boolean(podeEditar && edicao)} tituloId="mural-editar-titulo"
              onFechar={() => setEdicao(null)} variante="modal" className="mural-editor">
              <h2 id="mural-editar-titulo"><NarutoText>Editar anúncio</NarutoText></h2>
              {podeEditar && edicao && (
                <form className="form" onSubmit={salvarEdicao}>
                  {ehStaff ? (
                    <label>
                      Categoria
                      <select value={edicao.tipo} onChange={(e) => setEdicao({ ...edicao, tipo: e.target.value as TipoPostMural })}>
                        {tipos.map(([chave, m]) => <option key={chave} value={chave}>{m.label}</option>)}
                      </select>
                    </label>
                  ) : null}
                  <label>
                    Título
                    <input required minLength={3} maxLength={60} value={edicao.titulo}
                      onChange={(e) => setEdicao({ ...edicao, titulo: e.target.value })} />
                  </label>
                  <label>
                    Detalhes
                    <textarea required minLength={3} maxLength={400} value={edicao.texto}
                      onChange={(e) => setEdicao({ ...edicao, texto: e.target.value })} />
                  </label>
                  {postAberto.meu && postAberto.tipo === "procura" ? (
                    <SeletorImagensMural
                      itens={edicao.imagens}
                      maximo={MAX_IMAGENS}
                      desabilitado={ocupado}
                      onMudar={(lista) => setEdicao({ ...edicao, imagens: lista, imagensMudaram: true })}
                    />
                  ) : null}
                  {postAberto.meu && (postAberto.tipo === "venda" || postAberto.tipo === "troca") ? (
                    <CamposNegocioMural
                      tipo={postAberto.tipo}
                      valor={edicao.negocio}
                      onMudar={(n) => setEdicao({ ...edicao, negocio: n, negocioMudou: true })}
                      inventario={inventario}
                      catalogo={catalogo}
                      desabilitado={ocupado}
                    />
                  ) : null}
                  <label className="mural-check">
                    <input type="checkbox" checked={edicao.mudarPrazo}
                      onChange={(e) => setEdicao({ ...edicao, mudarPrazo: e.target.checked })} />
                    Mudar a duração (conta a partir de agora)
                  </label>
                  <ConfiguracoesAnuncio
                    config={edicao.config}
                    onMudar={(c) => setEdicao({ ...edicao, config: c })}
                    ehStaff={ehStaff}
                    cargos={cargos}
                    mostrarDuracao={edicao.mudarPrazo}
                  />
                  <div className="acts">
                    <button type="submit" className="btn sm" disabled={ocupado}>Salvar</button>
                    <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => setEdicao(null)}>Cancelar</button>
                  </div>
                </form>
              )}
            </BottomSheet>
            <h1 id="mpostTitle">
              <NarutoText>{postAberto.titulo}</NarutoText>
            </h1>
            <div className="md">
              {conteudo.split(/\n\s*\n/).map((bloco, i) => (
                <p key={i}>{bloco}</p>
              ))}
            </div>
            <DetalheNegocio post={postAberto} />

            {imagens.length > 0 ? (
              <div style={{ marginTop: 22 }}>
                <div className="sec-h">
                  <h2>
                    <NarutoText>Imagens</NarutoText>
                  </h2>
                  <span className="brush" aria-hidden="true" />
                </div>
                <div className={`mpost-gallery${imagens.length === 1 ? " is-single" : ""}`}>
                  {imagens.map((img) => (
                    <button key={img.id} type="button" className="mpost-img-card"
                      onClick={() => setImagemZoom({ nome: img.nome, url: img.url })}>
                      <span className="mpost-img-frame">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={img.url} alt={img.nome} loading="lazy" />
                      </span>
                      <figcaption>{img.nome}</figcaption>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </article>

        <MiniPerfil autor={perfilAberto?.autor ?? null} podeChamar={Boolean(perfilAberto?.podeChamar)}
          onFechar={() => setPerfilAberto(null)} />

        <BottomSheet aberto={Boolean(imagemZoom)} tituloId="h-mural-zoom" onFechar={() => setImagemZoom(null)}>
          {imagemZoom ? (
            <>
              <h2 id="h-mural-zoom" style={{ fontSize: "1.3rem", marginBottom: 10 }}>
                {imagemZoom.nome}
              </h2>
              <div className="mural-zoom">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imagemZoom.url} alt={imagemZoom.nome} />
              </div>
              <div className="acts" style={{ marginTop: 14 }}>
                <button type="button" className="btn" onClick={() => setImagemZoom(null)}>
                  <NarutoText>Fechar</NarutoText>
                </button>
              </div>
            </>
          ) : null}
        </BottomSheet>
      </section>
    );
  }

  return (
    <section id="p-mural">
      <div className="ph">
        <h1>
          <NarutoText>Mural da Vila</NarutoText>
        </h1>
        <p>
          Avisos da staff e dos players, vendas, trocas e procuras entre shinobis.
          Clique em qualquer anúncio para abrir completo.
        </p>
      </div>

      <div className="mm-head">
        <div className="sec-h" style={{ flex: 1, marginBottom: 0 }}>
          <h2>
            <NarutoText>Avisos e anúncios</NarutoText>
          </h2>
          <span className="brush" aria-hidden="true" />
        </div>
        <button type="button" className="btn sm" id="btnNovoAnuncio" aria-haspopup="dialog"
          onClick={() => setFormAberto(true)}>
          <SwIcon name="i-plus" />
          <NarutoText>Novo anúncio</NarutoText>
        </button>
      </div>

      <BottomSheet aberto={formAberto} tituloId="mural-novo-titulo"
        onFechar={() => setFormAberto(false)} variante="modal" className="mural-editor">
        <h2 id="mural-novo-titulo"><NarutoText>Novo anúncio</NarutoText></h2>
        {!autenticado ? (
          <div style={{ display: "grid", gap: 10 }}>
            <p className="note-s">Entre com sua conta do Discord para anunciar no mural.</p>
            <a href="/auth/discord?next=/mural" className="btn sm">
              <NarutoText>Entrar com Discord</NarutoText>
            </a>
          </div>
        ) : (
          <form className="form" onSubmit={handleSubmit} noValidate>
            <label htmlFor="mural-tipo">
              Categoria
              <select id="mural-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPostMural)}>
                {tipos.map(([chave, m]) => (
                  <option key={chave} value={chave}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            {tipo === "aviso" && ehStaff ? (
              <label className="mural-check">
                <input type="checkbox" checked={avisoComoStaff} onChange={(e) => setAvisoComoStaff(e.target.checked)} />
                Publicar em “Avisos da Staff” (com selo STAFF)
              </label>
            ) : null}

            <label htmlFor="mural-titulo">
              Título
              <input id="mural-titulo" maxLength={60} placeholder="Ex.: Vendo Máscara do Corvo" value={titulo}
                aria-invalid={erros.titulo ? "true" : undefined}
                aria-describedby={erros.titulo ? "erro-mural-titulo" : undefined}
                onChange={(e) => {
                  setTitulo(e.target.value);
                  if (erros.titulo) setErros((prev) => ({ ...prev, titulo: undefined }));
                }} />
              {erros.titulo ? (
                <span id="erro-mural-titulo" className="field-err" role="alert">{erros.titulo}</span>
              ) : null}
            </label>

            <label htmlFor="mural-texto">
              Detalhes completos
              <textarea id="mural-texto" rows={4} maxLength={400}
                placeholder="Escreva os detalhes, regras, preço ou como falar com você" value={texto}
                aria-invalid={erros.texto ? "true" : undefined}
                aria-describedby={erros.texto ? "erro-mural-texto" : undefined}
                onChange={(e) => {
                  setTexto(e.target.value);
                  if (erros.texto) setErros((prev) => ({ ...prev, texto: undefined }));
                }} />
              {erros.texto ? (
                <span id="erro-mural-texto" className="field-err" role="alert">{erros.texto}</span>
              ) : null}
            </label>

            {(tipo === "venda" || tipo === "troca") && autenticado ? (
              <CamposNegocioMural tipo={tipo} valor={negocio} onMudar={setNegocio}
                inventario={inventario} catalogo={catalogo} desabilitado={enviando} />
            ) : null}

            {tipo === "procura" ? (
              <SeletorImagensMural itens={imagens} onMudar={setImagens} maximo={MAX_IMAGENS} desabilitado={enviando} />
            ) : null}

            <ConfiguracoesAnuncio config={config} onMudar={setConfig} ehStaff={ehStaff} cargos={cargos} />

            {erros.geral ? <p className="field-err" role="alert">{erros.geral}</p> : null}

            <button className="btn" type="submit" disabled={enviando}>
              <NarutoText>{enviando ? "Publicando..." : "Publicar anúncio"}</NarutoText>
            </button>
            <p className="note-s">
              Os avisos fixados pela staff ficam no topo. O anúncio some sozinho quando a duração acaba.
              Cada player pode ter até 5 anúncios ativos.
            </p>
          </form>
        )}
      </BottomSheet>

      <div className="two form-fechado" id="muralTwo">
        <div className="feed">
          <div className="seg" role="group" aria-label="Filtrar anúncios">
            {FILTROS.map((f) => (
              <button key={f.id} type="button" className="chip" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
                <NarutoText>{f.label}</NarutoText>
              </button>
            ))}
            {ehStaff && !selecionando && posts.length > 0 ? (
              <button type="button" className="chip mural-btn-selecionar" onClick={() => comecarSelecao()}>
                <NarutoText>Selecionar</NarutoText>
              </button>
            ) : null}
          </div>

          {selecionando ? (
            <div className="mural-barra-selecao" role="toolbar" aria-label="Anúncios selecionados">
              <button type="button" className="btn sec sm" onClick={() => setSelecao(null)} disabled={ocupado}>
                ✕ Cancelar
              </button>
              <strong aria-live="polite">
                {idsSelecionados.length} {idsSelecionados.length === 1 ? "selecionado" : "selecionados"}
              </strong>
              <button
                type="button"
                className="btn sec sm"
                disabled={ocupado || postsFiltrados.length === 0}
                onClick={() =>
                  setSelecao((atual) => {
                    const nova = new Set(atual ?? []);
                    for (const p of postsFiltrados) {
                      if (todosVisiveisMarcados) nova.delete(p.id);
                      else nova.add(p.id);
                    }
                    return nova;
                  })
                }
              >
                {todosVisiveisMarcados ? "Desmarcar todos" : "Marcar todos"}
              </button>
              <button
                type="button"
                className="btn sm mural-btn-apagar"
                disabled={ocupado || idsSelecionados.length === 0}
                onClick={apagarSelecionados}
              >
                🗑 Apagar{idsSelecionados.length > 0 ? ` (${idsSelecionados.length})` : ""}
              </button>
            </div>
          ) : null}

          {!autenticado ? (
            <p className="note-s mural-aviso-login">
              Você está vendo só os anúncios públicos.{" "}
              <a href="/auth/discord?next=/mural">Entre com Discord</a> para ver todos e anunciar.
            </p>
          ) : null}

          <div className="board">
            {falhou ? (
              <div className="empty" role="alert">
                <p>O mural está temporariamente indisponível.</p>
                <button type="button" className="btn sm" onClick={() => router.refresh()}>
                  Tentar novamente
                </button>
              </div>
            ) : postsFiltrados.length > 0 ? (
              postsFiltrados.map((post) => (
                <PostMural
                  key={post.id}
                  post={post}
                  onAbrir={(p) => { setPostId(p.id); setEdicao(null); }}
                  selecionando={selecionando}
                  selecionado={selecao?.has(post.id) ?? false}
                  onSelecionar={alternarSelecao}
                  onSegurar={ehStaff ? comecarSelecao : undefined}
                />
              ))
            ) : (
              <div className="empty mural-vazio">
                <b>
                  <NarutoText>Nada por aqui</NarutoText>
                </b>
                Seja o primeiro a anunciar nessa categoria.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
