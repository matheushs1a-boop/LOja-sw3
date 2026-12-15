import { Fragment, memo } from "react";

const MARCAS: Record<string, string> = {
  "\u0301": "´",
  "\u0302": "^",
  "\u0303": "˜",
  "\u0300": "`",
  "\u0327": "¸",
  "\u0304": "¯", // mácron de Ryō
};

const ACENTO_RE = /[À-ſ]/;

/**
 * A fonte Ninja Naruto (public/fontes/njnaruto.ttf) só tem glifos ASCII.
 * Igual ao nt() de loja-sw3.html: mantém o texto original acessível para
 * leitores de tela e desenha acentos de forma nítida sobre o glifo base,
 * preservando quebra de linha sem partir palavras acentuadas (.nt-w).
 */
export const NarutoText = memo(function NarutoText({ children }: { children: string }) {
  const s = String(children ?? "");
  if (!ACENTO_RE.test(s)) return <>{s}</>;

  const partes = s.split(/(\s+)/);
  return (
    <>
      <span className="sr">{s}</span>
      <span className="nt-vis" aria-hidden="true">
        {partes.map((parte, pIdx) => {
          if (!parte || /^\s+$/.test(parte) || !ACENTO_RE.test(parte)) {
            return <Fragment key={pIdx}>{parte}</Fragment>;
          }
          const chars = Array.from(parte);
          return (
            <span key={pIdx} className="nt-w">
              {chars.map((ch, idx) => {
                const n = ch.normalize("NFD");
                if (n.length === 1) return <Fragment key={idx}>{ch}</Fragment>;
                const base = n[0];
                let marca: string | undefined;
                for (let i = 1; i < n.length; i++) {
                  const m = MARCAS[n[i]];
                  if (m) {
                    marca = m;
                    break;
                  }
                }
                if (!marca) return <Fragment key={idx}>{base}</Fragment>;
                const up =
                  base === "i" || base === "I" || base === "l" || base === "L"
                    ? " up"
                    : "";
                return (
                  <span key={idx} className={`dk${up}`} data-m={marca}>
                    {base}
                  </span>
                );
              })}
            </span>
          );
        })}
      </span>
    </>
  );
});
