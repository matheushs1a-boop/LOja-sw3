"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { CardItemGargantaTeste, type GargantaItemTeste } from "@/components/garganta-teste/CardItemGargantaTeste";
import { CATEGORIAS } from "@/lib/format";
import { EFEITO_TEXTO_META } from "@/lib/garganta";
import { tocar } from "@/lib/sons-teste";
import type { GargantaEfeitoTexto, Raridade } from "@/types";

const CATEGORIAS_GARGANTA = ["Mercado Negro", ...CATEGORIAS] as const;

/**
 * Converte a imagem escolhida para WebP e redimensiona para no máximo 800×800 no navegador
 * antes de enviar ao Supabase Storage (em modo teste gera data URL WebP local).
 */
async function converterParaWebp(file: File): Promise<{ dataUrl: string; kb: number; largura: number; altura: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      URL.revokeObjectURL(url);
      resolve(el);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler a imagem."));
    };
    el.src = url;
  });

  const MAX = 800;
  const escala = Math.min(1, MAX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 400) * escala));
  const h = Math.max(1, Math.round((img.naturalHeight || 400) * escala));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível.");
  ctx.drawImage(img, 0, 0, w, h);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Falha ao converter para WebP."))),
      "image/webp",
      0.84,
    );
  });

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Falha ao gerar prévia WebP."));
    reader.readAsDataURL(blob);
  });

  return {
    dataUrl,
    kb: Math.max(1, Math.round(blob.size / 1024)),
    largura: w,
    altura: h,
  };
}

function isoParaInputLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface EditorItemGargantaTesteProps {
  itemInicial: GargantaItemTeste | null;
  duplicando?: boolean;
  onFechar: () => void;
  onSalvar: (dados: Omit<GargantaItemTeste, "id" | "ordem"> & { id?: number }) => void;
}

export function EditorItemGargantaTeste({
  itemInicial,
  duplicando = false,
  onFechar,
  onSalvar,
}: EditorItemGargantaTesteProps) {
  const [nome, setNome] = useState(
    itemInicial ? (duplicando ? `${itemInicial.nome} (cópia)` : itemInicial.nome) : "",
  );
  const [descricao, setDescricao] = useState(itemInicial?.descricao ?? "");
  const [categoria, setCategoria] = useState(itemInicial?.categoria ?? "Mercado Negro");
  const [raridade, setRaridade] = useState<Raridade>(itemInicial?.raridade ?? "epico");
  const [efeitoTexto, setEfeitoTexto] = useState<GargantaEfeitoTexto>(itemInicial?.efeitoTexto ?? "borrado");

  const [precoSryo, setPrecoSryo] = useState(
    itemInicial
      ? String(itemInicial.moeda === "sryo" ? itemInicial.preco : 0)
      : "666",
  );
  const [precoStoken, setPrecoStoken] = useState(
    itemInicial
      ? String(itemInicial.moeda === "stoken" ? itemInicial.preco : (itemInicial.precoStoken ?? 0))
      : "0",
  );
  const [estoqueIlimitado, setEstoqueIlimitado] = useState(itemInicial ? itemInicial.estoque === null : false);
  const [estoque, setEstoque] = useState(
    itemInicial && itemInicial.estoque !== null ? String(itemInicial.estoque) : "3",
  );
  const [limitePorJogador, setLimitePorJogador] = useState(
    itemInicial?.limitePorJogador ? String(itemInicial.limitePorJogador) : "",
  );
  const [ativo, setAtivo] = useState(itemInicial ? itemInicial.ativo : true);
  const [validaAte, setValidaAte] = useState(isoParaInputLocal(itemInicial?.validaAte ?? null));
  const [podeRecompensa, setPodeRecompensa] = useState(Boolean(itemInicial?.podeRecompensa));
  const [imagemUrl, setImagemUrl] = useState(itemInicial?.imagemUrl ?? "");
  const [infoWebp, setInfoWebp] = useState<string | null>(null);
  const [convertendo, setConvertendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const previaItem = useMemo<GargantaItemTeste>(() => {
    const ryoNum = Math.max(0, Math.round(Number(precoSryo) || 0));
    const tokNum = Math.max(0, Math.round(Number(precoStoken) || 0));
    const usaSoToken = ryoNum === 0 && tokNum > 0;
    return {
      id: itemInicial?.id ?? 0,
      nome: nome.trim() || "Objeto Sem Nome",
      descricao: descricao.trim() || "Lore/descrição sombria do item aparece aqui em tempo real.",
      categoria,
      moeda: usaSoToken ? "stoken" : "sryo",
      preco: usaSoToken ? tokNum : ryoNum,
      precoStoken: !usaSoToken && tokNum > 0 ? tokNum : null,
      estoque: estoqueIlimitado ? null : Math.max(0, Math.round(Number(estoque) || 0)),
      limitePorJogador: limitePorJogador.trim() ? Math.max(1, Math.round(Number(limitePorJogador) || 1)) : null,
      raridade,
      efeitoTexto,
      imagemUrl: imagemUrl.trim() || null,
      ativo,
      arquivado: false,
      validaAte: validaAte ? new Date(validaAte).toISOString() : null,
      podeRecompensa,
      ordem: itemInicial?.ordem ?? 0,
    };
  }, [
    ativo,
    categoria,
    descricao,
    efeitoTexto,
    estoque,
    estoqueIlimitado,
    imagemUrl,
    itemInicial,
    limitePorJogador,
    nome,
    podeRecompensa,
    precoSryo,
    precoStoken,
    raridade,
    validaAte,
  ]);

  const handleUploadImagem = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErro(null);
    if (!file.type.startsWith("image/")) {
      setErro("Envie uma imagem válida (PNG, JPG, WebP ou GIF).");
      return;
    }
    setConvertendo(true);
    try {
      const conv = await converterParaWebp(file);
      setImagemUrl(conv.dataUrl);
      setInfoWebp(`Convertida para WebP (${conv.largura}×${conv.altura}px · ${conv.kb} KB)`);
      tocar("sucesso");
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível processar a imagem.");
      tocar("erro");
    } finally {
      setConvertendo(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!nome.trim()) {
      setErro("Informe o nome do item.");
      tocar("erro");
      return;
    }
    const ryoNum = Math.max(0, Math.round(Number(precoSryo) || 0));
    const tokNum = Math.max(0, Math.round(Number(precoStoken) || 0));
    if (ryoNum === 0 && tokNum === 0) {
      setErro("Informe um preço em S Ryō, em S Token ou em ambos.");
      tocar("erro");
      return;
    }
    const usaSoToken = ryoNum === 0 && tokNum > 0;
    onSalvar({
      id: itemInicial && !duplicando ? itemInicial.id : undefined,
      nome: nome.trim(),
      descricao: descricao.trim(),
      categoria,
      moeda: usaSoToken ? "stoken" : "sryo",
      preco: usaSoToken ? tokNum : ryoNum,
      precoStoken: !usaSoToken && tokNum > 0 ? tokNum : null,
      estoque: estoqueIlimitado ? null : Math.max(0, Math.round(Number(estoque) || 0)),
      limitePorJogador: limitePorJogador.trim() ? Math.max(1, Math.round(Number(limitePorJogador) || 1)) : null,
      raridade,
      efeitoTexto,
      imagemUrl: imagemUrl.trim() || null,
      ativo,
      arquivado: false,
      validaAte: validaAte ? new Date(validaAte).toISOString() : null,
      podeRecompensa,
    });
    tocar("carimbo");
  };

  return (
    <div
      className="ggt-modal-back"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ggt-editor-titulo"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          tocar("modal-fechar");
          onFechar();
        }
      }}
    >
      <div className="ggt-editor-modal">
        <header className="ggt-editor-hd">
          <div>
            <p className="ggt-editor-kicker">MODO STAFF · MERCADO NEGRO SW3</p>
            <h3 id="ggt-editor-titulo">
              {itemInicial && !duplicando
                ? `Editar: ${itemInicial.nome}`
                : duplicando
                  ? "Duplicar item da Garganta"
                  : "Criar novo item da Garganta"}
            </h3>
          </div>
          <button
            type="button"
            className="ggt-modal-x"
            aria-label="Fechar editor"
            onClick={() => {
              tocar("modal-fechar");
              onFechar();
            }}
          >
            ✕
          </button>
        </header>

        <div className="ggt-editor-grade">
          <form className="ggt-editor-form" onSubmit={handleSubmit}>
            {erro ? (
              <p className="ggt-form-erro" role="alert">
                {erro}
              </p>
            ) : null}

            <label className="ggt-campo">
              <span>Nome do item *</span>
              <input
                type="text"
                maxLength={80}
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Olho do Vazio, Lâmina de Tinta..."
              />
            </label>

            <label className="ggt-campo">
              <span>Descrição / Lore</span>
              <textarea
                rows={3}
                maxLength={500}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Texto sombrio ou história proibida que o player lê no card..."
              />
            </label>

            <div className="ggt-campo-dupla">
              <label className="ggt-campo">
                <span>Categoria</span>
                <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                  {CATEGORIAS_GARGANTA.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ggt-campo">
                <span>Raridade (muda os tentáculos!)</span>
                <select value={raridade} onChange={(e) => setRaridade(e.target.value as Raridade)}>
                  <option value="comum">常 Fenda (Comum · 4 tentáculos)</option>
                  <option value="raro">稀 Sombra (Raro · 6 tentáculos)</option>
                  <option value="epico">極 Abismo (Épico · 8 tentáculos)</option>
                  <option value="lendario">伝 Proibido (Lendário · 10 tentáculos)</option>
                </select>
              </label>
            </div>

            <div className="ggt-campo-dupla">
              <label className="ggt-campo">
                <span>Preço em S Ryō</span>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={precoSryo}
                  onChange={(e) => setPrecoSryo(e.target.value)}
                />
              </label>

              <label className="ggt-campo">
                <span>Preço em S Token (opcional ou exclusivo)</span>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  value={precoStoken}
                  onChange={(e) => setPrecoStoken(e.target.value)}
                />
              </label>
            </div>

            <div className="ggt-campo-dupla">
              <label className="ggt-campo">
                <span>Estoque</span>
                <div className="ggt-estoque-row">
                  <input
                    type="number"
                    min={0}
                    max={999999}
                    disabled={estoqueIlimitado}
                    value={estoqueIlimitado ? "" : estoque}
                    placeholder={estoqueIlimitado ? "∞ ilimitado" : "0"}
                    onChange={(e) => setEstoque(e.target.value)}
                  />
                  <label className="ggt-chk-inline">
                    <input
                      type="checkbox"
                      checked={estoqueIlimitado}
                      onChange={(e) => setEstoqueIlimitado(e.target.checked)}
                    />
                    <span>Ilimitado</span>
                  </label>
                </div>
              </label>

              <label className="ggt-campo">
                <span>Limite por player (vazio = livre)</span>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={limitePorJogador}
                  onChange={(e) => setLimitePorJogador(e.target.value)}
                  placeholder="Sem limite"
                />
              </label>
            </div>

            <div className="ggt-campo-dupla">
              <label className="ggt-campo">
                <span>Efeito de texto (glitch)</span>
                <select
                  value={efeitoTexto}
                  onChange={(e) => setEfeitoTexto(e.target.value as GargantaEfeitoTexto)}
                >
                  {(Object.keys(EFEITO_TEXTO_META) as GargantaEfeitoTexto[]).map((k) => (
                    <option key={k} value={k}>
                      {EFEITO_TEXTO_META[k].rotulo}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ggt-campo">
                <span>Data de validade (opcional)</span>
                <input
                  type="datetime-local"
                  value={validaAte}
                  onChange={(e) => setValidaAte(e.target.value)}
                />
              </label>
            </div>

            <div className="ggt-campo">
              <span>Imagem (convertida automaticamente para WebP e redimensionada)</span>
              <div className="ggt-upload-row">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  hidden
                  onChange={(e) => void handleUploadImagem(e)}
                />
                <button
                  type="button"
                  className="ggt-btn-sec"
                  disabled={convertendo}
                  onClick={() => fileRef.current?.click()}
                >
                  {convertendo ? "Convertendo WebP..." : "⬆ Enviar imagem (WebP)"}
                </button>
                {imagemUrl ? (
                  <button
                    type="button"
                    className="ggt-btn-sec"
                    onClick={() => {
                      setImagemUrl("");
                      setInfoWebp(null);
                    }}
                  >
                    Remover
                  </button>
                ) : null}
              </div>
              {infoWebp ? <small className="ggt-upload-ok">{infoWebp}</small> : null}
              <input
                type="text"
                maxLength={400}
                value={imagemUrl.startsWith("data:") ? "" : imagemUrl}
                onChange={(e) => {
                  setImagemUrl(e.target.value);
                  setInfoWebp(null);
                }}
                placeholder="Ou cole uma URL https://..."
              />
            </div>

            <div className="ggt-checks-col">
              <label className="ggt-chk-box">
                <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
                <span>Ativo e visível para os players no Mercado Negro</span>
              </label>

              <label className="ggt-chk-box is-destaque">
                <input
                  type="checkbox"
                  checked={podeRecompensa}
                  onChange={(e) => setPodeRecompensa(e.target.checked)}
                />
                <span>
                  <b>Pode ser usado como recompensa</b> — libera este item em lootbox, cupons, missões e eventos
                </span>
              </label>
            </div>

            <div className="ggt-editor-acoes">
              <button
                type="button"
                className="ggt-btn-sec"
                onClick={() => {
                  tocar("modal-fechar");
                  onFechar();
                }}
              >
                Cancelar
              </button>
              <button type="submit" className="ggt-btn-prim">
                {itemInicial && !duplicando ? "Salvar alterações" : "Criar item no abismo"}
              </button>
            </div>
          </form>

          {/* Pré-visualização AO VIVO exatamente como o player vê (com tentáculos!) */}
          <aside className="ggt-editor-preview" aria-label="Pré-visualização ao vivo do card">
            <p className="ggt-preview-lbl">PRÉ-VISUALIZAÇÃO AO VIVO (COM TENTÁCULOS)</p>
            <div className="ggt-preview-palco">
              <CardItemGargantaTeste item={previaItem} ehPrevia />
            </div>
            <p className="ggt-preview-dica">
              Passe o mouse/dedo sobre o card acima para testar os tentáculos da raridade selecionada.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
