"use client";

import { comprimirImagem } from "@/lib/imagem-compressao";
import "@/components/staff-combate.css";
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { useApp } from "@/context/AppContext";
import { ligadoNaVenda, CATEGORIAS, OPCOES_ICONE, RARIDADE_LABEL } from "@/lib/format";
import { uploadMidiaItem } from "@/app/loja/staff-actions";
import type { IconeItemId, ItemLoja } from "@/types";
import { excluirItemIro, mudarVendaIro, salvarItemIro } from "./actions";

const MSG_FALHA_REDE = "Falha de conexão com o servidor. Confira a internet e tente de novo.";
const MSG_SALVE_ANTES_IMAGEM = "Salve o item primeiro e depois envie a imagem.";

function sugerirProximoCodigoIro(itens: ItemLoja[]): string {
  const usados = new Set(itens.map((i) => i.lethItemId).filter(Boolean));
  for (let n = 1; n <= 999; n++) {
    const cod = String(n).padStart(3, "0");
    if (!usados.has(cod)) return cod;
  }
  return "";
}

export function EditorItem({ item, fechar, concluido }: {
  item: ItemLoja | null;
  fechar: () => void;
  concluido: (mensagem: string, excluido?: boolean) => void;
}) {
  const { itens, eventos } = useApp();
  const [ocupado, setOcupado] = useState(false);
  // Os campos nascem com estes valores; `item` pode mudar ao vivo (venda) com o editor aberto.
  const [inicial] = useState(item);
  const [enviandoImg, setEnviandoImg] = useState(false);
  const [erro, setErro] = useState("");
  const [imagemUrl, setImagemUrl] = useState(item?.imagemUrl ?? "");
  const [icone, setIcone] = useState<IconeItemId>(item?.icone ?? "kunai");
  const [ativo, setAtivo] = useState(!item || ligadoNaVenda(item));
  const fileRef = useRef<HTMLInputElement>(null);
  const naVenda = !item || ligadoNaVenda(item);

  const codigoSugerido = useMemo(
    () => (item ? (item.lethItemId ?? "") : sugerirProximoCodigoIro(itens)),
    [item, itens],
  );

  const enviarImagem = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // O Storage só aceita a pasta <id do item>/; item novo ainda não tem id.
    if (!item?.id) {
      if (fileRef.current) fileRef.current.value = "";
      return setErro(MSG_SALVE_ANTES_IMAGEM);
    }
    setErro("");
    setEnviandoImg(true);
    try {
      const fd = new FormData();
      fd.set("itemId", String(item.id));
      fd.set("permitirVideo", "false");
      fd.set("file", await comprimirImagem(file, 1280));
      const r = await uploadMidiaItem(fd);
      if (!r.ok) return setErro(r.mensagem);
      setImagemUrl(r.data.url);
    } catch {
      setErro(MSG_FALHA_REDE);
    } finally {
      setEnviandoImg(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const salvar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErro("");
    const form = new FormData(e.currentTarget);
    const codigoRaw = String(item?.lethItemId ?? form.get("codigo") ?? "").trim();
    const limiteRaw = String(form.get("limite") ?? "").trim();
    const eventoRaw = String(form.get("eventoId") ?? "").trim();
    const estoqueRaw = String(form.get("estoque") ?? "").trim();
    const imgLimpa = imagemUrl.trim();
    const precoRaw = String(form.get("preco") ?? "").trim();
    const estoque = estoqueRaw === "" && !codigoRaw ? null : Number(estoqueRaw || 0);
    // O que a staff não mexeu não é regravado: pode ter havido venda com o editor aberto.
    const manter: ("preco" | "estoque" | "ativo")[] = [];
    if (inicial && (precoRaw === "" || Number(precoRaw) === inicial.preco)) manter.push("preco");
    if (inicial && estoque === inicial.estoque) manter.push("estoque");
    if (inicial && ativo === ligadoNaVenda(inicial)) manter.push("ativo");

    if (imgLimpa && !/^(https:\/\/|\/).+/.test(imgLimpa)) {
      return setErro("A URL da imagem precisa começar com https:// ou /.");
    }

    setOcupado(true);
    try {
      const r = await salvarItemIro({
        id: item?.id ?? null,
        codigo: codigoRaw || null,
        nome: String(form.get("nome") ?? ""),
        descricao: String(form.get("descricao") ?? ""),
        categoria: String(form.get("categoria") ?? ""),
        raridade: String(form.get("raridade") ?? "comum"),
        preco: precoRaw === "" ? null : Number(precoRaw),
        estoque,
        manter,
        descontoPct: Number(form.get("descontoPct") || 0),
        limitePorJogador: limiteRaw ? Number(limiteRaw) : null,
        eventoId: eventoRaw ? Number(eventoRaw) : null,
        icone,
        imagemUrl: imgLimpa || null,
        ativo,
      });
      if (!r.ok) return setErro(r.mensagem);
      concluido(item ? "Item atualizado." : "Item criado na loja e no Iro.");
    } catch {
      setErro(MSG_FALHA_REDE);
    } finally {
      setOcupado(false);
    }
  };

  const mudarVenda = async (novoAtivo: boolean) => {
    if (!item || (!novoAtivo && !window.confirm(`Retirar “${item.nome}” da loja e do Iro? As compras anteriores serão preservadas.`))) return;
    setOcupado(true);
    try {
      const r = await mudarVendaIro({ id: item.id, ativo: novoAtivo });
      if (!r.ok) return setErro(r.mensagem);
      concluido(novoAtivo ? "Item reativado na loja e no Iro." : "Item retirado da loja e desativado no Iro.");
    } catch {
      setErro(MSG_FALHA_REDE);
    } finally {
      setOcupado(false);
    }
  };

  const excluir = async () => {
    if (!item) return;
    if (!window.confirm(`Excluir “${item.nome}”? Se já houver compras desse item, ele será apenas desativado preservando o histórico.`)) return;
    setOcupado(true);
    try {
      const r = await excluirItemIro(item.id);
      if (!r.ok) return setErro(r.mensagem);
      concluido(
        r.data.excluido
          ? "Item excluído permanentemente."
          : "Item desativado (possui compras registradas).",
        r.data.excluido,
      );
    } catch {
      setErro(MSG_FALHA_REDE);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <BottomSheet aberto tituloId="h-editor-item" onFechar={ocupado || enviandoImg ? () => {} : fechar} className="stf-sheet wide">
      <form className="stf-form" onSubmit={salvar}>
        <h2 id="h-editor-item" className="stf-h2">{item ? `Editar item: ${item.nome}` : "Novo item na loja"}</h2>

        <div className="stf-form-linha">
          <label>Código Iro (001–999)
            <input
              name="codigo"
              required={item === null}
              pattern="[0-9]{3}"
              maxLength={3}
              inputMode="numeric"
              defaultValue={codigoSugerido}
              readOnly={Boolean(item?.lethItemId)}
              placeholder="Ex.: 094"
            />
          </label>
          <label>Nome
            <input name="nome" required minLength={2} maxLength={60} defaultValue={item?.nome} />
          </label>
        </div>

        <div className="stf-form-linha">
          <label>Categoria
            <select name="categoria" defaultValue={item?.categoria ?? CATEGORIAS[0]}>
              {CATEGORIAS.map((cat) => <option key={cat}>{cat}</option>)}
            </select>
          </label>
          <label>Raridade
            <select name="raridade" defaultValue={item?.raridade ?? "comum"}>
              {Object.entries(RARIDADE_LABEL).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
            </select>
          </label>
          <label>Ícone
            <select value={icone} onChange={(e) => setIcone(e.target.value as IconeItemId)}>
              {OPCOES_ICONE.map((op) => <option key={op.id} value={op.id}>{op.label}</option>)}
            </select>
          </label>
        </div>

        <div className="stf-form-linha">
          <label>Preço (S Ryō)
            <input name="preco" type="number" required={!item || item.preco > 0} min={1} max={10_000_000} placeholder={item && item.preco <= 0 ? "Indisponível" : undefined} defaultValue={item ? item.preco || "" : 100} />
          </label>
          <label>Estoque (80–99 = infinito)
            <input name="estoque" type="number" required={Boolean(item === null || item?.lethItemId)} min={0} max={999_999} defaultValue={item?.estoque ?? 10} />
          </label>
          <label>Desconto (%)
            <input name="descontoPct" type="number" min={0} max={90} defaultValue={item?.descontoPct ?? 0} />
          </label>
        </div>

        <div className="stf-form-linha">
          <label>Limite por ninja (vazio = livre)
            <input name="limite" type="number" min={1} max={9999} defaultValue={item?.limitePorJogador ?? ""} placeholder="Sem limite" />
          </label>
          <label>Exclusivo de evento (opcional)
            <select name="eventoId" defaultValue={item?.eventoId ? String(item.eventoId) : ""}>
              <option value="">Nenhum (sempre disponível)</option>
              {eventos.map((ev) => (
                <option key={ev.id} value={ev.id}>{ev.nome}</option>
              ))}
            </select>
          </label>
        </div>

        <label>Descrição da vitrine
          <textarea name="descricao" rows={3} maxLength={600} defaultValue={item?.descricaoCatalogo ?? item?.descricao ?? ""} />
        </label>

        <fieldset>
          <legend>Imagem / capa do item</legend>
          <div style={{ display: "grid", gap: 8 }}>
            <div className="stf-acoes">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                hidden
                onChange={(e) => void enviarImagem(e)}
              />
              <button
                type="button"
                className="stf-btn sec sm"
                disabled={enviandoImg || ocupado || !item?.id}
                title={item?.id ? undefined : MSG_SALVE_ANTES_IMAGEM}
                onClick={() => fileRef.current?.click()}
              >
                {enviandoImg ? "Enviando..." : "Enviar imagem"}
              </button>
              {imagemUrl ? (
                <button type="button" className="stf-btn sec sm" disabled={ocupado} onClick={() => setImagemUrl("")}>
                  Remover imagem
                </button>
              ) : null}
            </div>
            {!item?.id ? (
              <p className="stf-meta" style={{ margin: 0 }}>
                {MSG_SALVE_ANTES_IMAGEM} (Ou cole abaixo um link https:// já existente.)
              </p>
            ) : null}
            <input
              type="text"
              maxLength={500}
              placeholder="https://... ou /golpes/thumbs/..."
              value={imagemUrl}
              onChange={(e) => setImagemUrl(e.target.value)}
            />
            {imagemUrl ? (
              <div style={{ width: 92, height: 92, borderRadius: 10, overflow: "hidden", border: "2px solid var(--ol)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imagemUrl} alt="Prévia do item" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
            ) : null}
          </div>
        </fieldset>

        <label className="stf-check">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          Ativo e visível na loja
        </label>

        {erro && <p className="field-err" role="alert">{erro}</p>}
        <div className="stf-acoes">
          {item && (
            <>
              <button type="button" className="stf-btn perigo sm" disabled={ocupado || enviandoImg} onClick={() => void excluir()}>
                Excluir item
              </button>
              <button type="button" className="stf-btn sec sm" disabled={ocupado || enviandoImg} onClick={() => void mudarVenda(!naVenda)}>
                {!naVenda ? "Reativar" : "Retirar da venda"}
              </button>
            </>
          )}
          <button type="button" className="stf-btn sec" disabled={ocupado || enviandoImg} onClick={fechar}>Cancelar</button>
          <button type="submit" className="stf-btn" disabled={ocupado || enviandoImg}>Salvar item</button>
        </div>
      </form>
    </BottomSheet>
  );
}
