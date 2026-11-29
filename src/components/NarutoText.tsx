const MARCAS: Record<string, string> = {
  "\u0303": "~",
  "\u0302": "^",
  "\u0300": "`",
  "\u0301": "´",
  "\u0327": "¸",
  "\u0304": "¯",
};

export interface NarutoTextProps {
  children: string;
}

/**
 * Desenha acentos ausentes na fonte Ninja Naruto usando os próprios sinais da fonte
 * (~ ^ ` ' e vírgula), preservando o texto real em .sr-only para leitores de tela e SEO.
 */
export function NarutoText({ children }: NarutoTextProps) {
  if (!/[À-ſ]/.test(children)) return <>{children}</>;

  return (
    <>
      <span className="sr-only">{children}</span>
      <span aria-hidden="true" className="select-none">
        {Array.from(children).map((ch, i) => {
          const d = ch.normalize("NFD");
          const m = d.length > 1 ? MARCAS[d[1]] : undefined;
          if (!m) return ch;
          const base = d[0];
          const maiuscula = base !== base.toLowerCase();
          return (
            <span key={i} className={maiuscula ? "dk up" : "dk"} data-m={m}>
              {base}
            </span>
          );
        })}
      </span>
    </>
  );
}
