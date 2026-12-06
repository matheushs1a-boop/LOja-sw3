"use client";

import { useState, type FormEvent } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { CATEGORIAS, RARIDADE_LABEL } from "@/lib/format";
import type { ItemLoja } from "@/types";
import { mudarVendaIro, salvarItemIro } from "./actions";

export function EditorItem({ item, fechar, concluido }: {
  item: ItemLoja | null;
  fechar: () => void;
  concluido: (mensagem: string) => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  const salvar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setOcupado(true);
    try {
      const r = await salvarItemIro({
        id: item?.id ?? null,
        codigo: item?.lethItemId ?? form.get("codigo"),
        nome: form.get("nome"),
        descricao: form.get("descricao"),
        categoria: form.get("categoria"),
        raridade: form.get("raridade"),
        preco: Number(form.get("preco")),
        estoque: Number(form.get("estoque")),
      });
      if (!r.ok) return setErro(r.mensagem);
      concluido(item ? "Item atualizado." : "Item criado na loja e no Iro.");
    } finally {
      setOcupado(false);
    }
  };

  const mudarVenda = async (ativo: boolean) => {
    if (!item || (!ativo && !window.confirm(`Retirar “${item.nome}” da loja e do Iro? As compras anteriores serão preservadas.`))) return;
    setOcupado(true);
    try {
      const r = await mudarVendaIro({ id: item.id, ativo });
      if (!r.ok) return setErro(r.mensagem);
      concluido(ativo ? "Item reativado na loja e no Iro." : "Item retirado da loja e desativado no Iro.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <BottomSheet aberto tituloId="h-editor-item" onFechar={ocupado ? () => {} : fechar} className="stf-sheet">
      <form className="stf-form" onSubmit={salvar}>
        <h2 id="h-editor-item" className="stf-h2">{item ? "Editar item" : "Novo item no Iro"}</h2>
        <label>Código Iro
          <input name="codigo" required pattern="[0-9]{3}" maxLength={3} inputMode="numeric"
            defaultValue={item?.lethItemId} readOnly={item !== null} />
        </label>
        <label>Nome
          <input name="nome" required minLength={2} maxLength={60} defaultValue={item?.nome} />
        </label>
        <label>Descrição da vitrine
          <textarea name="descricao" maxLength={600} defaultValue={item?.descricaoCatalogo ?? ""} />
        </label>
        <label>Categoria
          <select name="categoria" defaultValue={item?.categoria}>
            {CATEGORIAS.map((cat) => <option key={cat}>{cat}</option>)}
          </select>
        </label>
        <label>Raridade
          <select name="raridade" defaultValue={item?.raridade}>
            {Object.entries(RARIDADE_LABEL).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
          </select>
        </label>
        <label>Preço (S Ryō)
          <input name="preco" type="number" required min={1} max={10_000_000} defaultValue={item?.preco} />
        </label>
        <label>Estoque
          <input name="estoque" type="number" required min={0} max={999_999} defaultValue={item?.estoque ?? 0} />
        </label>
        {erro && <p className="field-err" role="alert">{erro}</p>}
        <div className="stf-acoes">
          {item && <button type="button" className="stf-btn sec" disabled={ocupado} onClick={() => void mudarVenda(item.ativo === false)}>
            {item.ativo === false ? "Reativar na loja e no Iro" : "Retirar da venda"}
          </button>}
          <button type="button" className="stf-btn sec" disabled={ocupado} onClick={fechar}>Cancelar</button>
          <button type="submit" className="stf-btn" disabled={ocupado || Boolean(item && !item.lethItemId)}>Salvar item</button>
        </div>
      </form>
    </BottomSheet>
  );
}
