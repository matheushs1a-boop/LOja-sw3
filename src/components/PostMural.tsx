"use client";

import type { CSSProperties } from "react";
import { NarutoText } from "@/components/NarutoText";
import { TIPOS_MURAL } from "@/lib/format";
import type { PostMuralItem, TipoPostMural } from "@/types";

export interface PostMuralProps {
  post: PostMuralItem;
  onAbrir?: (post: PostMuralItem) => void;
}

export const KANJI_TIPO_MURAL: Record<TipoPostMural, string> = {
  aviso: "告",
  venda: "売",
  troca: "交",
  procura: "求",
};

export function PostMural({ post, onAbrir }: PostMuralProps) {
  const meta = TIPOS_MURAL[post.tipo];
  const nImgs = post.imagens?.length ?? 0;
  const nArqs = post.arquivos?.length ?? 0;

  return (
    <button
      type="button"
      className={`note-p${post.fixado ? " pin" : ""}`}
      style={{ "--kc": meta.color, textAlign: "left" } as CSSProperties}
      onClick={() => onAbrir?.(post)}
    >
      <div className="note-head">
        <div className="who">
          <span className="kind" style={{ "--kc": meta.color } as CSSProperties}>
            <NarutoText>{meta.label}</NarutoText>
          </span>
          {post.fixado ? <span className="pinned">Fixado</span> : null}
          <span>
            {post.autor} · {post.horario}
          </span>
        </div>
        <span className="stamp-k" aria-hidden="true">
          {KANJI_TIPO_MURAL[post.tipo]}
        </span>
      </div>

      <h3>
        <NarutoText>{post.titulo}</NarutoText>
      </h3>
      <p>{post.texto}</p>

      <div className="note-foot">
        <div className="note-attach-pills">
          {nImgs > 0 ? (
            <span className="note-attach-pill">
              🖼 {nImgs} {nImgs === 1 ? "imagem" : "imagens"}
            </span>
          ) : null}
          {nArqs > 0 ? (
            <span className="note-attach-pill">
              📎 {nArqs} {nArqs === 1 ? "arquivo" : "arquivos"}
            </span>
          ) : null}
        </div>
        <span className="note-open-cta">Abrir aviso completo →</span>
      </div>
    </button>
  );
}
