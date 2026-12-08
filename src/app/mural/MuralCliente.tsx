"use client";

import { Sons } from "@/lib/sons";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apagarMural, editarMural, fixarMural } from "./actions";
import type { CSSProperties, FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { BottomSheet } from "@/components/BottomSheet";
import { SwIcon } from "@/components/Icons";
import { KANJI_TIPO_MURAL, PostMural } from "@/components/PostMural";
import { NarutoText } from "@/components/NarutoText";
import { TIPOS_MURAL } from "@/lib/format";
import type { PostMuralItem, TipoPostMural } from "@/types";

type FiltroMural = "todos" | TipoPostMural;

export function MuralCliente({ posts, falhou }: { posts: PostMuralItem[]; falhou: boolean }) {
  const router = useRouter();
  const { isAdmin, autenticado, criarPostMural, mostrarToast } = useApp();
  const [tipo, setTipo] = useState<TipoPostMural>(isAdmin ? "aviso" : "venda");
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<FiltroMural>("todos");
  const [formAberto, setFormAberto] = useState(false);
  const [postId, setPostId] = useState<string | null>(null);
  const postAberto = posts.find((post) => post.id === postId);
  const [edicao, setEdicao] = useState<Pick<PostMuralItem, "tipo" | "titulo" | "texto"> | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [imagemZoom, setImagemZoom] = useState<{ nome: string; url: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<{
    titulo?: string;
    texto?: string;
    geral?: string;
  }>({});

  const tiposPermitidos = useMemo(
    () =>
      (
        Object.entries(TIPOS_MURAL) as [
          TipoPostMural,
          { label: string; color: string },
        ][]
      ).filter(([k]) => k !== "aviso" || isAdmin),
    [isAdmin],
  );

  useEffect(() => {
    if (!isAdmin && tipo === "aviso") {
      setTipo("venda");
    }
  }, [isAdmin, tipo]);

  const postsFiltrados = useMemo(
    () => posts.filter((p) => filtro === "todos" || p.tipo === filtro),
    [filtro, posts],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const proximosErros: { titulo?: string; texto?: string } = {};
    if (titulo.trim().length < 3) {
      proximosErros.titulo = "O título precisa ter pelo menos 3 caracteres.";
    }
    if (texto.trim().length < 3) {
      proximosErros.texto = "Os detalhes precisam ter pelo menos 3 caracteres.";
    }

    if (proximosErros.titulo || proximosErros.texto) {
      Sons.tocar("ui_erro"); // validação ao tentar enviar
      setErros(proximosErros);
      return;
    }

    setErros({});
    setEnviando(true);
    try {
      const res = await criarPostMural({ tipo, titulo, texto });
      if (!res.ok) {
        Sons.tocar("ui_erro");
        setErros({ geral: res.erro ?? "Não foi possível publicar." });
        return;
      }
      Sons.tocar("ninja_shuriken_lancar"); // anúncio publicado no mural
      setTitulo("");
      setTexto("");
      setFiltro("todos");
      setFormAberto(false);
    } catch {
      Sons.tocar("ui_erro");
      setErros({ geral: "Não foi possível falar com o servidor. Confira sua conexão e tente de novo." });
    } finally {
      setEnviando(false);
    }
  };

  const excluir = async (post: PostMuralItem) => {
    if (!window.confirm(`Apagar “${post.titulo}” do mural?`)) return;
    setOcupado(true);
    try {
      const res = await apagarMural({ id: post.id, moderar: isAdmin && !post.meu });
      if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
      setPostId(null);
      setEdicao(null);
      mostrarToast("Anúncio apagado do mural.");
      router.refresh();
    } catch {
      mostrarToast("Não foi possível falar com o servidor. Confira sua conexão e tente de novo.", { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const salvarEdicao = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !postAberto || !edicao) return;
    setOcupado(true);
    try {
      const res = await editarMural({ id: postAberto.id, ...edicao });
      if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
      setEdicao(null);
      mostrarToast("Anúncio atualizado.");
      router.refresh();
    } catch {
      mostrarToast("Não foi possível falar com o servidor. Confira sua conexão e tente de novo.", { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  const alternarFixado = async (post: PostMuralItem) => {
    if (!isAdmin) return;
    setOcupado(true);
    try {
      const novoEstado = !post.fixado;
      const res = await fixarMural({ id: post.id, fixado: novoEstado });
      if (!res.ok) return mostrarToast(res.mensagem, { erro: true });
      if (novoEstado) Sons.tocar("ninja_kunai_impacto"); // cravado no topo do mural
      mostrarToast(novoEstado ? "Anúncio fixado no topo." : "Anúncio desafixado.");
      router.refresh();
    } catch {
      mostrarToast("Não foi possível falar com o servidor. Confira sua conexão e tente de novo.", { erro: true });
    } finally {
      setOcupado(false);
    }
  };

  if (postAberto) {
    const meta = TIPOS_MURAL[postAberto.tipo];
    const conteudo = postAberto.textoCompleto || postAberto.texto;
    const imagens = postAberto.imagens ?? [];
    const arquivos = postAberto.arquivos ?? [];

    return (
      <section aria-labelledby="mpostTitle">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 16,
          }}
        >
          <button
            type="button"
            className="btn sec sm"
            onClick={() => { setPostId(null); setEdicao(null); }}
          >
            <SwIcon name="i-back" />
            <NarutoText>Voltar para o mural</NarutoText>
          </button>
          <div className="acts">
            {isAdmin && (
              <>
                <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => void alternarFixado(postAberto)}>
                  {postAberto.fixado ? "Desafixar" : "Fixar no topo"}
                </button>
                <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => {
                  const { tipo, titulo, texto } = postAberto;
                  setEdicao({ tipo, titulo, texto });
                }}>
                  Editar anúncio
                </button>
              </>
            )}
            {(isAdmin || postAberto.meu) && (
              <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => void excluir(postAberto)}>
                Apagar anúncio
              </button>
            )}
          </div>
        </div>

        <article
          className="mpost-card"
          style={{ "--kc": meta.color } as CSSProperties}
        >
          <header className="mpost-banner">
            <div className="who">
              <span
                className="kind"
                style={{ "--kc": "#2B1505" } as CSSProperties}
              >
                <NarutoText>{meta.label}</NarutoText>
              </span>
              {postAberto.fixado ? (
                <span
                  className="kind"
                  style={{ "--kc": "var(--espiral)", color: "#2B1505" } as CSSProperties}
                >
                  <NarutoText>Fixado</NarutoText>
                </span>
              ) : null}
              <span>
                Publicado por <strong>{postAberto.autor}</strong> ·{" "}
                {postAberto.horario}
              </span>
            </div>
            <span className="mpost-kanji" aria-hidden="true">
              {KANJI_TIPO_MURAL[postAberto.tipo]}
            </span>
          </header>

          <div className="mpost-body">
            {isAdmin && edicao && (
              <form className="form" onSubmit={salvarEdicao}>
                <label>
                  Tipo
                  <select value={edicao.tipo} onChange={(e) => setEdicao({ ...edicao, tipo: e.target.value as TipoPostMural })}>
                    {tiposPermitidos.map(([chave, meta]) => <option key={chave} value={chave}>{meta.label}</option>)}
                  </select>
                </label>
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
                <div className="acts">
                  <button type="submit" className="btn sm" disabled={ocupado}>Salvar anúncio</button>
                  <button type="button" className="btn sec sm" disabled={ocupado} onClick={() => setEdicao(null)}>Cancelar</button>
                </div>
              </form>
            )}
            <h1 id="mpostTitle">
              <NarutoText>{postAberto.titulo}</NarutoText>
            </h1>
            <div className="md">
              {conteudo.split(/\n\s*\n/).map((bloco, i) => (
                <p key={i}>{bloco}</p>
              ))}
            </div>

            {imagens.length > 0 ? (
              <div style={{ marginTop: 22 }}>
                <div className="sec-h">
                  <h2>
                    <NarutoText>Imagens</NarutoText>
                  </h2>
                  <span className="brush" aria-hidden="true" />
                </div>
                <div
                  className={`mpost-gallery${imagens.length === 1 ? " is-single" : ""}`}
                >
                  {imagens.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      className="mpost-img-card"
                      onClick={() => setImagemZoom({ nome: img.nome, url: img.url })}
                    >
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

            {arquivos.length > 0 ? (
              <div style={{ marginTop: 22 }}>
                <div className="sec-h">
                  <h2>
                    <NarutoText>Arquivos</NarutoText>
                  </h2>
                  <span className="brush" aria-hidden="true" />
                </div>
                <div className="mpost-files">
                  {arquivos.map((arq) => (
                    <div key={arq.id} className="mpost-file-row">
                      <div className="mpost-file-info">
                        <span className="mpost-ext">
                          {(arq.nome.split(".").pop() || "ARQ").toUpperCase()}
                        </span>
                        <div>
                          <strong>{arq.nome}</strong>
                          {arq.tamanho ? (
                            <small style={{ display: "block", color: "var(--text-3)" }}>
                              {arq.tamanho}
                            </small>
                          ) : null}
                        </div>
                      </div>
                      <a
                        href={arq.url}
                        download={arq.nome}
                        className="btn sec sm"
                      >
                        <NarutoText>Baixar</NarutoText>
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </article>

        <BottomSheet
          aberto={Boolean(imagemZoom)}
          tituloId="h-mural-zoom"
          onFechar={() => setImagemZoom(null)}
        >
          {imagemZoom ? (
            <>
              <h2 id="h-mural-zoom" style={{ fontSize: "1.3rem", marginBottom: 10 }}>
                {imagemZoom.nome}
              </h2>
              <div style={{ border: "3px solid var(--ol)", borderRadius: 12, overflow: "hidden", background: "#140b07" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagemZoom.url}
                  alt={imagemZoom.nome}
                  style={{ width: "100%", maxHeight: "70vh", objectFit: "contain", display: "block" }}
                />
              </div>
              <div className="acts" style={{ marginTop: 14 }}>
                <a href={imagemZoom.url} download={imagemZoom.nome} className="btn sec">
                  <NarutoText>Baixar imagem</NarutoText>
                </a>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setImagemZoom(null)}
                >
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
          Avisos oficiais da staff e anúncios de venda, troca e procura entre
          shinobis. Clique em qualquer aviso para abrir completo.
        </p>
      </div>

      <div className="mm-head">
        <div className="sec-h" style={{ flex: 1, marginBottom: 0 }}>
          <h2>
            <NarutoText>Avisos e anúncios</NarutoText>
          </h2>
          <span className="brush" aria-hidden="true" />
        </div>
        <button
          type="button"
          className="btn sm"
          id="btnNovoAnuncio"
          aria-expanded={formAberto}
          aria-controls="muralFormPanel"
          onClick={() => setFormAberto((v) => !v)}
        >
          <SwIcon name="i-plus" />
          <NarutoText>{formAberto ? "Fechar formulário" : "Novo anúncio"}</NarutoText>
        </button>
      </div>

      <div className={`two${formAberto ? "" : " form-fechado"}`} id="muralTwo">
        <div className="panel" id="muralFormPanel" hidden={!formAberto}>
          <div className="panel-head-x">
            <h2>
              <NarutoText>Novo anúncio</NarutoText>
            </h2>
            <button
              type="button"
              className="btn sec sm"
              aria-label="Fechar formulário de novo anúncio"
              onClick={() => setFormAberto(false)}
            >
              <SwIcon name="i-x" />
            </button>
          </div>
          {!autenticado ? (
            <div style={{ display: "grid", gap: 10 }}>
              <p className="note-s">
                Entre com sua conta do Discord para anunciar no mural.
              </p>
              <a href="/auth/discord?next=/mural" className="btn sm">
                <NarutoText>Entrar com Discord</NarutoText>
              </a>
            </div>
          ) : (
            <form className="form" onSubmit={handleSubmit} noValidate>
              <label htmlFor="mural-tipo">
                Tipo
                <select
                  id="mural-tipo"
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as TipoPostMural)}
                >
                  {tiposPermitidos.map(([chave, meta]) => (
                    <option key={chave} value={chave}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </label>

              <label htmlFor="mural-titulo">
                Título
                <input
                  id="mural-titulo"
                  maxLength={60}
                  placeholder="Ex.: Vendo Máscara do Corvo"
                  value={titulo}
                  aria-invalid={erros.titulo ? "true" : undefined}
                  aria-describedby={
                    erros.titulo ? "erro-mural-titulo" : undefined
                  }
                  onChange={(e) => {
                    setTitulo(e.target.value);
                    if (erros.titulo) {
                      setErros((prev) => ({ ...prev, titulo: undefined }));
                    }
                  }}
                />
                {erros.titulo ? (
                  <span
                    id="erro-mural-titulo"
                    className="field-err"
                    role="alert"
                  >
                    {erros.titulo}
                  </span>
                ) : null}
              </label>

              <label htmlFor="mural-texto">
                Detalhes completos
                <textarea
                  id="mural-texto"
                  rows={4}
                  maxLength={400}
                  placeholder="Escreva os detalhes, regras, preço ou como falar com você"
                  value={texto}
                  aria-invalid={erros.texto ? "true" : undefined}
                  aria-describedby={
                    erros.texto ? "erro-mural-texto" : undefined
                  }
                  onChange={(e) => {
                    setTexto(e.target.value);
                    if (erros.texto) {
                      setErros((prev) => ({ ...prev, texto: undefined }));
                    }
                  }}
                />
                {erros.texto ? (
                  <span id="erro-mural-texto" className="field-err" role="alert">
                    {erros.texto}
                  </span>
                ) : null}
              </label>

              {erros.geral ? (
                <p className="field-err" role="alert">
                  {erros.geral}
                </p>
              ) : null}

              <button className="btn" type="submit" disabled={enviando}>
                <NarutoText>
                  {enviando ? "Publicando..." : "Publicar anúncio"}
                </NarutoText>
              </button>
              <p className="note-s">
                Os avisos fixados pela staff ficam no topo do quadro. Limite de 5 publicações por hora.
              </p>
            </form>
          )}
        </div>

        <div className="feed">
          <div className="seg" role="group" aria-label="Filtrar anúncios">
            <button
              type="button"
              className="chip"
              aria-pressed={filtro === "todos"}
              onClick={() => setFiltro("todos")}
            >
              <NarutoText>Todos</NarutoText>
            </button>
            {(
              Object.entries(TIPOS_MURAL) as [
                TipoPostMural,
                { label: string; color: string },
              ][]
            ).map(([chave, meta]) => (
              <button
                key={chave}
                type="button"
                className="chip"
                aria-pressed={filtro === chave}
                onClick={() => setFiltro(chave)}
              >
                <NarutoText>{meta.label}</NarutoText>
              </button>
            ))}
          </div>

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
                />
              ))
            ) : (
              <div className="empty" style={{ color: "#FFF1CD", gridColumn: "1 / -1" }}>
                <b style={{ color: "#FFF1CD" }}>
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
