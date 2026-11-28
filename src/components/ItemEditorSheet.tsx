"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useStore } from "@/context/StoreContext";
import { CATEGORIES, GLYPH_OPTIONS, RARITY_LABEL } from "@/lib/format";
import type { Category, GlyphId, Rarity, ShopItem } from "@/types/sw3";

interface ItemEditorSheetProps {
  open: boolean;
  editingItem: ShopItem | null;
  onClose: () => void;
}

export function ItemEditorSheet({
  open,
  editingItem,
  onClose,
}: ItemEditorSheetProps) {
  const { upsertItem, showToast } = useStore();
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState<Category>("Armas");
  const [raridade, setRaridade] = useState<Rarity>("comum");
  const [preco, setPreco] = useState("500");
  const [estoque, setEstoque] = useState("10");
  const [descontoEvento, setDescontoEvento] = useState("");
  const [icone, setIcone] = useState<GlyphId>("kunai");
  const [descricao, setDescricao] = useState("");
  const firstInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setNome(editingItem.nome);
      setCategoria(editingItem.categoria);
      setRaridade(editingItem.raridade);
      setPreco(String(editingItem.preco));
      setEstoque(String(editingItem.estoque));
      setDescontoEvento(
        editingItem.descontoEvento ? String(editingItem.descontoEvento) : "",
      );
      setIcone(editingItem.icone);
      setDescricao(editingItem.descricao);
    } else {
      setNome("");
      setCategoria("Armas");
      setRaridade("comum");
      setPreco("500");
      setEstoque("10");
      setDescontoEvento("");
      setIcone("kunai");
      setDescricao("");
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = setTimeout(() => firstInputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [editingItem, onClose, open]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = nome.trim();
    const cleanDesc = descricao.trim();
    const parsedPrice = parseInt(preco, 10);
    const parsedStock = parseInt(estoque, 10);
    const parsedDiscount = descontoEvento ? parseInt(descontoEvento, 10) : 0;

    if (!cleanName) return showToast("Informe o nome do item", true);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0)
      return showToast("Preço deve ser maior que zero", true);
    if (!Number.isFinite(parsedStock) || parsedStock < 0)
      return showToast("Estoque inválido", true);
    if (parsedDiscount < 0 || parsedDiscount > 90)
      return showToast("Desconto deve ficar entre 0% e 90%", true);

    upsertItem({
      id: editingItem?.id,
      nome: cleanName,
      categoria,
      raridade,
      preco: parsedPrice,
      estoque: parsedStock,
      icone,
      descricao: cleanDesc || "Item oficial da Loja SW3.",
      descontoEvento: parsedDiscount > 0 ? parsedDiscount : undefined,
      ativo: true,
    });
    onClose();
  };

  return (
    <div
      className="scrim"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="itemEditorTitle"
      >
        <div className="grab" aria-hidden="true" />
        <h2 id="itemEditorTitle" style={{ marginBottom: 14 }}>
          {editingItem ? "Editar item" : "Novo item"}
        </h2>

        <form className="form" onSubmit={handleSubmit}>
          <label>
            Nome do item
            <input
              ref={firstInputRef}
              maxLength={60}
              placeholder="Ex.: Katana da névoa"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          </label>

          <div className="form-row">
            <label>
              Categoria
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as Category)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Raridade
              <select
                value={raridade}
                onChange={(e) => setRaridade(e.target.value as Rarity)}
              >
                {(Object.entries(RARITY_LABEL) as [Rarity, string][]).map(
                  ([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>

          <div className="form-row">
            <label>
              Preço (Ryō)
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={preco}
                onChange={(e) => setPreco(e.target.value)}
              />
            </label>

            <label>
              Estoque
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={estoque}
                onChange={(e) => setEstoque(e.target.value)}
              />
            </label>
          </div>

          <div className="form-row">
            <label>
              Ícone
              <select
                value={icone}
                onChange={(e) => setIcone(e.target.value as GlyphId)}
              >
                {GLYPH_OPTIONS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Desconto evento (%)
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={90}
                placeholder="0"
                value={descontoEvento}
                onChange={(e) => setDescontoEvento(e.target.value)}
              />
            </label>
          </div>

          <label>
            Descrição
            <textarea
              rows={3}
              maxLength={240}
              placeholder="Efeitos, requisitos de rank ou regras no RP"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </label>

          <div className="acts" style={{ marginTop: 6 }}>
            <button type="button" className="btn sec" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn">
              {editingItem ? "Salvar alterações" : "Cadastrar item"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
