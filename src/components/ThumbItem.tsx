"use client";

import { memo, useState, type ReactNode } from "react";

export interface ThumbItemProps {
  src?: string | null;
  alt?: string;
  size?: number;
  className?: string;
  fallback?: ReactNode;
  /** Usa a moldura octogonal chanfrada THUMB.png (.tb > .tb-in + .tb-frame) igual ao loja-sw3.html. */
  moldura?: boolean;
  /** Marca como imagem principal (LCP): carrega imediato e com alta prioridade. */
  priority?: boolean;
}

/**
 * Renderiza a thumb real do item/estilo (de IMAGENS/ e PROMPTS/GOLPES/).
 * Se não houver thumb ou ela falhar ao carregar, exibe o estado claro "Falhando".
 */
export const ThumbItem = memo(function ThumbItem({
  src,
  alt = "",
  size = 64,
  className = "",
  moldura = false,
  priority = false,
  fallback,
}: ThumbItemProps) {
  // Guarda qual src falhou: se a imagem for trocada (sincronização), tenta de novo.
  const [srcFalhou, setSrcFalhou] = useState<string | null>(null);
  const falhou = srcFalhou !== null && srcFalhou === src;
  const setFalhou = (v: boolean) => setSrcFalhou(v ? (src ?? null) : null);

  const miolo =
    !src || falhou ? (
      fallback ?? (
        <span
          className={`thumb-falha ${className}`.trim()}
          role="img"
          aria-label={alt ? `${alt}: imagem indisponível` : "Imagem indisponível"}
          title="Imagem indisponível"
        >
          <span className="thumb-falha-k" aria-hidden="true">
            !
          </span>
          <small>Sem imagem</small>
        </span>
      )
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        width={size}
        height={size}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        className={moldura ? className : `ofuda-thumb-img ${className}`.trim()}
        onError={() => setFalhou(true)}
      />
    );

  if (!moldura) return miolo;

  return (
    <span className="tb" aria-hidden={!alt || undefined}>
      <span className="tb-in">{miolo}</span>
      <span className="tb-frame" aria-hidden="true" />
    </span>
  );
});
