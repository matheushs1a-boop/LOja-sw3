/**
 * Comprime uma imagem no navegador antes do envio ao Storage (o egress do Storage conta na
 * cota do Supabase). PNG/JPG/WebP viram WebP com no máximo `ladoMax` px no maior lado.
 * GIF (pode ser animado) e vídeo ficam como estão. Se a conversão falhar ou não ficar
 * menor, devolve o arquivo original: comprimir nunca impede um envio.
 */
export async function comprimirImagem(arquivo: File, ladoMax = 1280, qualidade = 0.86): Promise<File> {
  if (!/^image\/(png|jpeg|webp)$/.test(arquivo.type) || typeof createImageBitmap !== "function") return arquivo;
  try {
    const bmp = await createImageBitmap(arquivo);
    const escala = Math.min(1, ladoMax / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * escala));
    const h = Math.max(1, Math.round(bmp.height * escala));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    if (!ctx) return arquivo;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/webp", qualidade));
    if (!blob || blob.type !== "image/webp" || blob.size >= arquivo.size) return arquivo;
    const nome = arquivo.name.replace(/\.[^.]+$/, "") || "imagem";
    return new File([blob], `${nome}.webp`, { type: "image/webp" });
  } catch {
    return arquivo;
  }
}
