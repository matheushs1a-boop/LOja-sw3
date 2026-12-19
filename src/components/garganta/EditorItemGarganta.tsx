"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "@/context/AppContext";
import { enviarImagemGargantaAction } from "@/app/admin/garganta/actions";
import { ConteudoCardGarganta } from "@/components/garganta/ConteudoCardGarganta";
import { EFEITO_TEXTO_META, RARIDADE_GARGANTA_LABEL } from "@/lib/garganta";
import type { GargantaEfeitoTexto, GargantaItem, Raridade } from "@/types";
import "./editor-item-garganta.css";
import { campoBrasiliaParaIso, isoParaCampoBrasilia } from "@/lib/campo-data";

const LADO_MAX = 640; // px do maior lado da imagem final
const RARIDADES: Raridade[] = ["comum", "raro", "epico", "lendario"];
const EFEITOS: GargantaEfeitoTexto[] = ["normal", "borrado", "frenetico"];

/** Converte a imagem escolhida para WebP e reduz para no máximo 640 px no maior lado. */
async function paraWebp(arquivo: File): Promise<Blob> {
  const bmp = await createImageBitmap(arquivo);
  const escala = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * escala));
  const h = Math.max(1, Math.round(bmp.height * escala));
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) throw new Error("sem canvas");
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/webp", 0.86));
  if (!blob || blob.type !== "image/webp") {
    throw new Error("Este navegador não converte para WebP. Tente pelo Chrome ou envie um .webp.");
  }
  return blob;
}

function isoParaLocal(iso: string | null): string {
  return isoParaCampoBrasilia(iso);
}

const numOuNull = (v: string) => {
  const t = v.trim();
  if (!t) return null;
  const n = Math.floor(Number(t.replace(/\D/g, "")));
  return Number.isFinite(n) ? n : null;
};

/**
 * Criar/editar item do Mercado Negro, dentro da própria página (só staff).
 * O servidor confere de novo (getStaffContext + public.is_staff() na função do banco).
 */
export function EditorItemGarganta({
  inicial,
  categorias,
  onFechar,
}: {
  /** null = item novo. Para duplicar, passe uma cópia sem id (id <= 0). */
  inicial: GargantaItem | null;
  categorias: string[];
  onFechar: () => void;
}) {
  const { salvarItemGarganta } = useApp();
  const ids = useId();
  const editando = Boolean(inicial && inicial.id > 0);

  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [descricao, setDescricao] = useState(inicial?.descricao ?? "");
  const [imagemUrl, setImagemUrl] = useState<string | null>(inicial?.imagemUrl ?? null);
  const [precoSryo, setPrecoSryo] = useState(inicial?.precoSryo != null ? String(inicial.precoSryo) : inicial ? "" : "100");
  const [precoStoken, setPrecoStoken] = useState(inicial?.precoStoken != null ? String(inicial.precoStoken) : "");
  const [categoria, setCategoria] = useState(inicial?.categoria ?? "");
  const [raridade, setRaridade] = useState<Raridade>(inicial?.raridade ?? "epico");
  const [efeito, setEfeito] = useState<GargantaEfeitoTexto>(inicial?.efeitoTexto ?? "normal");
  const [ilimitado, setIlimitado] = useState(inicial ? inicial.estoque === null : true);
  const [estoque, setEstoque] = useState(inicial?.estoque != null ? String(inicial.estoque) : "10");
  const [limite, setLimite] = useState(inicial?.limitePorPlayer != null ? String(inicial.limitePorPlayer) : "");
  const [visivel, setVisivel] = useState(inicial?.ativo ?? true);
  const [validade, setValidade] = useState(isoParaLocal(inicial?.expiraEm ?? null));
  const [recompensa, setRecompensa] = useState(inicial?.recompensa ?? false);

  const [enviando, setEnviando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const primeiro = useRef<HTMLInputElement>(null);
  const salvandoRef = useRef(false);

  useEffect(() => {
    primeiro.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !salvandoRef.current) onFechar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onFechar]);

  const pSryo = numOuNull(precoSryo);
  const pStoken = numOuNull(precoStoken);
  const validadeIso = campoBrasiliaParaIso(validade);

  // O mesmo objeto que vai para a vitrine: a prévia é o card real.
  const previa: GargantaItem = useMemo(
    () => ({
      id: inicial && inicial.id > 0 ? inicial.id : -1,
      nome: nome.trim() || "Sem nome",
      descricao: descricao.trim(),
      moeda: pSryo !== null ? "sryo" : "stoken",
      preco: pSryo ?? pStoken ?? 0,
      precoSryo: pSryo,
      precoStoken: pStoken,
      estoque: ilimitado ? null : (numOuNull(estoque) ?? 0),
      raridade,
      efeitoTexto: efeito,
      imagemUrl,
      ativo: visivel,
      ordem: inicial?.ordem ?? 0,
      categoria: categoria.trim(),
      limitePorPlayer: numOuNull(limite),
      expiraEm: validadeIso,
      recompensa,
      arquivado: false,
    }),
    [inicial, nome, descricao, pSryo, pStoken, ilimitado, estoque, raridade, efeito, imagemUrl, visivel, categoria, limite, validadeIso, recompensa],
  );

  const escolherImagem = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    setErro(null);
    if (!/^image\/(png|jpeg|webp|gif)$/.test(arquivo.type)) return setErro("Use PNG, JPG, WebP ou GIF.");
    if (arquivo.size > 10 * 1024 * 1024) return setErro("Imagem grande demais (máx. 10 MB).");
    setEnviando(true);
    try {
      const webp = await paraWebp(arquivo);
      const fd = new FormData();
      fd.set("file", new File([webp], "item.webp", { type: "image/webp" }));
      const res = await enviarImagemGargantaAction(fd);
      if (!res.ok) setErro(res.mensagem);
      else setImagemUrl(res.data.url);
    } catch (e) {
      setErro(e instanceof Error && e.message.includes("WebP") ? e.message : "Não deu para ler essa imagem.");
    } finally {
      setEnviando(false);
    }
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!nome.trim()) return setErro("Dê um nome ao item.");
    if (pSryo === null && pStoken === null) return setErro("Informe o preço em S Ryō, em S Token ou nos dois.");
    if (!ilimitado && numOuNull(estoque) === null) return setErro("Informe o estoque ou marque ilimitado.");
    if (salvandoRef.current) return;
    salvandoRef.current = true;
    setSalvando(true);
    const res = await salvarItemGarganta({
      id: editando ? inicial!.id : null,
      nome: nome.trim(),
      descricao: descricao.trim(),
      moeda: previa.moeda,
      preco: previa.preco,
      estoque: previa.estoque,
      raridade,
      efeitoTexto: efeito,
      imagemUrl,
      ativo: visivel,
      ordem: previa.ordem,
      precoSryo: pSryo,
      precoStoken: pStoken,
      categoria: categoria.trim(),
      limitePorPlayer: previa.limitePorPlayer,
      expiraEm: validadeIso,
      recompensa,
      ...(editando && inicial?.arquivado ? { arquivado: false } : {}),
    })
      .catch(() => ({ ok: false as const, erro: "Falha de conexão. Confira a internet e tente de novo." }))
      .finally(() => {
        salvandoRef.current = false;
        setSalvando(false);
      });
    if (!res.ok) return setErro(res.erro ?? "Não foi possível salvar.");
    onFechar();
  };

  const id = (s: string) => `${ids}-${s}`;

  return createPortal(
    <div
      className="gg-modal-back gg-editor-back"
      style={{ zIndex: 4 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={id("t")}
      onClick={(e) => {
        if (e.target === e.currentTarget && !salvando) onFechar();
      }}
    >
      <form className="gg-editor" onSubmit={salvar} noValidate>
        <header className="gg-editor-topo">
          <p className="gg-editor-tag">MODO STAFF · MERCADO NEGRO</p>
          <h2 id={id("t")}>{editando ? "Editar mercadoria" : "Nova mercadoria proibida"}</h2>
          <button type="button" className="gg-modal-x" aria-label="Fechar" onClick={onFechar} disabled={salvando}>
            ✕
          </button>
        </header>

        <div className="gg-editor-corpo">
          <div className="gg-editor-campos">
            <label className="gg-ed-campo">
              <span>Nome</span>
              <input ref={primeiro} value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Olho que não fecha" />
            </label>

            <label className="gg-ed-campo">
              <span>
                Descrição / lore <small>{descricao.length}/500</small>
              </span>
              <textarea value={descricao} maxLength={500} rows={3} onChange={(e) => setDescricao(e.target.value)} placeholder="o que sussurra quem já tocou nisso..." />
            </label>

            <div className="gg-ed-campo">
              <span>Imagem</span>
              <div className="gg-ed-img">
                <label className={`gg-ed-btn${enviando ? " is-ocupado" : ""}`}>
                  {enviando ? "Convertendo..." : imagemUrl ? "Trocar imagem" : "Escolher imagem"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    hidden
                    disabled={enviando}
                    onChange={(e) => {
                      void escolherImagem(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {imagemUrl ? (
                  <button type="button" className="gg-ed-btn sec" onClick={() => setImagemUrl(null)}>
                    Tirar imagem
                  </button>
                ) : null}
                <small>Vira WebP, até 640 px.</small>
              </div>
            </div>

            <fieldset className="gg-ed-grupo">
              <legend>Preço (preencha um ou os dois)</legend>
              <label className="gg-ed-campo">
                <span>S Ryō</span>
                <input inputMode="numeric" value={precoSryo} onChange={(e) => setPrecoSryo(e.target.value.replace(/\D/g, ""))} placeholder="não aceita" />
              </label>
              <label className="gg-ed-campo">
                <span>S Token</span>
                <input inputMode="numeric" value={precoStoken} onChange={(e) => setPrecoStoken(e.target.value.replace(/\D/g, ""))} placeholder="não aceita" />
              </label>
            </fieldset>

            <div className="gg-ed-linha">
              <label className="gg-ed-campo">
                <span>Categoria</span>
                <input value={categoria} maxLength={40} list={id("cats")} onChange={(e) => setCategoria(e.target.value)} placeholder="Relíquia, Veneno..." />
                <datalist id={id("cats")}>
                  {categorias.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>
              <label className="gg-ed-campo">
                <span>Raridade</span>
                <select value={raridade} onChange={(e) => setRaridade(e.target.value as Raridade)}>
                  {RARIDADES.map((r) => (
                    <option key={r} value={r}>
                      {RARIDADE_GARGANTA_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="gg-ed-campo">
              <span>Texto do card</span>
              <select value={efeito} onChange={(e) => setEfeito(e.target.value as GargantaEfeitoTexto)}>
                {EFEITOS.map((ef) => (
                  <option key={ef} value={ef}>
                    {EFEITO_TEXTO_META[ef].rotulo}
                  </option>
                ))}
              </select>
            </label>

            <fieldset className="gg-ed-grupo">
              <legend>Limites</legend>
              <label className="gg-ed-check">
                <input type="checkbox" checked={ilimitado} onChange={(e) => setIlimitado(e.target.checked)} />
                Estoque ilimitado
              </label>
              {!ilimitado ? (
                <label className="gg-ed-campo">
                  <span>Estoque</span>
                  <input inputMode="numeric" value={estoque} onChange={(e) => setEstoque(e.target.value.replace(/\D/g, ""))} />
                </label>
              ) : null}
              <label className="gg-ed-campo">
                <span>Limite por player</span>
                <input inputMode="numeric" value={limite} onChange={(e) => setLimite(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="sem limite" />
              </label>
              <label className="gg-ed-campo">
                <span>Validade (opcional, horário de Brasília)</span>
                <input type="datetime-local" value={validade} onChange={(e) => setValidade(e.target.value)} />
              </label>
            </fieldset>

            <label className="gg-ed-check">
              <input type="checkbox" checked={visivel} onChange={(e) => setVisivel(e.target.checked)} />
              Visível na vitrine <small>(desmarcado = oculto, só a staff vê)</small>
            </label>
            <label className="gg-ed-check">
              <input type="checkbox" checked={recompensa} onChange={(e) => setRecompensa(e.target.checked)} />
              Pode ser usado como recompensa <small>(lootbox, cupons, missões e eventos)</small>
            </label>
          </div>

          <aside className="gg-editor-previa" aria-label="Pré-visualização do card">
            <p className="gg-editor-tag">ASSIM O PLAYER VÊ</p>
            <div className={`gg-card gg-card-vivo gg-rar-${raridade} gg-ef-${efeito} gg-card-previa${!visivel ? " is-oculto-staff" : ""}`}>
              <ConteudoCardGarganta item={previa} />
            </div>
          </aside>
        </div>

        {erro ? (
          <p className="gg-modal-erro" role="alert">
            {erro}
          </p>
        ) : null}

        <footer className="gg-editor-rodape">
          <button type="button" className="gg-btn-cancel" onClick={onFechar} disabled={salvando}>
            Cancelar
          </button>
          <button type="submit" className="gg-btn-pacto" disabled={salvando || enviando}>
            {salvando ? "Selando..." : editando ? "Salvar mudanças" : "Criar item"}
          </button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}
