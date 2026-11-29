"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { PostMural } from "@/components/PostMural";
import { NarutoText } from "@/components/NarutoText";
import { TIPOS_MURAL } from "@/lib/format";
import type { TipoPostMural } from "@/types";

type FiltroMural = "todos" | TipoPostMural;

export default function MuralPage() {
  const { posts, isAdmin, autenticado, modoSupabase, criarPostMural } =
    useApp();
  const [tipo, setTipo] = useState<TipoPostMural>(isAdmin ? "aviso" : "venda");
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<FiltroMural>("todos");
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
      setErros(proximosErros);
      return;
    }

    setErros({});
    setEnviando(true);
    try {
      const res = await criarPostMural({ tipo, titulo, texto });
      if (!res.ok) {
        setErros({ geral: res.erro ?? "Não foi possível publicar." });
        return;
      }
      setTitulo("");
      setTexto("");
      setFiltro("todos");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section>
      <div className="ph">
        <h1>
          <NarutoText>Mural</NarutoText>
        </h1>
        <p>Avisos da staff e anúncios de venda e troca entre jogadores.</p>
      </div>

      <div className="two">
        <div className="panel">
          <h2>
            <NarutoText>Novo anúncio</NarutoText>
          </h2>
          {modoSupabase && !autenticado ? (
            <div style={{ display: "grid", gap: 10 }}>
              <p className="note-s">
                Entre com sua conta do Discord para anunciar no mural.
              </p>
              <a href="/auth/login" className="btn sm">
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
                Detalhes
                <textarea
                  id="mural-texto"
                  rows={4}
                  maxLength={400}
                  placeholder="Preço, o que você aceita em troca, como falar com você"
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
                Limite de 5 publicações por hora. Avisos são exclusivos da staff.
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
            {postsFiltrados.length > 0 ? (
              postsFiltrados.map((post) => (
                <PostMural key={post.id} post={post} />
              ))
            ) : (
              <div className="empty" style={{ color: "#FFF1CD" }}>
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
