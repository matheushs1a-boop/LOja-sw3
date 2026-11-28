"use client";

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useStore } from "@/context/StoreContext";
import { MURAL_KINDS } from "@/lib/format";
import type { MuralKind } from "@/types/sw3";

type MuralFilter = "todos" | MuralKind;

export function MuralView() {
  const { posts, isAdmin, createMuralPost } = useStore();
  const [tipo, setTipo] = useState<MuralKind>(isAdmin ? "aviso" : "venda");
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<MuralFilter>("todos");

  const allowedKinds = useMemo(
    () =>
      (Object.entries(MURAL_KINDS) as [MuralKind, { label: string; color: string }][]).filter(
        ([k]) => k !== "aviso" || isAdmin,
      ),
    [isAdmin],
  );

  useEffect(() => {
    if (!isAdmin && tipo === "aviso") {
      setTipo("venda");
    }
  }, [isAdmin, tipo]);

  const filteredPosts = useMemo(
    () => posts.filter((p) => filtro === "todos" || p.tipo === filtro),
    [filtro, posts],
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (createMuralPost({ tipo, titulo, texto })) {
      setTitulo("");
      setTexto("");
      setFiltro("todos");
    }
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
          <form className="form" onSubmit={handleSubmit}>
            <label>
              Tipo
              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value as MuralKind)}
              >
                {allowedKinds.map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Título
              <input
                maxLength={60}
                placeholder="Ex.: Vendo Máscara do Corvo"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
              />
            </label>

            <label>
              Detalhes
              <textarea
                rows={4}
                maxLength={400}
                placeholder="Preço, o que você aceita em troca, como falar com você"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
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
              Object.entries(MURAL_KINDS) as [
                MuralKind,
                { label: string; color: string },
              ][]
            ).map(([key, meta]) => (
              <button
                key={key}
                type="button"
                className="chip"
                aria-pressed={filtro === key}
                onClick={() => setFiltro(key)}
              >
                {meta.label}
              </button>
            ))}
          </div>

          <div style={{ marginTop: 8 }}>
            {filteredPosts.length > 0 ? (
              filteredPosts.map((post) => (
                <article className="post" key={post.id}>
                  <div className="who">
                    <span
                      className="kind"
                      style={
                        { "--kc": MURAL_KINDS[post.tipo].color } as CSSProperties
                      }
                    >
                      {MURAL_KINDS[post.tipo].label}
                    </span>
                    {post.fixado ? <span className="pinned">Fixado</span> : null}
                    <span>
                      {post.autor}, {post.horario}
                    </span>
                  </div>
                  <h3>{post.titulo}</h3>
                  <p>{post.texto}</p>
                </article>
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
