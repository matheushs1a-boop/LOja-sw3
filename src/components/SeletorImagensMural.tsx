"use client";

import { useEffect, useRef, useState } from "react";
import { comprimirImagemMural, type ImagemMuralItem } from "@/lib/imagem-mural";

/**
 * Até `maximo` imagens: prévia antes de publicar, remover e mudar a ordem
 * (a primeira vira a miniatura do card).
 */
export function SeletorImagensMural({
  itens,
  onMudar,
  maximo = 4,
  desabilitado = false,
}: {
  itens: ImagemMuralItem[];
  onMudar: (itens: ImagemMuralItem[]) => void;
  maximo?: number;
  desabilitado?: boolean;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const criadas = useRef<string[]>([]);

  // Libera as prévias (blob:) quando o componente sai da tela.
  useEffect(() => {
    const lista = criadas.current;
    return () => lista.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const adicionar = async (arquivos: FileList | null) => {
    if (!arquivos?.length) return;
    setErro(null);
    const vagas = maximo - itens.length;
    if (vagas <= 0) return setErro(`No máximo ${maximo} imagens.`);
    setPreparando(true);
    const novos: ImagemMuralItem[] = [];
    try {
      for (const arquivo of Array.from(arquivos).slice(0, vagas)) {
        const { blob, extensao } = await comprimirImagemMural(arquivo);
        const previa = URL.createObjectURL(blob);
        criadas.current.push(previa);
        novos.push({ chave: previa, previa, file: blob, extensao });
      }
      if (arquivos.length > vagas) setErro(`Só cabem mais ${vagas}. As outras ficaram de fora.`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível preparar a imagem.");
    } finally {
      setPreparando(false);
      if (inputRef.current) inputRef.current.value = "";
    }
    if (novos.length) onMudar([...itens, ...novos]);
  };

  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= itens.length) return;
    const copia = [...itens];
    [copia[i], copia[j]] = [copia[j], copia[i]];
    onMudar(copia);
  };

  return (
    <fieldset className="mural-imgs" disabled={desabilitado}>
      <legend>
        Imagens ({itens.length}/{maximo})
      </legend>
      {itens.length > 0 ? (
        <ol className="mural-imgs-lista">
          {itens.map((it, i) => (
            <li key={it.chave}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.previa} alt={`Imagem ${i + 1}`} />
              <div className="mural-imgs-acoes">
                <button type="button" className="btn sec sm" onClick={() => mover(i, -1)} disabled={i === 0}
                  aria-label={`Mover imagem ${i + 1} para antes`}>
                  ←
                </button>
                <button type="button" className="btn sec sm" onClick={() => mover(i, 1)} disabled={i === itens.length - 1}
                  aria-label={`Mover imagem ${i + 1} para depois`}>
                  →
                </button>
                <button type="button" className="btn sec sm" onClick={() => onMudar(itens.filter((_, k) => k !== i))}
                  aria-label={`Remover imagem ${i + 1}`}>
                  ✕
                </button>
              </div>
              {i === 0 ? <small>Capa</small> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {itens.length < maximo ? (
        <label className="btn sec sm mural-imgs-add">
          {preparando ? "Preparando…" : "+ Adicionar imagens"}
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            hidden
            onChange={(e) => void adicionar(e.target.files)}
          />
        </label>
      ) : null}
      <p className="note-s">PNG, JPG, WEBP ou GIF. Até 2 MB cada (as fotos são reduzidas automaticamente).</p>
      {erro ? <p className="field-err" role="alert">{erro}</p> : null}
    </fieldset>
  );
}
