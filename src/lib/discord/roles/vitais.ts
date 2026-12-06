export function interpretarCargoDeVitais(nome: string) {
  const numeros = nome.match(/(\d+(?:[.,]\d+)*\s*k?)\s*(?:HP\b|:heart:|❤️?)\s*[/|]\s*(\d+(?:[.,]\d+)*\s*k?)\s*(?:(?:chakra|ck)\b|:cyclone:|🌀)/i);
  if (!numeros) return null;
  const valor = (texto: string) => {
    const limpo = texto.toLowerCase().replace(/\s/g, "");
    if (limpo.endsWith("k")) return Math.round(Number(limpo.slice(0, -1).replace(",", ".")) * 1000);
    if (/^\d{1,3}(?:[.,]\d{3})+$/.test(limpo)) return Number(limpo.replace(/[.,]/g, ""));
    return /^\d+$/.test(limpo) ? Number(limpo) : NaN;
  };
  const hp = valor(numeros[1]);
  const chakra = valor(numeros[2]);
  return Number.isSafeInteger(hp) && hp > 0 && Number.isSafeInteger(chakra) && chakra >= 0
    ? { hp, chakra }
    : null;
}
