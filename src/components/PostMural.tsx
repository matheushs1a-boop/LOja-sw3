"use client";

import type { CSSProperties } from "react";
import { NarutoText } from "@/components/NarutoText";
import { TIPOS_MURAL } from "@/lib/format";
import type { PostMuralItem, TipoPostMural } from "@/types";

export interface PostMuralProps {
  post: PostMuralItem;
}

const KANJI_TIPO: Record<TipoPostMural, string> = {
  aviso: "告",
  venda: "売",
  troca: "換",
  procura: "求",
};

export function PostMural({ post }: PostMuralProps) {
  const meta = TIPOS_MURAL[post.tipo];

  return (
    <article className={`note-p${post.fixado ? " pin" : ""}`}>
      <span
        className="stamp-k"
        style={{ "--kc": meta.color } as CSSProperties}
        aria-hidden="true"
      >
        {KANJI_TIPO[post.tipo]}
      </span>
      <div className="who">
        <span className="kind" style={{ "--kc": meta.color } as CSSProperties}>
          <NarutoText>{meta.label}</NarutoText>
        </span>
        {post.fixado ? <span className="pinned">Fixado</span> : null}
        <span>
          {post.autor}, {post.horario}
        </span>
      </div>
      <h3>
        <NarutoText>{post.titulo}</NarutoText>
      </h3>
      <p>{post.texto}</p>
    </article>
  );
}
