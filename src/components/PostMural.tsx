"use client";

import type { CSSProperties } from "react";
import { TIPOS_MURAL } from "@/lib/format";
import type { PostMuralItem } from "@/types";

export interface PostMuralProps {
  post: PostMuralItem;
}

export function PostMural({ post }: PostMuralProps) {
  const meta = TIPOS_MURAL[post.tipo];

  return (
    <article className="post">
      <div className="who">
        <span className="kind" style={{ "--kc": meta.color } as CSSProperties}>
          {meta.label}
        </span>
        {post.fixado ? <span className="pinned">Fixado</span> : null}
        <span>
          {post.autor}, {post.horario}
        </span>
      </div>
      <h3>{post.titulo}</h3>
      <p>{post.texto}</p>
    </article>
  );
}
