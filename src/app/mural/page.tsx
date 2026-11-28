"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useApp } from "@/context/AppContext";
import { PostMural } from "@/components/PostMural";
import { TIPOS_MURAL } from "@/lib/format";
import type { TipoPostMural } from "@/types";

type FiltroMural = "todos" | TipoPostMural;

export default function MuralPage() {
  const { posts, isAdmin, criarPostMural } = useApp();
  const [tipo, setTipo] = useState<TipoPostMural>(isAdmin ? "aviso" : "venda");
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<FiltroMural>("todos");
  const [erros, setErros] = useState<{ titulo?: string; texto?: string }>({});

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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const proximosErros: { titulo?: string; texto?: string } = {};
    if (!titulo.trim()) {
      proximosErros.titulo = "Dê um título ao anúncio.";
    }
    if (!texto.trim()) {
      proximosErros.texto = "Escreva os detalhes do anúncio.";
    }

    if (proximosErros.titulo || proximosErros.texto) {
      setErros(proximosErros);
      return;
    }

    setErros({});
    criarPostMural({ tipo, titulo, texto });
    setTitulo("");
    setTexto("");
    setFiltro("todos");
  };

  return (
    <section>
      <div className="ph">
        <h1>Mural</h1>
        <p>Avisos da staff e anúncios de venda e troca entre jogadores.</p>
      </div>

      <div className="two">
        <div className="panel">
          <h2>Novo anúncio</h2>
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
                <span id="erro-mural-titulo" className="field-err" role="alert">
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
                aria-describedby={erros.texto ? "erro-mural-texto" : undefined}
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

            <button className="btn" type="submit">
              Publicar anúncio
            </button>
            <p className="note-s">
              A definir: anúncios de jogadores passam por aprovação da staff?
            </p>
          </form>
        </div>

        <div className="panel">
          <div className="seg" role="group" aria-label="Filtrar anúncios">
            <button
              type="button"
              className="chip"
              aria-pressed={filtro === "todos"}
              onClick={() => setFiltro("todos")}
            >
              Todos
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
                {meta.label}
              </button>
            ))}
          </div>

          <div style={{ marginTop: 8 }}>
            {postsFiltrados.length > 0 ? (
              postsFiltrados.map((post) => (
                <PostMural key={post.id} post={post} />
              ))
            ) : (
              <div className="empty">
                <b>Nada por aqui</b>
                Seja o primeiro a anunciar nessa categoria.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
