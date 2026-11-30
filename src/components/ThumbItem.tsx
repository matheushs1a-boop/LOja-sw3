"use client";

import { useState } from "react";

export interface ThumbItemProps {
  src?: string | null;
  alt?: string;
  size?: number;
  className?: string;
}

/**
 * Renderiza a thumb real do item/estilo (de IMAGENS/ e PROMPTS/GOLPES/).
 * Se não houver thumb ou ela falhar ao carregar, exibe o estado claro "Falhando".
 */
export function ThumbItem({
  src,
  alt = "",
  size = 64,
  className = "",
}: ThumbItemProps) {
  const [falhou, setFalhou] = useState(false);

  if (!src || falhou) {
    return (
      <span
        className={`thumb-falha ${className}`.trim()}
        role="img"
        aria-label={alt ? `${alt}: imagem falhando` : "Imagem falhando"}
        title="Thumb falhando"
      >
        <span className="thumb-falha-k" aria-hidden="true">
          !
        </span>
        <small>Falhando</small>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={`ofuda-thumb-img ${className}`.trim()}
      onError={() => setFalhou(true)}
    />
  );
}
