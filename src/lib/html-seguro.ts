/**
 * Filtro de HTML por lista permitida para as descrições dos golpes
 * (public/estilos/*.json, extraídas do bot). Mantém só tags de formatação e o
 * atributo `class`; qualquer outra tag vira texto escapado e qualquer outro
 * atributo (on*, href, style…) é descartado.
 */
const TAGS_PERMITIDAS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "s", "code", "pre",
  "h3", "h4", "h5", "ul", "ol", "li", "blockquote", "span", "small",
]);

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function htmlFormatacaoSegura(html: string): string {
  return html.replace(/<[^>]*>?/g, (tag) => {
    const m = /^<\s*(\/?)\s*([a-zA-Z0-9]+)([^>]*)>$/.exec(tag);
    if (!m) return escapar(tag);
    const [, fecha, nomeBruto, resto] = m;
    const nome = nomeBruto.toLowerCase();
    if (!TAGS_PERMITIDAS.has(nome)) return escapar(tag);
    if (fecha) return `</${nome}>`;
    const classe = /\sclass\s*=\s*"([\w\s-]*)"/i.exec(resto)?.[1];
    return classe ? `<${nome} class="${classe}">` : `<${nome}>`;
  });
}
