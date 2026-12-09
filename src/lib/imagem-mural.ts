"use client";

/**
 * Imagens dos anúncios do mural (Parte 6): compressão no navegador e envio ao
 * bucket "mural-imagens" (migration 0053). O bucket só aceita png/jpg/webp/gif
 * até 2 MB, e a policy só deixa gravar na pasta do próprio jogador.
 */
import { createBrowserSupabase } from "@/lib/supabase/browser";

export const TIPOS_IMAGEM_MURAL = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const LIMITE_BYTES_MURAL = 2 * 1024 * 1024;
const LADO_MAXIMO = 1600;

/** Item do seletor: imagem já salva (path) ou arquivo novo (file). */
export interface ImagemMuralItem {
  chave: string;
  previa: string;
  path?: string;
  file?: Blob;
  extensao?: string;
}

/**
 * Reduz para no máximo 1600 px e converte para WebP. GIF fica como está
 * (converter perderia a animação), mas precisa caber em 2 MB.
 */
export async function comprimirImagemMural(arquivo: File): Promise<{ blob: Blob; extensao: string }> {
  if (!(TIPOS_IMAGEM_MURAL as readonly string[]).includes(arquivo.type)) {
    throw new Error("Use só imagens PNG, JPG, WEBP ou GIF.");
  }
  if (arquivo.type === "image/gif") {
    if (arquivo.size > LIMITE_BYTES_MURAL) throw new Error("GIF muito grande: o limite é 2 MB.");
    return { blob: arquivo, extensao: "gif" };
  }
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  const largura = Math.max(1, Math.round(bitmap.width * escala));
  const altura = Math.max(1, Math.round(bitmap.height * escala));
  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível preparar a imagem.");
  ctx.drawImage(bitmap, 0, 0, largura, altura);
  bitmap.close();
  for (const qualidade of [0.85, 0.72, 0.6]) {
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/webp", qualidade));
    if (blob && blob.size <= LIMITE_BYTES_MURAL) return { blob, extensao: "webp" };
  }
  throw new Error("Imagem muito grande mesmo depois de comprimir (limite 2 MB).");
}

/** Envia os arquivos novos e devolve a lista final de paths, na ordem escolhida. */
export async function enviarImagensMural(usuarioId: string, itens: ImagemMuralItem[]): Promise<string[]> {
  const supabase = createBrowserSupabase();
  if (!supabase) throw new Error("Sem conexão com o armazenamento de imagens.");
  const paths: string[] = [];
  for (const item of itens) {
    if (item.path) {
      paths.push(item.path);
      continue;
    }
    if (!item.file) continue;
    const ext = item.extensao ?? "webp";
    const path = `${usuarioId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("mural-imagens").upload(path, item.file, {
      contentType: ext === "gif" ? "image/gif" : "image/webp",
      cacheControl: "31536000",
      upsert: false,
    });
    if (error) throw new Error("Não foi possível enviar uma das imagens. Tente de novo.");
    paths.push(path);
  }
  return paths;
}

/** Caminho do arquivo dentro do bucket, a partir da URL pública. */
export function pathDaUrlMural(url: string): string | null {
  const marca = "/object/public/mural-imagens/";
  const i = url.indexOf(marca);
  return i < 0 ? null : decodeURIComponent(url.slice(i + marca.length));
}
