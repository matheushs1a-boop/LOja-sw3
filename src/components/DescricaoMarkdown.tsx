import type { ReactNode } from "react";
import { NarutoText } from "@/components/NarutoText";
import type { CorNotaItem } from "@/types";

// Descrição longa com a formatação da loja (títulos ##, listas, **negrito**, *itálico*, links https)
// e as cores das notas. Usado pela página do item das duas lojas (S Ryō e Ryō).

export const COR_NOTA: Record<CorNotaItem, string> = {
  verde: "#177A43",
  azul: "#2862C2",
  roxo: "#6B3FA0",
  dourado: "#8A6510",
  vermelho: "#C8322C",
  cinza: "#6B6670",
};

function renderInlineMarkdown(linha: string): ReactNode[] {
  const tokens = linha.split(
    /(\[[^\]]+\]\(https:\/\/[^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/g,
  );
  return tokens.map((tok, i) => {
    const linkMatch = tok.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          {linkMatch[1]}
        </a>
      );
    }
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return <strong key={i}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return <em key={i}>{tok.slice(1, -1)}</em>;
    }
    return <span key={i}>{tok}</span>;
  });
}

export function DescricaoMarkdown({ texto }: { texto: string }) {
  const blocos = texto.trim().split(/\n\s*\n/);
  return (
    <div className="md md-body">
      {blocos.map((bloco, idx) => {
        const linhas = bloco
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        if (linhas.length === 0) return null;

        if (linhas.length === 1 && /^#{1,3}\s+/.test(linhas[0])) {
          const title = linhas[0].replace(/^#{1,3}\s+/, "");
          return (
            <h3 key={idx}>
              <NarutoText>{title}</NarutoText>
            </h3>
          );
        }

        if (linhas.every((l) => /^[-*]\s+/.test(l))) {
          return (
            <ul key={idx}>
              {linhas.map((l, li) => (
                <li key={li}>{renderInlineMarkdown(l.replace(/^[-*]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }

        if (linhas.every((l) => /^\d+[.)]\s+/.test(l))) {
          return (
            <ol key={idx}>
              {linhas.map((l, li) => (
                <li key={li}>{renderInlineMarkdown(l.replace(/^\d+[.)]\s+/, ""))}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={idx}>
            {linhas.map((l, li) => (
              <span key={li}>
                {li > 0 ? <br /> : null}
                {renderInlineMarkdown(l)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

